import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { addDays, clinicNow, DATE_RE } from '../lib/time.js';
import { findAppointments } from '../services/appointments.js';

/** Reception desk overview */
export const receptionRouter = Router();
receptionRouter.use(requireAuth, requireRole('secretary'));

/** All appointments of all doctors for one day */
receptionRouter.get('/appointments', async (req, res) => {
  const date = z.string().regex(DATE_RE).default(clinicNow().date).parse(req.query.date);
  const doctorId = req.query.doctorId ? z.coerce.number().int().parse(req.query.doctorId) : null;
  const where = ['a.starts_at >= ?', 'a.starts_at < ?'];
  const params: (string | number)[] = [`${date} 00:00:00`, `${addDays(date, 1)} 00:00:00`];
  if (doctorId) {
    where.push('a.doctor_id = ?');
    params.push(doctorId);
  }
  res.json(await findAppointments(where.join(' AND '), params));
});

/** Doctors who are away on a given day (leave, conference…) */
receptionRouter.get('/time-off', async (req, res) => {
  const date = z.string().regex(DATE_RE).default(clinicNow().date).parse(req.query.date);
  const rows = await query<{ doctor_id: number; first_name: string; last_name: string; name_el: string; name_en: string; reason: string | null }>(
    `SELECT t.doctor_id, u.first_name, u.last_name, s.name_el, s.name_en, t.reason
       FROM doctor_time_off t
       JOIN doctors d ON d.user_id = t.doctor_id
       JOIN users u ON u.id = t.doctor_id
       JOIN specialties s ON s.id = d.specialty_id
      WHERE t.off_date = ?
      ORDER BY u.last_name`,
    [date],
  );
  res.json(
    rows.map((r) => ({
      doctorId: r.doctor_id,
      firstName: r.first_name,
      lastName: r.last_name,
      specialty: { el: r.name_el, en: r.name_en },
      reason: r.reason,
    })),
  );
});
