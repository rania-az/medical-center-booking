import { Router } from 'express';
import { z } from 'zod';
import { execute, queryOne, withTransaction } from '../db.js';
import { currentUser, requireAuth, requireRole } from '../lib/auth.js';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../lib/errors.js';
import { clinicNow, DATE_RE, TIME_RE } from '../lib/time.js';
import { checkSlot } from '../services/availability.js';
import { findAppointment, findAppointments } from '../services/appointments.js';
import { notifyAppointmentChange } from '../realtime.js';

export const appointmentsRouter = Router();
appointmentsRouter.use(requireAuth);

const walkInPatient = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(5).max(30),
  email: z.email().max(190).optional().or(z.literal('').transform(() => undefined)),
  birthDate: z.string().regex(DATE_RE).optional().or(z.literal('').transform(() => undefined)),
  amka: z.string().regex(/^\d{11}$/).optional().or(z.literal('').transform(() => undefined)),
});

const createSchema = z.object({
  doctorId: z.number().int().positive(),
  date: z.string().regex(DATE_RE),
  time: z.string().regex(TIME_RE),
  reason: z.string().trim().max(300).optional(),
  // reception only: book for an existing patient record or register a walk-in
  patientId: z.number().int().positive().optional(),
  newPatient: walkInPatient.optional(),
});

/**
 * Book an appointment.
 * - patients book for themselves (source = online)
 * - the reception desk books for any patient, including walk-ins without an account (source = reception)
 * The whole operation runs in one transaction with the doctor row locked, and a UNIQUE index
 * on (doctor_id, starts_at, active_flag) is the final guard against double booking.
 */
appointmentsRouter.post('/', requireRole('patient', 'secretary'), async (req, res) => {
  const user = currentUser(req);
  const body = createSchema.parse(req.body);

  const { appointmentId, patientUserId } = await withTransaction(async (conn) => {
    let patientId: number;
    if (user.role === 'patient') {
      const p = await queryOne<{ id: number }>('SELECT id FROM patients WHERE user_id = ?', [user.id], conn);
      if (!p) throw notFound('PATIENT_NOT_FOUND');
      patientId = p.id;
    } else if (body.patientId) {
      const p = await queryOne<{ id: number }>('SELECT id FROM patients WHERE id = ?', [body.patientId], conn);
      if (!p) throw notFound('PATIENT_NOT_FOUND');
      patientId = p.id;
    } else if (body.newPatient) {
      const np = body.newPatient;
      const created = await execute(
        'INSERT INTO patients (first_name, last_name, phone, email, birth_date, amka) VALUES (?, ?, ?, ?, ?, ?)',
        [np.firstName, np.lastName, np.phone, np.email ?? null, np.birthDate ?? null, np.amka ?? null],
        conn,
      );
      patientId = created.insertId;
    } else {
      throw badRequest('PATIENT_REQUIRED');
    }

    const slot = await checkSlot(conn, body.doctorId, body.date, body.time);
    if (!slot.ok) throw new HttpError(slot.code === 'DOCTOR_NOT_FOUND' ? 404 : 409, slot.code);

    try {
      const result = await execute(
        `INSERT INTO appointments (doctor_id, patient_id, starts_at, ends_at, source, reason, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [body.doctorId, patientId, `${body.date} ${body.time}:00`, slot.endsAt, user.role === 'patient' ? 'online' : 'reception', body.reason ?? null, user.id],
        conn,
      );
      const owner = await queryOne<{ user_id: number | null }>('SELECT user_id FROM patients WHERE id = ?', [patientId], conn);
      return { appointmentId: result.insertId, patientUserId: owner?.user_id ?? null };
    } catch (err) {
      if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw conflict('SLOT_TAKEN');
      throw err;
    }
  });

  notifyAppointmentChange({ type: 'booked', appointmentId, doctorId: body.doctorId, date: body.date, patientUserId });
  res.status(201).json(await findAppointment(appointmentId));
});

/** The logged-in patient's appointments */
appointmentsRouter.get('/mine', requireRole('patient'), async (req, res) => {
  const user = currentUser(req);
  res.json(await findAppointments('p.user_id = ?', [user.id], 'a.starts_at DESC'));
});

async function loadForChange(id: number) {
  const appt = await findAppointment(id);
  if (!appt) throw notFound('APPOINTMENT_NOT_FOUND');
  return appt;
}

appointmentsRouter.patch('/:id/cancel', async (req, res) => {
  const user = currentUser(req);
  const id = z.coerce.number().int().parse(req.params.id);
  const appt = await loadForChange(id);

  const patientUser = await queryOne<{ user_id: number | null }>('SELECT user_id FROM patients WHERE id = ?', [appt.patient.id]);
  const allowed =
    user.role === 'secretary' ||
    (user.role === 'doctor' && appt.doctor.id === user.id) ||
    (user.role === 'patient' && patientUser?.user_id === user.id);
  if (!allowed) throw forbidden();
  if (appt.status !== 'booked') throw conflict('APPOINTMENT_NOT_ACTIVE');
  const now = clinicNow();
  if (user.role === 'patient' && `${appt.date} ${appt.start}` <= `${now.date} ${now.time}`) throw conflict('APPOINTMENT_IN_PAST');

  await execute(`UPDATE appointments SET status = 'cancelled' WHERE id = ?`, [id]);
  notifyAppointmentChange({ type: 'cancelled', appointmentId: id, doctorId: appt.doctor.id, date: appt.date, patientUserId: patientUser?.user_id });
  res.json(await findAppointment(id));
});

appointmentsRouter.patch('/:id/complete', requireRole('doctor'), async (req, res) => {
  const user = currentUser(req);
  const id = z.coerce.number().int().parse(req.params.id);
  const appt = await loadForChange(id);
  if (appt.doctor.id !== user.id) throw forbidden();
  if (appt.status !== 'booked') throw conflict('APPOINTMENT_NOT_ACTIVE');

  await execute(`UPDATE appointments SET status = 'completed' WHERE id = ?`, [id]);
  notifyAppointmentChange({ type: 'completed', appointmentId: id, doctorId: appt.doctor.id, date: appt.date });
  res.json(await findAppointment(id));
});
