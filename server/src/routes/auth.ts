import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { execute, queryOne, withTransaction } from '../db.js';
import { currentUser, requireAuth, signToken, type Role } from '../lib/auth.js';
import { conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { DATE_RE } from '../lib/time.js';

export const authRouter = Router();

const baseRegister = z.object({
  email: z.email().max(190).transform((e) => e.toLowerCase()),
  password: z.string().min(8).max(100),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(30).optional(),
});

const patientRegister = baseRegister.extend({
  birthDate: z.string().regex(DATE_RE).optional(),
  amka: z.string().regex(/^\d{11}$/).optional(),
});

const doctorRegister = baseRegister.extend({
  specialtyId: z.number().int().positive(),
  titleEl: z.string().trim().max(120).optional(),
  titleEn: z.string().trim().max(120).optional(),
  yearsExperience: z.number().int().min(0).max(70).optional(),
  office: z.string().trim().max(40).optional(),
});

interface UserRow {
  id: number;
  role: Role;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  phone: string | null;
}

async function emailTaken(email: string) {
  return !!(await queryOne('SELECT id FROM users WHERE email = ?', [email]));
}

/** Shape returned to the client for the logged-in user */
async function loadProfile(userId: number) {
  const user = await queryOne<UserRow & { patient_id: number | null; specialty_id: number | null }>(
    `SELECT u.id, u.role, u.email, u.first_name, u.last_name, u.phone,
            p.id AS patient_id, d.specialty_id
       FROM users u
       LEFT JOIN patients p ON p.user_id = u.id
       LEFT JOIN doctors d ON d.user_id = u.id
      WHERE u.id = ?`,
    [userId],
  );
  if (!user) return null;
  return {
    id: user.id,
    role: user.role,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    phone: user.phone,
    patientId: user.patient_id,
    specialtyId: user.specialty_id,
  };
}

async function respondWithSession(userId: number, role: Role) {
  return { token: signToken({ id: userId, role }), user: await loadProfile(userId) };
}

authRouter.post('/register', async (req, res) => {
  const body = patientRegister.parse(req.body);
  if (await emailTaken(body.email)) throw conflict('EMAIL_TAKEN');
  const hash = await bcrypt.hash(body.password, 10);

  const userId = await withTransaction(async (conn) => {
    const u = await execute(
      `INSERT INTO users (role, email, password_hash, first_name, last_name, phone) VALUES ('patient', ?, ?, ?, ?, ?)`,
      [body.email, hash, body.firstName, body.lastName, body.phone ?? null],
      conn,
    );
    await execute(
      `INSERT INTO patients (user_id, first_name, last_name, phone, email, birth_date, amka) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [u.insertId, body.firstName, body.lastName, body.phone ?? null, body.email, body.birthDate ?? null, body.amka ?? null],
      conn,
    );
    return u.insertId;
  });
  res.status(201).json(await respondWithSession(userId, 'patient'));
});

authRouter.post('/register-doctor', async (req, res) => {
  const body = doctorRegister.parse(req.body);
  if (await emailTaken(body.email)) throw conflict('EMAIL_TAKEN');
  const specialty = await queryOne('SELECT id FROM specialties WHERE id = ?', [body.specialtyId]);
  if (!specialty) throw notFound('SPECIALTY_NOT_FOUND');
  const hash = await bcrypt.hash(body.password, 10);

  const userId = await withTransaction(async (conn) => {
    const u = await execute(
      `INSERT INTO users (role, email, password_hash, first_name, last_name, phone) VALUES ('doctor', ?, ?, ?, ?, ?)`,
      [body.email, hash, body.firstName, body.lastName, body.phone ?? null],
      conn,
    );
    await execute(
      `INSERT INTO doctors (user_id, specialty_id, title_el, title_en, years_experience, office) VALUES (?, ?, ?, ?, ?, ?)`,
      [u.insertId, body.specialtyId, body.titleEl ?? '', body.titleEn ?? '', body.yearsExperience ?? 0, body.office ?? null],
      conn,
    );
    // Sensible default working hours (Mon–Fri 09:00–15:00) — the doctor can change them later.
    for (let weekday = 1; weekday <= 5; weekday++) {
      await execute(`INSERT INTO doctor_schedules (doctor_id, weekday, start_time, end_time) VALUES (?, ?, '09:00', '15:00')`, [u.insertId, weekday], conn);
    }
    return u.insertId;
  });
  res.status(201).json(await respondWithSession(userId, 'doctor'));
});

authRouter.post('/login', async (req, res) => {
  const body = z
    .object({
      email: z.string().trim().toLowerCase(),
      password: z.string(),
      // the role the user chose on the login screen ("I am a patient / doctor / reception")
      role: z.enum(['patient', 'doctor', 'secretary']).optional(),
    })
    .parse(req.body);
  const user = await queryOne<UserRow>('SELECT id, role, password_hash FROM users WHERE email = ?', [body.email]);
  if (!user || !(await bcrypt.compare(body.password, user.password_hash))) throw unauthorized('INVALID_CREDENTIALS');
  if (body.role && body.role !== user.role) throw forbidden(`ROLE_MISMATCH_${user.role.toUpperCase()}`);
  res.json(await respondWithSession(user.id, user.role));
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const profile = await loadProfile(currentUser(req).id);
  if (!profile) throw unauthorized();
  res.json({ user: profile });
});
