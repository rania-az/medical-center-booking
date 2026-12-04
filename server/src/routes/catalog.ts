import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db.js';
import { notFound } from '../lib/errors.js';
import { addDays, clinicNow, DATE_RE } from '../lib/time.js';
import { config } from '../config.js';
import { getAvailability } from '../services/availability.js';

/** Public endpoints: specialties, doctors, availability calendar. */
export const catalogRouter = Router();

interface DoctorRow {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  specialty_id: number;
  specialty_el: string;
  specialty_en: string;
  title_el: string;
  title_en: string;
  bio_el: string | null;
  bio_en: string | null;
  years_experience: number;
  office: string | null;
  languages: string | null;
  consultation_fee: string | null;
  slot_minutes: number;
}

const DOCTOR_SELECT = `
  SELECT u.id, u.first_name, u.last_name, u.email, u.phone,
         d.specialty_id, s.name_el AS specialty_el, s.name_en AS specialty_en,
         d.title_el, d.title_en, d.bio_el, d.bio_en, d.years_experience,
         d.office, d.languages, d.consultation_fee, d.slot_minutes
    FROM doctors d
    JOIN users u ON u.id = d.user_id
    JOIN specialties s ON s.id = d.specialty_id`;

export function mapDoctor(r: DoctorRow) {
  return {
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    email: r.email,
    phone: r.phone,
    specialty: { id: r.specialty_id, el: r.specialty_el, en: r.specialty_en },
    title: { el: r.title_el, en: r.title_en },
    bio: { el: r.bio_el, en: r.bio_en },
    yearsExperience: r.years_experience,
    office: r.office,
    languages: r.languages ? r.languages.split(',').map((l) => l.trim()) : [],
    consultationFee: r.consultation_fee ? Number(r.consultation_fee) : null,
    slotMinutes: r.slot_minutes,
  };
}

catalogRouter.get('/specialties', async (_req, res) => {
  const rows = await query<{ id: number; slug: string; name_el: string; name_en: string; description_el: string; description_en: string; icon: string; doctor_count: number }>(
    `SELECT s.*, COUNT(d.user_id) AS doctor_count
       FROM specialties s LEFT JOIN doctors d ON d.specialty_id = s.id
      GROUP BY s.id ORDER BY s.name_en`,
  );
  res.json(
    rows.map((s) => ({
      id: s.id,
      slug: s.slug,
      name: { el: s.name_el, en: s.name_en },
      description: { el: s.description_el, en: s.description_en },
      icon: s.icon,
      doctorCount: Number(s.doctor_count),
    })),
  );
});

catalogRouter.get('/specialties/:id', async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const s = await queryOne<{ id: number; slug: string; name_el: string; name_en: string; description_el: string; description_en: string; icon: string }>(
    'SELECT * FROM specialties WHERE id = ?',
    [id],
  );
  if (!s) throw notFound('SPECIALTY_NOT_FOUND');
  const doctors = await query<DoctorRow>(`${DOCTOR_SELECT} WHERE d.specialty_id = ? ORDER BY u.last_name`, [id]);
  res.json({
    id: s.id,
    slug: s.slug,
    name: { el: s.name_el, en: s.name_en },
    description: { el: s.description_el, en: s.description_en },
    icon: s.icon,
    doctors: doctors.map(mapDoctor),
  });
});

catalogRouter.get('/doctors', async (req, res) => {
  const specialtyId = req.query.specialtyId ? z.coerce.number().int().parse(req.query.specialtyId) : null;
  const rows = specialtyId
    ? await query<DoctorRow>(`${DOCTOR_SELECT} WHERE d.specialty_id = ? ORDER BY u.last_name`, [specialtyId])
    : await query<DoctorRow>(`${DOCTOR_SELECT} ORDER BY s.name_en, u.last_name`);
  res.json(rows.map(mapDoctor));
});

catalogRouter.get('/doctors/:id', async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const row = await queryOne<DoctorRow>(`${DOCTOR_SELECT} WHERE d.user_id = ?`, [id]);
  if (!row) throw notFound('DOCTOR_NOT_FOUND');
  const schedule = await query<{ weekday: number; start_time: string; end_time: string }>(
    'SELECT weekday, start_time, end_time FROM doctor_schedules WHERE doctor_id = ? ORDER BY weekday, start_time',
    [id],
  );
  // upcoming days off within the booking window (dates only — the reason stays internal)
  const now = clinicNow().date;
  const timeOff = await query<{ off_date: string }>(
    'SELECT off_date FROM doctor_time_off WHERE doctor_id = ? AND off_date BETWEEN ? AND ? ORDER BY off_date',
    [id, now, addDays(now, config.bookingHorizonDays)],
  );
  res.json({
    ...mapDoctor(row),
    schedule: schedule.map((s) => ({ weekday: s.weekday, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) })),
    timeOff: timeOff.map((t) => t.off_date),
  });
});

catalogRouter.get('/doctors/:id/availability', async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  const params = z
    .object({
      from: z.string().regex(DATE_RE).optional(),
      days: z.coerce.number().int().min(1).max(42).default(14),
    })
    .parse(req.query);
  const days = await getAvailability(id, params.from ?? clinicNow().date, params.days);
  if (!days) throw notFound('DOCTOR_NOT_FOUND');
  // public endpoint: say that the doctor is away, but not why
  res.json({ doctorId: id, now: clinicNow(), days: days.map((d) => ({ ...d, timeOffReason: d.timeOffReason === null ? null : '' })) });
});
