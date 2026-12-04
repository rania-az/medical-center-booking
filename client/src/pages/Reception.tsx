import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarDays, CalendarPlus, CalendarX2, ChevronLeft, ChevronRight, Search, UserPlus, UserRoundCheck, X } from 'lucide-react';
import { api } from '../lib/api';
import { useApi, useSocketConnected, useSocketEvent } from '../lib/hooks';
import { addDays, formatDate, fullName, loc, today } from '../lib/format';
import type { Appointment, Doctor, Localized, PatientSummary, Specialty } from '../lib/types';
import { Page } from '../components/Layout';
import { Avatar } from '../components/icons';
import { BookingCalendar, type SelectedSlot } from '../components/BookingCalendar';
import { StatusBadge } from '../components/shared';
import { Alert, Badge, Button, buttonClass, EmptyState, Field, LiveIndicator, PageHeader, Spinner, useErrorMessage } from '../components/ui';

export function ReceptionDashboard() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const connected = useSocketConnected();
  const [date, setDate] = useState(today());
  const [doctorId, setDoctorId] = useState('');
  const { data: doctors } = useApi<Doctor[]>('/doctors');
  const { data, loading, error, refresh } = useApi<Appointment[]>(`/reception/appointments?date=${date}${doctorId ? `&doctorId=${doctorId}` : ''}`);
  const [lastUpdate, setLastUpdate] = useState<number | null>(null);
  const { data: awayAll } = useApi<{ doctorId: number; firstName: string; lastName: string; specialty: Localized; reason: string | null }[]>(
    `/reception/time-off?date=${date}`,
  );
  const away = (awayAll ?? []).filter((a) => !doctorId || a.doctorId === Number(doctorId));

  useSocketEvent('appointments:changed', () => {
    refresh();
    setLastUpdate(Date.now());
  });

  const cancel = async (id: number) => {
    if (!confirm(t('appointments.cancelConfirm'))) return;
    try {
      await api.patch(`/appointments/${id}/cancel`);
      refresh();
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  const activeCount = (data ?? []).filter((a) => a.status !== 'cancelled').length;

  return (
    <Page>
      <PageHeader
        title={t('reception.title')}
        subtitle={t('reception.subtitle')}
        actions={
          <Link to="/reception/book" className={buttonClass('primary')}>
            <CalendarPlus className="size-4" /> {t('reception.newBooking')}
          </Link>
        }
      />

      <div className="card mb-6 flex flex-wrap items-end gap-4 p-4">
        <div className="flex items-end gap-2">
          <button className={buttonClass('secondary', 'sm', 'h-[42px]')} onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><ChevronLeft className="size-4" /></button>
          <Field label={t('reception.date')}>
            <input type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </Field>
          <button className={buttonClass('secondary', 'sm', 'h-[42px]')} onClick={() => setDate(addDays(date, 1))} aria-label="Next day"><ChevronRight className="size-4" /></button>
          <button className={buttonClass('ghost', 'sm', 'h-[42px]')} onClick={() => setDate(today())}>{t('doctorDash.goToday')}</button>
        </div>
        <div className="min-w-60 flex-1">
          <Field label={t('reception.chooseDoctor')}>
            <select className="input" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">{t('reception.allDoctors')}</option>
              {doctors?.map((d) => <option key={d.id} value={d.id}>Dr. {fullName(d)} — {loc(d.specialty)}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex flex-col items-end gap-1 pb-1">
          <LiveIndicator connected={connected} />
          {lastUpdate && <span className="text-xs text-slate-400">{t('reception.updated')}</span>}
        </div>
      </div>

      {away.length > 0 && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <CalendarX2 className="size-4" />
            {doctorId ? t('reception.doctorAway', { name: fullName(away[0]) }) : t('reception.doctorsAway')}
          </h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {away.map((a) => (
              <li key={a.doctorId} className="rounded-lg bg-white/70 px-3 py-1.5 text-sm text-amber-900 ring-1 ring-amber-200">
                <span className="font-semibold">Dr. {fullName(a)}</span>
                <span className="text-amber-700"> · {loc(a.specialty)}{a.reason ? ` · ${a.reason}` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-semibold text-slate-900">{formatDate(date)}</h2>
        <span className="text-sm text-slate-500">{t('reception.count', { count: activeCount })}</span>
      </div>

      {loading && !data && <Spinner />}
      {!!error && <Alert>{errorMessage(error)}</Alert>}
      {data && data.length === 0 && <EmptyState icon={<CalendarDays className="size-6" />}>{t('reception.none')}</EmptyState>}
      {data && data.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">{t('reception.time')}</th>
                <th className="px-4 py-3 font-semibold">{t('reception.step3')}</th>
                <th className="px-4 py-3 font-semibold">{t('reception.step1')}</th>
                <th className="px-4 py-3 font-semibold">{t('booking.reason')}</th>
                <th className="px-4 py-3 font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((a) => (
                <tr key={`${a.id}-${a.status}`} className={`${lastUpdate ? 'flash' : ''} ${a.status === 'cancelled' ? 'text-slate-400' : ''}`}>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">{a.start}–{a.end}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{fullName(a.patient)}</div>
                    <div className="text-xs text-slate-500">{a.patient.phone}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">Dr. {fullName(a.doctor)}</div>
                    <div className="text-xs text-slate-500">{loc(a.doctor.specialty)}{a.doctor.office ? ` · ${a.doctor.office}` : ''}</div>
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-slate-600">{a.reason ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Badge tone={a.source === 'online' ? 'violet' : 'amber'}>{t(`appointments.source.${a.source}`)}</Badge>
                      <StatusBadge status={a.status} />
                      {a.status === 'booked' && (
                        <button onClick={() => cancel(a.id)} className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title={t('appointments.cancel')}>
                          <X className="size-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

function PatientPicker({ selected, onSelect }: { selected: PatientSummary | null; onSelect: (p: PatientSummary | null) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(q.trim()), 250);
    return () => window.clearTimeout(id);
  }, [q]);
  const { data, loading } = useApi<PatientSummary[]>(debounced.length >= 2 ? `/patients?q=${encodeURIComponent(debounced)}` : null);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-4 rounded-xl border border-brand-200 bg-brand-50/60 p-4">
        <div className="flex items-center gap-3">
          <UserRoundCheck className="size-5 text-brand-700" />
          <div>
            <div className="font-semibold text-slate-900">{fullName(selected)}</div>
            <div className="text-sm text-slate-500">{[selected.phone, selected.amka].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onSelect(null)}>{t('reception.change')}</Button>
      </div>
    );
  }

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input className="input pl-10" placeholder={t('reception.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </div>
      {debounced.length >= 2 && (
        <ul className="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
          {loading && <li className="px-4 py-3 text-sm text-slate-500">{t('common.loading')}</li>}
          {data?.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">{t('reception.noResults')}</li>}
          {data?.map((p) => (
            <li key={p.id}>
              <button onClick={() => onSelect(p)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                <Avatar id={p.id} firstName={p.firstName} lastName={p.lastName} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-900">{fullName(p)}</div>
                  <div className="truncate text-xs text-slate-500">{[p.phone, p.email, p.amka].filter(Boolean).join(' · ')}</div>
                </div>
                {p.hasAccount && <Badge tone="violet">{t('reception.patientHasAccount')}</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ReceptionBook() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const { data: specialties } = useApi<Specialty[]>('/specialties');
  const [specialtyId, setSpecialtyId] = useState('');
  const { data: doctors } = useApi<Doctor[]>(specialtyId ? `/doctors?specialtyId=${specialtyId}` : null);
  const [doctorId, setDoctorId] = useState<number | null>(null);
  const [slot, setSlot] = useState<SelectedSlot | null>(null);
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!doctorId || !slot) return;
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = { doctorId, date: slot.date, time: slot.time, reason: String(form.get('reason') ?? '').trim() || undefined };
    if (mode === 'existing') {
      if (!patient) return setError(t('errors.PATIENT_REQUIRED'));
      body.patientId = patient.id;
    } else {
      body.newPatient = {
        firstName: form.get('firstName'),
        lastName: form.get('lastName'),
        phone: form.get('phone'),
        email: form.get('email'),
        birthDate: form.get('birthDate'),
        amka: form.get('amka'),
      };
    }
    setBusy(true);
    setError(null);
    try {
      const appt = await api.post<Appointment>('/appointments', body);
      setSuccess(t('reception.bookedToast', { name: fullName(appt.patient), date: formatDate(appt.date), time: appt.start }));
      setSlot(null);
      setPatient(null);
      setFormKey((k) => k + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const step = (n: number, label: string, done: boolean) => (
    <div className="mb-4 flex items-center gap-3">
      <span className={`grid size-7 place-items-center rounded-full text-sm font-bold ${done ? 'bg-brand-700 text-white' : 'bg-slate-200 text-slate-600'}`}>{n}</span>
      <h2 className="font-semibold text-slate-900">{label}</h2>
    </div>
  );

  return (
    <Page>
      <PageHeader title={t('reception.bookTitle')} subtitle={t('reception.bookSubtitle')} />
      {success && <div className="mb-6"><Alert kind="success">{success}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <section className="card p-6">
            {step(1, t('reception.step1'), !!doctorId)}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('reception.chooseSpecialty')}>
                <select className="input" value={specialtyId} onChange={(e) => { setSpecialtyId(e.target.value); setDoctorId(null); setSlot(null); }}>
                  <option value="">{t('auth.selectSpecialty')}</option>
                  {specialties?.map((s) => <option key={s.id} value={s.id}>{loc(s.name)}</option>)}
                </select>
              </Field>
              <Field label={t('reception.chooseDoctor')}>
                <select className="input" value={doctorId ?? ''} disabled={!doctors} onChange={(e) => { setDoctorId(e.target.value ? Number(e.target.value) : null); setSlot(null); }}>
                  <option value="">{t('reception.selectDoctor')}</option>
                  {doctors?.map((d) => <option key={d.id} value={d.id}>Dr. {fullName(d)} ({t('common.minutes', { count: d.slotMinutes })})</option>)}
                </select>
              </Field>
            </div>
          </section>

          {doctorId && (
            <section className="card p-6">
              {step(2, t('reception.step2'), !!slot)}
              <BookingCalendar key={doctorId} doctorId={doctorId} selected={slot} onSelect={(s) => { setSlot(s); setSuccess(null); }} />
            </section>
          )}
        </div>

        <section className="card h-fit p-6 lg:sticky lg:top-24">
          {step(3, t('reception.step3'), !!patient)}
          <div className="mb-5 flex gap-1 rounded-xl bg-slate-100 p-1">
            {(['existing', 'new'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition ${mode === m ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-500'}`}
              >
                {m === 'existing' ? <Search className="size-4" /> : <UserPlus className="size-4" />}
                {m === 'existing' ? t('reception.existingPatient') : t('reception.newPatient')}
              </button>
            ))}
          </div>

          <form key={formKey} onSubmit={submit} className="space-y-4">
            {mode === 'existing' ? (
              <PatientPicker selected={patient} onSelect={setPatient} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t('auth.firstName')}><input name="firstName" className="input" required /></Field>
                <Field label={t('auth.lastName')}><input name="lastName" className="input" required /></Field>
                <Field label={t('auth.phone')}><input name="phone" type="tel" className="input" required minLength={5} /></Field>
                <Field label={t('auth.email')} hint={t('common.optional')}><input name="email" type="email" className="input" /></Field>
                <Field label={t('auth.birthDate')} hint={t('common.optional')}><input name="birthDate" type="date" className="input" /></Field>
                <Field label={t('auth.amka')} hint={t('common.optional')}><input name="amka" className="input" pattern="\d{11}" maxLength={11} inputMode="numeric" /></Field>
              </div>
            )}
            <Field label={t('booking.reason')} hint={t('common.optional')}>
              <textarea name="reason" className="input min-h-16" maxLength={300} />
            </Field>

            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              {slot && doctorId ? (
                <span className="text-slate-700">
                  Dr. {fullName(doctors?.find((d) => d.id === doctorId) ?? { firstName: '', lastName: '' })} · <b>{formatDate(slot.date)}</b> · <b>{slot.time}</b>
                </span>
              ) : (
                <span className="text-slate-400">{t('booking.selectDayFirst')}</span>
              )}
            </div>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!slot || (mode === 'existing' && !patient)}>
              {t('reception.book')}
            </Button>
          </form>
        </section>
      </div>
    </Page>
  );
}
