export type Role = 'patient' | 'doctor' | 'secretary';
export type Localized = { el: string; en: string };

export interface User {
  id: number;
  role: Role;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  patientId: number | null;
  specialtyId: number | null;
}

export interface Specialty {
  id: number;
  slug: string;
  name: Localized;
  description: Localized;
  icon: string;
  doctorCount?: number;
}

export interface Doctor {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  specialty: { id: number } & Localized;
  title: Localized;
  bio: { el: string | null; en: string | null };
  yearsExperience: number;
  office: string | null;
  languages: string[];
  consultationFee: number | null;
  slotMinutes: number;
  schedule?: { weekday: number; start: string; end: string }[];
  /** upcoming days off (YYYY-MM-DD), only on the single-doctor endpoint */
  timeOff?: string[];
}

export interface TimeOff {
  id: number;
  date: string;
  reason: string | null;
}

export interface Slot {
  time: string;
  available: boolean;
}

export interface DayAvailability {
  date: string;
  weekday: number;
  closed: boolean;
  timeOffReason: string | null;
  slots: Slot[];
}

export interface Availability {
  doctorId: number;
  now: { date: string; time: string };
  days: DayAvailability[];
}

export type AppointmentStatus = 'booked' | 'completed' | 'cancelled';

export interface PatientSummary {
  id: number;
  hasAccount: boolean;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  amka?: string | null;
}

export interface Appointment {
  id: number;
  date: string;
  start: string;
  end: string;
  status: AppointmentStatus;
  source: 'online' | 'reception';
  reason: string | null;
  createdAt: string;
  doctor: { id: number; firstName: string; lastName: string; office: string | null; specialty: Localized };
  patient: PatientSummary;
}

export type HistoryType = 'condition' | 'allergy' | 'medication' | 'surgery' | 'note';

export interface HistoryEntry {
  id: number;
  type: HistoryType;
  title: string;
  details: string | null;
  recordedAt: string;
  /** 'patient' = self-reported via the health questionnaire */
  source: 'patient' | 'doctor';
  doctor: { id: number; firstName: string | null; lastName: string | null } | null;
}

export interface ScheduleSettings {
  slotMinutes: number;
  weekly: { weekday: number; start: string; end: string }[];
  timeOff: { id: number; date: string; reason: string | null }[];
}
