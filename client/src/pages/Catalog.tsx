import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Briefcase, CalendarCheck2, CalendarX2, Clock, Euro, Languages, MapPin, Stethoscope } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { useApi } from '../lib/hooks';
import { formatDate, fullName, loc, sortByName } from '../lib/format';
import type { Appointment, Doctor, Specialty } from '../lib/types';
import { Page } from '../components/Layout';
import { Avatar, SpecialtyIcon } from '../components/icons';
import { BookingCalendar, type SelectedSlot } from '../components/BookingCalendar';
import { DoctorCard } from '../components/shared';
import { Alert, Button, buttonClass, EmptyState, PageHeader, Spinner, useErrorMessage } from '../components/ui';

export function Specialties() {
  const { t } = useTranslation();
  const { data, loading, error } = useApi<Specialty[]>('/specialties');
  const errorMessage = useErrorMessage();

  return (
    <Page>
      <PageHeader title={t('specialties.title')} subtitle={t('specialties.subtitle')} />
      {loading && <Spinner />}
      {!!error && <Alert>{errorMessage(error)}</Alert>}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {sortByName(data).map((s) => (
          <Link key={s.id} to={`/specialties/${s.id}`} className="card group flex flex-col p-6 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg hover:shadow-slate-200/60">
            <span className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700 transition group-hover:bg-brand-700 group-hover:text-white">
              <SpecialtyIcon icon={s.icon} />
            </span>
            <h2 className="mt-5 font-semibold text-slate-900">{loc(s.name)}</h2>
            <p className="mt-2 flex-1 text-sm text-slate-600">{loc(s.description)}</p>
            <div className="mt-5 flex items-center justify-between text-sm">
              <span className="text-slate-500">{t('specialties.doctorsCount', { count: s.doctorCount ?? 0 })}</span>
              <span className="flex items-center gap-1 font-semibold text-brand-700">
                {t('specialties.seeDoctors')} <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </Page>
  );
}

export function SpecialtyDoctors() {
  const { t } = useTranslation();
  const { id } = useParams();
  const { data, loading, error } = useApi<Specialty & { doctors: Doctor[] }>(`/specialties/${id}`);
  const errorMessage = useErrorMessage();

  return (
    <Page>
      <Link to="/specialties" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" /> {t('doctors.allSpecialties')}
      </Link>
      {loading && <Spinner />}
      {!!error && <Alert>{errorMessage(error)}</Alert>}
      {data && (
        <>
          <PageHeader
            title={
              <span className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-brand-700 text-white"><SpecialtyIcon icon={data.icon} /></span>
                {loc(data.name)}
              </span>
            }
            subtitle={`${loc(data.description)} ${t('doctors.subtitle')}`}
          />
          {data.doctors.length === 0 ? (
            <EmptyState icon={<Stethoscope className="size-6" />}>{t('doctors.noDoctors')}</EmptyState>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {data.doctors.map((d) => <DoctorCard key={d.id} doctor={d} />)}
            </div>
          )}
        </>
      )}
    </Page>
  );
}

export function DoctorProfile() {
  const { t } = useTranslation();
  const { id } = useParams();
  const doctorId = Number(id);
  const { user } = useAuth();
  const errorMessage = useErrorMessage();
  const { data: doctor, loading, error } = useApi<Doctor>(`/doctors/${doctorId}`);
  const [selected, setSelected] = useState<SelectedSlot | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Appointment | null>(null);

  const book = async () => {
    if (!selected) return;
    setBusy(true);
    setBookError(null);
    try {
      const appt = await api.post<Appointment>('/appointments', { doctorId, date: selected.date, time: selected.time, reason: reason || undefined });
      setSelected(null);
      setReason('');
      setBooked(appt);
    } catch (err) {
      setBookError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner />;
  if (error || !doctor) return <Page><Alert>{errorMessage(error)}</Alert></Page>;

  const days = [1, 2, 3, 4, 5, 6, 7];

  return (
    <Page>
      <Link to={`/specialties/${doctor.specialty.id}`} className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" /> {loc(doctor.specialty)}
      </Link>

      <div className="grid gap-8 lg:grid-cols-[340px_1fr]">
        {/* Profile */}
        <aside className="space-y-6">
          <div className="card p-6">
            <div className="flex flex-col items-center text-center">
              <Avatar id={doctor.id} firstName={doctor.firstName} lastName={doctor.lastName} size="lg" />
              <h1 className="mt-4 text-xl font-bold text-slate-900">Dr. {fullName(doctor)}</h1>
              <p className="text-sm font-medium text-brand-700">{loc(doctor.title) || loc(doctor.specialty)}</p>
            </div>
            <dl className="mt-6 space-y-3 border-t border-slate-100 pt-6 text-sm">
              {[
                { icon: Briefcase, label: t('doctors.yearsExp', { count: doctor.yearsExperience }) },
                doctor.office && { icon: MapPin, label: `${t('doctors.office')} ${doctor.office}` },
                { icon: Clock, label: `${t('doctors.slot')}: ${t('common.minutes', { count: doctor.slotMinutes })}` },
                doctor.consultationFee !== null && { icon: Euro, label: `${t('doctors.fee')}: ${t('common.euro', { value: doctor.consultationFee })}` },
                doctor.languages.length > 0 && { icon: Languages, label: doctor.languages.join(', ') },
              ]
                .filter(Boolean)
                .map((row) => {
                  const r = row as { icon: typeof Clock; label: string };
                  return (
                    <div key={r.label} className="flex items-center gap-2.5 text-slate-600">
                      <r.icon className="size-4 shrink-0 text-slate-400" />
                      {r.label}
                    </div>
                  );
                })}
            </dl>
            {loc(doctor.bio) && (
              <div className="mt-6 border-t border-slate-100 pt-6">
                <h2 className="text-sm font-semibold text-slate-900">{t('doctors.about')}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{loc(doctor.bio)}</p>
              </div>
            )}
          </div>

          <div className="card p-6">
            <h2 className="text-sm font-semibold text-slate-900">{t('doctors.workingHours')}</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {days.map((d) => {
                const blocks = doctor.schedule?.filter((s) => s.weekday === d) ?? [];
                return (
                  <li key={d} className="flex justify-between gap-4">
                    <span className="text-slate-500">{t(`weekdays.${d}`)}</span>
                    <span className={blocks.length ? 'font-medium text-slate-800' : 'text-slate-400'}>
                      {blocks.length ? blocks.map((b) => `${b.start}–${b.end}`).join(', ') : '—'}
                    </span>
                  </li>
                );
              })}
            </ul>
            {doctor.timeOff && doctor.timeOff.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-800">
                  <CalendarX2 className="size-4" /> {t('doctors.upcomingTimeOff')}
                </h3>
                <ul className="mt-2 space-y-1.5">
                  {doctor.timeOff.map((d) => (
                    <li key={d} className="rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-medium capitalize text-amber-900">{formatDate(d)}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </aside>

        {/* Booking */}
        <section className="card p-6 sm:p-8">
          <h2 className="mb-6 flex items-center gap-2 text-lg font-bold text-slate-900">
            <CalendarCheck2 className="size-5 text-brand-700" /> {t('booking.title')}
          </h2>

          {booked ? (
            <div className="flex flex-col items-center py-10 text-center">
              <div className="grid size-16 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                <CalendarCheck2 className="size-8" />
              </div>
              <h3 className="mt-5 text-xl font-bold text-slate-900">{t('booking.successTitle')}</h3>
              <p className="mt-2 text-slate-600">{t('booking.successText', { date: formatDate(booked.date), time: booked.start })}</p>
              <div className="mt-8 flex gap-3">
                <Link to="/appointments" className={buttonClass('primary')}>{t('booking.viewMyAppointments')}</Link>
                <Button variant="secondary" onClick={() => setBooked(null)}>{t('booking.bookAnother')}</Button>
              </div>
            </div>
          ) : (
            <>
              <BookingCalendar doctorId={doctorId} selected={selected} onSelect={setSelected} />

              {selected && (
                <div className="mt-8 rounded-2xl border border-brand-200 bg-brand-50/60 p-5">
                  <h3 className="font-semibold text-slate-900">{t('booking.summary')}</h3>
                  <p className="mt-1 text-sm text-slate-700">
                    Dr. {fullName(doctor)} · <span className="font-semibold">{formatDate(selected.date)}</span> · <span className="font-semibold">{selected.time}</span>
                  </p>

                  {user?.role === 'patient' ? (
                    <div className="mt-4 space-y-4">
                      <label className="block">
                        <span className="label">{t('booking.reason')}</span>
                        <textarea className="input min-h-20" maxLength={300} placeholder={t('booking.reasonPlaceholder')} value={reason} onChange={(e) => setReason(e.target.value)} />
                      </label>
                      {bookError && <Alert>{bookError}</Alert>}
                      <Button size="lg" onClick={book} loading={busy}>
                        {busy ? t('booking.booking') : t('booking.confirm')}
                      </Button>
                    </div>
                  ) : user ? (
                    <div className="mt-4"><Alert kind="info">{t('booking.staffCannotBook')}</Alert></div>
                  ) : (
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <span className="text-sm text-slate-600">{t('booking.loginToBook')}</span>
                      <Link to="/login?as=patient" state={{ from: `/doctors/${doctorId}` }} className={buttonClass('primary', 'sm')}>{t('nav.login')}</Link>
                      <Link to="/register?as=patient" className={buttonClass('secondary', 'sm')}>{t('nav.register')}</Link>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </Page>
  );
}
