import { Router } from 'express';
import { z } from 'zod';
import { execute, query, withTransaction } from '../db.js';
import { currentUser, requireAuth, requireRole } from '../lib/auth.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { addDays, clinicNow, DATE_RE, TIME_RE, toMinutes } from '../lib/time.js';
import { findAppointments } from '../services/appointments.js';

/** Endpoints for the logged-in doctor ("/api/doctor/...") */
export const doctorRouter = Router();
doctorRouter.use(requireAuth, requireRole('doctor'));

doctorRouter.get('/appointments', async (req, res) => {
  const user = currentUser(req);
  const today = clinicNow().date;
  const { from, to } = z
    .object({ from: z.string().regex(DATE_RE).default(today), to: z.string().regex(DATE_RE).optional() })
    .parse(req.query);
  const end = addDays(to ?? addDays(from, 6), 1);
  res.json(await findAppointments('a.doctor_id = ? AND a.starts_at >= ? AND a.starts_at < ?', [user.id, `${from} 00:00:00`, `${end} 00:00:00`]));
});

doctorRouter.get('/schedule', async (req, res) => {
  const user = currentUser(req);
  const [settings] = await query<{ slot_minutes: number }>('SELECT slot_minutes FROM doctors WHERE user_id = ?', [user.id]);
  const weekly = await query<{ weekday: number; start_time: string; end_time: string }>(
    'SELECT weekday, start_time, end_time FROM doctor_schedules WHERE doctor_id = ? ORDER BY weekday, start_time',
    [user.id],
  );
  const timeOff = await query<{ id: number; off_date: string; reason: string | null }>(
    'SELECT id, off_date, reason FROM doctor_time_off WHERE doctor_id = ? AND off_date >= ? ORDER BY off_date',
    [user.id, clinicNow().date],
  );
  res.json({
    slotMinutes: settings?.slot_minutes ?? 30,
    weekly: weekly.map((w) => ({ weekday: w.weekday, start: w.start_time.slice(0, 5), end: w.end_time.slice(0, 5) })),
    timeOff: timeOff.map((t) => ({ id: t.id, date: t.off_date, reason: t.reason })),
  });
});

const scheduleSchema = z.object({
  slotMinutes: z.number().int().refine((n) => [15, 20, 30, 45, 60].includes(n), 'Unsupported slot length'),
  weekly: z
    .array(z.object({ weekday: z.number().int().min(1).max(7), start: z.string().regex(TIME_RE), end: z.string().regex(TIME_RE) }))
    .max(21),
});

/** Replace the doctor's weekly working hours. Existing appointments are kept as they are. */
doctorRouter.put('/schedule', async (req, res) => {
  const user = currentUser(req);
  const body = scheduleSchema.parse(req.body);

  // validate: end after start, no overlapping blocks on the same day
  for (const day of [1, 2, 3, 4, 5, 6, 7]) {
    const blocks = body.weekly.filter((b) => b.weekday === day).sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 0; i < blocks.length; i++) {
      if (toMinutes(blocks[i].end) - toMinutes(blocks[i].start) < body.slotMinutes) throw badRequest('INVALID_TIME_RANGE');
      if (i > 0 && blocks[i].start < blocks[i - 1].end) throw badRequest('OVERLAPPING_BLOCKS');
    }
  }

  await withTransaction(async (conn) => {
    await execute('UPDATE doctors SET slot_minutes = ? WHERE user_id = ?', [body.slotMinutes, user.id], conn);
    await execute('DELETE FROM doctor_schedules WHERE doctor_id = ?', [user.id], conn);
    for (const b of body.weekly) {
      await execute('INSERT INTO doctor_schedules (doctor_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)', [user.id, b.weekday, b.start, b.end], conn);
    }
  });
  res.json({ ok: true });
});

/** Days off in a date range (past ones included) — shown on the doctor's week/month calendar */
doctorRouter.get('/time-off', async (req, res) => {
  const user = currentUser(req);
  const { from, to } = z.object({ from: z.string().regex(DATE_RE), to: z.string().regex(DATE_RE) }).parse(req.query);
  const rows = await query<{ id: number; off_date: string; reason: string | null }>(
    'SELECT id, off_date, reason FROM doctor_time_off WHERE doctor_id = ? AND off_date BETWEEN ? AND ? ORDER BY off_date',
    [user.id, from, to],
  );
  res.json(rows.map((r) => ({ id: r.id, date: r.off_date, reason: r.reason })));
});

doctorRouter.post('/time-off', async (req, res) => {
  const user = currentUser(req);
  const body = z.object({ date: z.string().regex(DATE_RE), reason: z.string().trim().max(200).optional() }).parse(req.body);
  if (body.date < clinicNow().date) throw badRequest('DATE_IN_PAST');
  const [booked] = await query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM appointments WHERE doctor_id = ? AND status = 'booked' AND DATE(starts_at) = ?`,
    [user.id, body.date],
  );
  if (Number(booked.n) > 0) throw conflict('DAY_HAS_APPOINTMENTS');
  try {
    const r = await execute('INSERT INTO doctor_time_off (doctor_id, off_date, reason) VALUES (?, ?, ?)', [user.id, body.date, body.reason ?? null]);
    res.status(201).json({ id: r.insertId, date: body.date, reason: body.reason ?? null });
  } catch (err) {
    if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw conflict('ALREADY_OFF');
    throw err;
  }
});

doctorRouter.delete('/time-off/:id', async (req, res) => {
  const user = currentUser(req);
  const id = z.coerce.number().int().parse(req.params.id);
  const r = await execute('DELETE FROM doctor_time_off WHERE id = ? AND doctor_id = ?', [id, user.id]);
  if (r.affectedRows === 0) throw notFound();
  res.status(204).end();
});
