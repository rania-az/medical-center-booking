import { query } from '../db.js';

export interface AppointmentRow {
  id: number;
  starts_at: string;
  ends_at: string;
  status: 'booked' | 'completed' | 'cancelled';
  source: 'online' | 'reception';
  reason: string | null;
  created_at: string;
  doctor_id: number;
  doctor_first_name: string;
  doctor_last_name: string;
  office: string | null;
  specialty_el: string;
  specialty_en: string;
  patient_id: number;
  patient_user_id: number | null;
  patient_first_name: string;
  patient_last_name: string;
  patient_phone: string | null;
  patient_email: string | null;
  patient_birth_date: string | null;
}

const APPOINTMENT_SELECT = `
  SELECT a.id, a.starts_at, a.ends_at, a.status, a.source, a.reason, a.created_at,
         a.doctor_id, du.first_name AS doctor_first_name, du.last_name AS doctor_last_name, d.office,
         s.name_el AS specialty_el, s.name_en AS specialty_en,
         p.id AS patient_id, p.user_id AS patient_user_id, p.first_name AS patient_first_name,
         p.last_name AS patient_last_name, p.phone AS patient_phone, p.email AS patient_email,
         p.birth_date AS patient_birth_date
    FROM appointments a
    JOIN doctors d ON d.user_id = a.doctor_id
    JOIN users du ON du.id = d.user_id
    JOIN specialties s ON s.id = d.specialty_id
    JOIN patients p ON p.id = a.patient_id`;

export function mapAppointment(r: AppointmentRow) {
  return {
    id: r.id,
    date: r.starts_at.slice(0, 10),
    start: r.starts_at.slice(11, 16),
    end: r.ends_at.slice(11, 16),
    status: r.status,
    source: r.source,
    reason: r.reason,
    createdAt: r.created_at,
    doctor: {
      id: r.doctor_id,
      firstName: r.doctor_first_name,
      lastName: r.doctor_last_name,
      office: r.office,
      specialty: { el: r.specialty_el, en: r.specialty_en },
    },
    patient: {
      id: r.patient_id,
      hasAccount: r.patient_user_id !== null,
      firstName: r.patient_first_name,
      lastName: r.patient_last_name,
      phone: r.patient_phone,
      email: r.patient_email,
      birthDate: r.patient_birth_date,
    },
  };
}

export async function findAppointments(where: string, params: (string | number)[], order = 'a.starts_at ASC') {
  const rows = await query<AppointmentRow>(`${APPOINTMENT_SELECT} WHERE ${where} ORDER BY ${order}`, params);
  return rows.map(mapAppointment);
}

export async function findAppointment(id: number) {
  const [appt] = await findAppointments('a.id = ?', [id]);
  return appt ?? null;
}
