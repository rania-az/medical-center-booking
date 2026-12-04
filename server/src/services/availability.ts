import { query, queryOne } from '../db.js';
import type { PoolConnection } from 'mysql2/promise';
import { addDays, clinicNow, fromMinutes, isoWeekday, toMinutes } from '../lib/time.js';
import { config } from '../config.js';

export interface Slot {
  time: string; // "HH:MM"
  available: boolean;
}

export interface DayAvailability {
  date: string;
  weekday: number;
  /** true when the doctor does not work at all this day */
  closed: boolean;
  timeOffReason: string | null;
  slots: Slot[];
}

interface ScheduleRow {
  weekday: number;
  start_time: string;
  end_time: string;
}

/** Generate all slot start times ("HH:MM") for one working block. */
function slotsForBlock(start: string, end: string, slotMinutes: number): string[] {
  const out: string[] = [];
  for (let t = toMinutes(start); t + slotMinutes <= toMinutes(end); t += slotMinutes) out.push(fromMinutes(t));
  return out;
}

/**
 * Builds a day-by-day calendar for a doctor: working hours (from the doctor's weekly
 * schedule) minus days off, minus already-booked appointments (online or at reception),
 * minus times that are already in the past.
 */
export async function getAvailability(doctorId: number, from: string, days: number): Promise<DayAvailability[] | null> {
  const doctor = await queryOne<{ slot_minutes: number }>('SELECT slot_minutes FROM doctors WHERE user_id = ?', [doctorId]);
  if (!doctor) return null;

  const now = clinicNow();
  const lastBookable = addDays(now.date, config.bookingHorizonDays);
  const to = addDays(from, days - 1);

  const [schedule, timeOff, booked] = await Promise.all([
    query<ScheduleRow>('SELECT weekday, start_time, end_time FROM doctor_schedules WHERE doctor_id = ? ORDER BY start_time', [doctorId]),
    query<{ off_date: string; reason: string | null }>(
      'SELECT off_date, reason FROM doctor_time_off WHERE doctor_id = ? AND off_date BETWEEN ? AND ?',
      [doctorId, from, to],
    ),
    query<{ starts_at: string; ends_at: string }>(
      `SELECT starts_at, ends_at FROM appointments
        WHERE doctor_id = ? AND status <> 'cancelled' AND starts_at >= ? AND starts_at < ?`,
      [doctorId, `${from} 00:00:00`, `${addDays(to, 1)} 00:00:00`],
    ),
  ]);

  const offByDate = new Map(timeOff.map((o) => [o.off_date, o.reason]));
  // booked intervals grouped by date, in minutes
  const bookedByDate = new Map<string, [number, number][]>();
  for (const b of booked) {
    const date = b.starts_at.slice(0, 10);
    const list = bookedByDate.get(date) ?? [];
    list.push([toMinutes(b.starts_at.slice(11, 16)), toMinutes(b.ends_at.slice(11, 16))]);
    bookedByDate.set(date, list);
  }

  const result: DayAvailability[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const weekday = isoWeekday(date);
    const blocks = schedule.filter((s) => s.weekday === weekday);
    const off = offByDate.has(date);
    const day: DayAvailability = { date, weekday, closed: blocks.length === 0, timeOffReason: off ? (offByDate.get(date) ?? '') : null, slots: [] };

    if (!day.closed && !off && date >= now.date && date <= lastBookable) {
      const taken = bookedByDate.get(date) ?? [];
      for (const block of blocks) {
        for (const time of slotsForBlock(block.start_time, block.end_time, doctor.slot_minutes)) {
          if (date === now.date && time <= now.time) continue; // already passed today
          const start = toMinutes(time);
          const end = start + doctor.slot_minutes;
          const overlaps = taken.some(([s, e]) => start < e && end > s);
          day.slots.push({ time, available: !overlaps });
        }
      }
    }
    result.push(day);
  }
  return result;
}

export type SlotCheck = { ok: true; endsAt: string } | { ok: false; code: string };

/**
 * Validates that `date`/`time` is a real bookable slot for the doctor and is still free.
 * Meant to be called inside the booking transaction (after locking the doctor row).
 */
export async function checkSlot(conn: PoolConnection, doctorId: number, date: string, time: string): Promise<SlotCheck> {
  const doctor = await queryOne<{ slot_minutes: number }>('SELECT slot_minutes FROM doctors WHERE user_id = ? FOR UPDATE', [doctorId], conn);
  if (!doctor) return { ok: false, code: 'DOCTOR_NOT_FOUND' };

  const now = clinicNow();
  if (date < now.date || (date === now.date && time <= now.time)) return { ok: false, code: 'SLOT_IN_PAST' };
  if (date > addDays(now.date, config.bookingHorizonDays)) return { ok: false, code: 'SLOT_TOO_FAR' };

  const off = await queryOne('SELECT id FROM doctor_time_off WHERE doctor_id = ? AND off_date = ?', [doctorId, date], conn);
  if (off) return { ok: false, code: 'DOCTOR_OFF' };

  const blocks = await query<ScheduleRow>('SELECT weekday, start_time, end_time FROM doctor_schedules WHERE doctor_id = ? AND weekday = ?', [doctorId, isoWeekday(date)], conn);
  const valid = blocks.some((b) => slotsForBlock(b.start_time, b.end_time, doctor.slot_minutes).includes(time));
  if (!valid) return { ok: false, code: 'SLOT_NOT_IN_SCHEDULE' };

  const startsAt = `${date} ${time}:00`;
  const endsAt = `${date} ${fromMinutes(toMinutes(time) + doctor.slot_minutes)}:00`;
  const clash = await queryOne(
    `SELECT id FROM appointments WHERE doctor_id = ? AND status <> 'cancelled' AND starts_at < ? AND ends_at > ? LIMIT 1`,
    [doctorId, endsAt, startsAt],
    conn,
  );
  if (clash) return { ok: false, code: 'SLOT_TAKEN' };
  return { ok: true, endsAt };
}
