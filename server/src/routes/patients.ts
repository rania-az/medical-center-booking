import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, withTransaction } from '../db.js';
import { currentUser, requireAuth, requireRole } from '../lib/auth.js';
import { forbidden, notFound } from '../lib/errors.js';
import { clinicNow, DATE_RE } from '../lib/time.js';
import { findAppointments } from '../services/appointments.js';

export const patientsRouter = Router();
patientsRouter.use(requireAuth);

interface PatientRow {
  id: number;
  user_id: number | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  birth_date: string | null;
  amka: string | null;
}

const mapPatient = (p: PatientRow) => ({
  id: p.id,
  hasAccount: p.user_id !== null,
  firstName: p.first_name,
  lastName: p.last_name,
  phone: p.phone,
  email: p.email,
  birthDate: p.birth_date,
  amka: p.amka,
});

interface HistoryRow {
  id: number;
  entry_type: string;
  title: string;
  details: string | null;
  recorded_at: string;
  source: 'patient' | 'doctor';
  doctor_id: number | null;
  doctor_first_name: string | null;
  doctor_last_name: string | null;
}

async function loadHistory(patientId: number) {
  const rows = await query<HistoryRow>(
    `SELECT h.id, h.entry_type, h.title, h.details, h.recorded_at, h.source, h.doctor_id,
            u.first_name AS doctor_first_name, u.last_name AS doctor_last_name
       FROM medical_history h LEFT JOIN users u ON u.id = h.doctor_id
      WHERE h.patient_id = ? ORDER BY h.recorded_at DESC, h.id DESC`,
    [patientId],
  );
  return rows.map((h) => ({
    id: h.id,
    type: h.entry_type,
    title: h.title,
    details: h.details,
    recordedAt: h.recorded_at,
    source: h.source,
    doctor: h.doctor_id ? { id: h.doctor_id, firstName: h.doctor_first_name, lastName: h.doctor_last_name } : null,
  }));
}

/** A doctor may open a patient's record only if that patient has an appointment with them. */
async function doctorTreatsPatient(doctorId: number, patientId: number) {
  return !!(await queryOne('SELECT id FROM appointments WHERE doctor_id = ? AND patient_id = ? LIMIT 1', [doctorId, patientId]));
}

/** Logged-in patient's own health record */
patientsRouter.get('/me', requireRole('patient'), async (req, res) => {
  const user = currentUser(req);
  const p = await queryOne<PatientRow>('SELECT * FROM patients WHERE user_id = ?', [user.id]);
  if (!p) throw notFound('PATIENT_NOT_FOUND');
  res.json({ patient: mapPatient(p), history: await loadHistory(p.id) });
});

async function myPatientId(userId: number) {
  const p = await queryOne<{ id: number }>('SELECT id FROM patients WHERE user_id = ?', [userId]);
  if (!p) throw notFound('PATIENT_NOT_FOUND');
  return p.id;
}

const selfReportSchema = z.object({
  entries: z
    .array(
      z.object({
        type: z.enum(['condition', 'allergy', 'medication', 'surgery', 'note']),
        title: z.string().trim().min(1).max(200),
        details: z.string().trim().max(2000).optional(),
        recordedAt: z.string().regex(DATE_RE).optional(),
      }),
    )
    .min(1)
    .max(40),
});

/**
 * Health questionnaire: the patient adds entries to their own history
 * (before their first visit, or whenever something changes). Stored with source = 'patient'
 * so doctors can tell self-reported information apart from their own notes.
 */
patientsRouter.post('/me/history', requireRole('patient'), async (req, res) => {
  const patientId = await myPatientId(currentUser(req).id);
  const { entries } = selfReportSchema.parse(req.body);
  await withTransaction(async (conn) => {
    for (const e of entries) {
      await execute(
        `INSERT INTO medical_history (patient_id, doctor_id, source, entry_type, title, details, recorded_at) VALUES (?, NULL, 'patient', ?, ?, ?, ?)`,
        [patientId, e.type, e.title, e.details ?? null, e.recordedAt ?? clinicNow().date],
        conn,
      );
    }
  });
  res.status(201).json(await loadHistory(patientId));
});

/** Patients may delete only entries they wrote themselves, never a doctor's notes */
patientsRouter.delete('/me/history/:entryId', requireRole('patient'), async (req, res) => {
  const patientId = await myPatientId(currentUser(req).id);
  const entryId = z.coerce.number().int().parse(req.params.entryId);
  const r = await execute(`DELETE FROM medical_history WHERE id = ? AND patient_id = ? AND source = 'patient'`, [entryId, patientId]);
  if (r.affectedRows === 0) throw notFound();
  res.json(await loadHistory(patientId));
});

/** Search patients by name, phone, email or AMKA (reception desk) */
patientsRouter.get('/', requireRole('secretary'), async (req, res) => {
  const q = z.string().trim().max(100).default('').parse(req.query.q ?? '');
  const like = `%${q}%`;
  const rows = await query<PatientRow>(
    `SELECT * FROM patients
      WHERE ? = '' OR CONCAT(first_name, ' ', last_name) LIKE ? OR CONCAT(last_name, ' ', first_name) LIKE ?
         OR phone LIKE ? OR email LIKE ? OR amka LIKE ?
      ORDER BY last_name, first_name LIMIT 20`,
    [q, like, like, like, like, like],
  );
  res.json(rows.map(mapPatient));
});

/** Patient record: doctors (treating) get full history; reception gets contact details + appointments only */
patientsRouter.get('/:id', requireRole('doctor', 'secretary'), async (req, res) => {
  const user = currentUser(req);
  const id = z.coerce.number().int().parse(req.params.id);
  const p = await queryOne<PatientRow>('SELECT * FROM patients WHERE id = ?', [id]);
  if (!p) throw notFound('PATIENT_NOT_FOUND');

  if (user.role === 'doctor') {
    if (!(await doctorTreatsPatient(user.id, id))) throw forbidden('NOT_YOUR_PATIENT');
    res.json({
      patient: mapPatient(p),
      history: await loadHistory(id),
      appointments: await findAppointments('a.patient_id = ? AND a.doctor_id = ?', [id, user.id], 'a.starts_at DESC'),
    });
    return;
  }
  res.json({ patient: mapPatient(p), appointments: await findAppointments('a.patient_id = ?', [id], 'a.starts_at DESC') });
});

const historySchema = z.object({
  type: z.enum(['condition', 'allergy', 'medication', 'surgery', 'note']),
  title: z.string().trim().min(1).max(200),
  details: z.string().trim().max(5000).optional(),
  recordedAt: z.string().regex(DATE_RE).optional(),
});

patientsRouter.post('/:id/history', requireRole('doctor'), async (req, res) => {
  const user = currentUser(req);
  const id = z.coerce.number().int().parse(req.params.id);
  if (!(await doctorTreatsPatient(user.id, id))) throw forbidden('NOT_YOUR_PATIENT');
  const body = historySchema.parse(req.body);
  await execute(
    `INSERT INTO medical_history (patient_id, doctor_id, source, entry_type, title, details, recorded_at) VALUES (?, ?, 'doctor', ?, ?, ?, ?)`,
    [id, user.id, body.type, body.title, body.details ?? null, body.recordedAt ?? clinicNow().date],
  );
  res.status(201).json(await loadHistory(id));
});

patientsRouter.delete('/:id/history/:entryId', requireRole('doctor'), async (req, res) => {
  const user = currentUser(req);
  const id = z.coerce.number().int().parse(req.params.id);
  const entryId = z.coerce.number().int().parse(req.params.entryId);
  // doctors can only remove entries they wrote themselves
  const r = await execute(`DELETE FROM medical_history WHERE id = ? AND patient_id = ? AND doctor_id = ? AND source = 'doctor'`, [entryId, id, user.id]);
  if (r.affectedRows === 0) throw notFound();
  res.json(await loadHistory(id));
});
