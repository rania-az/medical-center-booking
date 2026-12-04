import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CalendarOff, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList, FileText, Mail, Phone, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { useApi, useSocketConnected, useSocketEvent } from '../lib/hooks';
import { addDays, age, dayNumber, formatDate, formatShortDate, fullName, today, weekdayShort } from '../lib/format';
import type { Appointment, HistoryEntry, HistoryType, PatientSummary, ScheduleSettings, TimeOff } from '../lib/types';
import { Page } from '../components/Layout';
import { Avatar } from '../components/icons';
import { HistoryList, StatusBadge } from '../components/shared';
import { Alert, Badge, Button, buttonClass, EmptyState, Field, LiveIndicator, PageHeader, Spinner, useErrorMessage } from '../components/ui';

/** Monday of the week containing `date` */
function weekStart(date: string) {
  const d = new Date(`${date}T12:00:00`);
  const offset = (d.getDay() + 6) % 7;
  return addDays(date, -offset);
}

/** "2026-12-17" -> "2026-12-01" */
const monthOf = (date: string) => `${date.slice(0, 8)}01`;

function addMonths(monthStart: string, n: number) {
  const [y, m] = monthStart.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/** Jump straight to any month: month + year dropdowns */
function MonthPicker({ month, onChange }: { month: string; onChange: (monthStart: string) => void }) {
  const { t, i18n } = useTranslation();
  const [year, mon] = month.split('-').map(Number);
  const thisYear = Number(today().slice(0, 4));
  // a few years back for history, one year ahead for planning
  const years = Array.from({ length: 6 }, (_, i) => thisYear - 4 + i);
  if (!years.includes(year)) years.push(year);
  const set = (y: number, m: number) => onChange(`${y}-${String(m).padStart(2, '0')}-01`);
  // Formatting "month + year" gives the nominative form in Greek ("Δεκέμβριος", not "Δεκεμβρίου");
  // we then keep only the month part.
  const monthName = (m: number) =>
    new Intl.DateTimeFormat(i18n.language === 'el' ? 'el-GR' : 'en-GB', { month: 'long', year: 'numeric' })
      .formatToParts(new Date(2000, m - 1, 1))
      .find((p) => p.type === 'month')!.value;

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={t('doctorDash.selectMonth')}
        className="input w-auto py-1.5 font-semibold capitalize"
        value={mon}
        onChange={(e) => set(year, Number(e.target.value))}
      >
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <option key={m} value={m} className="capitalize">{monthName(m)}</option>
        ))}
      </select>
      <select
        aria-label={t('doctorDash.selectYear')}
        className="input w-auto py-1.5 font-semibold"
        value={year}
        onChange={(e) => set(Number(e.target.value), mon)}
      >
        {years.sort().map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  );
}

/**
 * Month grid (6 weeks, Monday first). Each day shows how many appointments the doctor
 * has and the first few times; clicking a day shows its appointments below.
 */
function MonthGrid({ month, gridStart, appointments, timeOff, activeDate, onPick }: {
  month: string;
  gridStart: string;
  appointments: Appointment[];
  timeOff: Map<string, TimeOff>;
  activeDate: string;
  onPick: (date: string) => void;
}) {
  const { t } = useTranslation();
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  return (
    <div>
      <div className="mb-1 grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {[1, 2, 3, 4, 5, 6, 7].map((d) => <span key={d}>{t(`weekdays.${d}`).slice(0, 3)}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const list = appointments.filter((a) => a.date === d && a.status !== 'cancelled');
          const inMonth = d.slice(0, 7) === month.slice(0, 7);
          const isActive = d === activeDate;
          const isToday = d === today();
          const off = timeOff.get(d);
          const border = isActive ? 'border-brand-700 ring-2 ring-brand-200' : off ? 'border-amber-300' : isToday ? 'border-brand-300' : 'border-slate-200';
          const bg = off ? 'bg-amber-50' : isToday ? 'bg-brand-50/60' : inMonth ? 'bg-white hover:bg-slate-50' : 'bg-slate-50/70';
          return (
            <button
              key={d}
              onClick={() => onPick(d)}
              title={off ? `${t('doctorDash.dayOff')}${off.reason ? ` — ${off.reason}` : ''}` : undefined}
              className={`flex min-h-16 min-w-0 flex-col items-stretch rounded-xl border p-1.5 text-left transition sm:min-h-24 sm:p-2 ${border} ${bg} ${inMonth ? '' : 'text-slate-400'} ${off && !inMonth ? 'opacity-60' : ''}`}
            >
              <span className="flex items-center justify-between">
                <span className={`text-sm font-semibold ${isToday ? 'grid size-6 place-items-center rounded-full bg-brand-700 text-white' : ''}`}>{dayNumber(d)}</span>
                {list.length > 0 && <span className="rounded-full bg-brand-100 px-1.5 text-[11px] font-semibold text-brand-800">{list.length}</span>}
              </span>
              {off && (
                <span className="mt-1 block truncate rounded bg-amber-100 px-1 text-[11px] font-semibold text-amber-800">
                  {t('doctorDash.dayOff')}
                  <span className="hidden font-normal lg:inline">{off.reason ? ` · ${off.reason}` : ''}</span>
                </span>
              )}
              <span className="mt-1 hidden space-y-0.5 sm:block">
                {list.slice(0, 2).map((a) => (
                  <span key={a.id} className="block truncate rounded bg-brand-50 px-1 text-[11px] text-brand-900">
                    {a.start} {a.patient.lastName}
                  </span>
                ))}
                {list.length > 2 && <span className="block text-[11px] text-slate-500">{t('doctorDash.more', { count: list.length - 2 })}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DoctorDashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const errorMessage = useErrorMessage();
  const connected = useSocketConnected();
  const [view, setView] = useState<'week' | 'month'>('week');
  const [monday, setMonday] = useState(() => weekStart(today()));
  const [month, setMonth] = useState(() => monthOf(today()));
  const [activeDate, setActiveDate] = useState(today());
  const [toast, setToast] = useState(false);
  const sunday = addDays(monday, 6);
  const gridStart = weekStart(month);
  const [from, to] = view === 'week' ? [monday, sunday] : [gridStart, addDays(gridStart, 41)];
  const { data, loading, error, refresh } = useApi<Appointment[]>(`/doctor/appointments?from=${from}&to=${to}`);
  // "Today" card always shows today, whatever period is on screen
  const { data: todayData, refresh: refreshToday } = useApi<Appointment[]>(`/doctor/appointments?from=${today()}&to=${today()}`);
  const { data: timeOffList } = useApi<TimeOff[]>(`/doctor/time-off?from=${from}&to=${to}`);
  const timeOff = new Map((timeOffList ?? []).map((o) => [o.date, o]));
  const activeOff = timeOff.get(activeDate);

  useSocketEvent('appointments:changed', () => {
    refresh();
    refreshToday();
    setToast(true);
    window.setTimeout(() => setToast(false), 4000);
  });

  const act = async (id: number, action: 'cancel' | 'complete') => {
    if (action === 'cancel' && !confirm(t('doctorDash.cancelConfirm'))) return;
    try {
      await api.patch(`/appointments/${id}/${action}`);
      refresh();
      refreshToday();
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  // appointments of the period on screen (for the month: only days of that month, not the grid padding)
  const inPeriod = (data ?? []).filter((a) => a.status !== 'cancelled' && (view === 'week' || a.date.slice(0, 7) === month.slice(0, 7)));
  const dayList = (data ?? []).filter((a) => a.date === activeDate);
  const todayCount = (todayData ?? []).filter((a) => a.status !== 'cancelled').length;

  /** arrows move one week or one month, depending on the view */
  const shift = (n: number) => {
    if (view === 'week') {
      const m = addDays(monday, 7 * n);
      setMonday(m);
      setActiveDate(m);
    } else {
      const m = addMonths(month, n);
      setMonth(m);
      setActiveDate(m);
    }
  };

  const goToday = () => {
    setMonday(weekStart(today()));
    setMonth(monthOf(today()));
    setActiveDate(today());
  };

  /** calendar button: switch week <-> month, keeping the selected day in view */
  const toggleView = () => {
    if (view === 'week') {
      setMonth(monthOf(activeDate));
      setView('month');
    } else {
      setMonday(weekStart(activeDate));
      setView('week');
    }
  };

  const pickDay = (d: string) => {
    setActiveDate(d);
    if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(monthOf(d));
  };

  return (
    <Page>
      <PageHeader
        title={t('doctorDash.title', { name: user?.lastName })}
        subtitle={t('doctorDash.subtitle')}
        actions={<LiveIndicator connected={connected} />}
      />

      {toast && <div className="mb-4"><Alert kind="info">{t('doctorDash.newAppointmentToast')}</Alert></div>}

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        {[
          { label: t('doctorDash.today'), value: todayCount },
          { label: view === 'week' ? t('doctorDash.weekTotal') : t('doctorDash.monthTotal'), value: inPeriod.length },
          { label: t('doctorDash.completed'), value: inPeriod.filter((a) => a.status === 'completed').length },
        ].map((s) => (
          <div key={s.label} className="card p-5">
            <div className="text-sm text-slate-500">{s.label}</div>
            <div className="mt-1 text-3xl font-bold text-slate-900">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="card p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button onClick={() => shift(-1)} className={buttonClass('secondary', 'sm')} aria-label={view === 'week' ? t('doctorDash.prevWeek') : t('doctorDash.prevMonth')} title={view === 'week' ? t('doctorDash.prevWeek') : t('doctorDash.prevMonth')}><ChevronLeft className="size-4" /></button>
            <button onClick={() => shift(1)} className={buttonClass('secondary', 'sm')} aria-label={view === 'week' ? t('doctorDash.nextWeek') : t('doctorDash.nextMonth')} title={view === 'week' ? t('doctorDash.nextWeek') : t('doctorDash.nextMonth')}><ChevronRight className="size-4" /></button>
            <button
              onClick={toggleView}
              className={buttonClass(view === 'month' ? 'primary' : 'secondary', 'sm')}
              title={view === 'week' ? t('doctorDash.monthView') : t('doctorDash.weekView')}
              aria-pressed={view === 'month'}
            >
              <CalendarDays className="size-4" />
              <span className="hidden sm:inline">{view === 'week' ? t('doctorDash.monthView') : t('doctorDash.weekView')}</span>
            </button>
            <button onClick={goToday} className={buttonClass('ghost', 'sm')}>{t('doctorDash.goToday')}</button>
          </div>
          {view === 'week' ? (
            <span className="text-sm font-semibold text-slate-700">{formatShortDate(monday)} – {formatShortDate(sunday)}</span>
          ) : (
            <MonthPicker
              month={month}
              onChange={(m) => {
                setMonth(m);
                setActiveDate(m);
              }}
            />
          )}
        </div>

        {view === 'month' ? (
          <MonthGrid month={month} gridStart={gridStart} appointments={data ?? []} timeOff={timeOff} activeDate={activeDate} onPick={pickDay} />
        ) : (
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {week.map((d) => {
            const count = inPeriod.filter((a) => a.date === d).length;
            const isActive = d === activeDate;
            const off = timeOff.get(d);
            return (
              <button
                key={d}
                onClick={() => setActiveDate(d)}
                title={off ? `${t('doctorDash.dayOff')}${off.reason ? ` — ${off.reason}` : ''}` : undefined}
                className={`flex min-w-0 flex-col items-center rounded-xl border py-2.5 transition ${
                  isActive
                    ? off ? 'border-amber-500 bg-amber-500 text-white' : 'border-brand-700 bg-brand-700 text-white'
                    : off ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : d === today() ? 'border-brand-300 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="text-[11px] font-medium uppercase opacity-80">{weekdayShort(d)}</span>
                <span className="text-lg font-bold">{dayNumber(d)}</span>
                <span className={`mt-0.5 max-w-full truncate rounded-full px-2 text-[11px] font-semibold ${isActive ? 'bg-white/20' : off ? 'bg-amber-100 text-amber-800' : count ? 'bg-brand-100 text-brand-800' : 'text-slate-400'}`}>
                  {off ? t('doctorDash.dayOff') : count}
                </span>
              </button>
            );
          })}
        </div>
        )}

        <h2 className="mb-3 mt-8 font-semibold text-slate-900">{formatDate(activeDate)}</h2>
        {activeOff && (
          <div className="mb-3">
            <Alert kind="warning">
              <span className="font-semibold">{t('doctorDash.dayOffNotice')}</span>
              {activeOff.reason ? ` — ${activeOff.reason}` : ''}
            </Alert>
          </div>
        )}
        {loading && !data && <Spinner />}
        {!!error && <Alert>{errorMessage(error)}</Alert>}
        {data && dayList.length === 0 && (
          <EmptyState icon={<CalendarDays className="size-6" />}>{t('doctorDash.noAppointments')}</EmptyState>
        )}
        <ul className="divide-y divide-slate-100">
          {dayList.map((a) => (
            <li key={a.id} className={`flex flex-col gap-3 py-4 sm:flex-row sm:items-center ${a.status === 'cancelled' ? 'opacity-50' : ''}`}>
              <div className="w-28 shrink-0">
                <div className="font-bold text-slate-900">{a.start}</div>
                <div className="text-xs text-slate-500">– {a.end}</div>
              </div>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar id={a.patient.id} firstName={a.patient.firstName} lastName={a.patient.lastName} size="sm" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{fullName(a.patient)}</span>
                    <StatusBadge status={a.status} />
                    <Badge tone={a.source === 'online' ? 'violet' : 'amber'}>{t(`appointments.source.${a.source}`)}</Badge>
                  </div>
                  <div className="truncate text-sm text-slate-500">
                    {a.patient.birthDate && `${t('record.age', { count: age(a.patient.birthDate) ?? 0 })} · `}
                    {a.reason ?? '—'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to={`/doctor/patients/${a.patient.id}`} className={buttonClass('secondary', 'sm')}>
                  <FileText className="size-4" /> {t('doctorDash.viewRecord')}
                </Link>
                {a.status === 'booked' && (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => act(a.id, 'complete')} title={t('doctorDash.markCompleted')}>
                      <Check className="size-4 text-emerald-600" />
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => act(a.id, 'cancel')} title={t('appointments.cancel')}>
                      <X className="size-4" />
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Page>
  );
}

const HISTORY_TYPES: HistoryType[] = ['condition', 'allergy', 'medication', 'surgery', 'note'];

export function PatientRecord() {
  const { t } = useTranslation();
  const { id } = useParams();
  const { user } = useAuth();
  const errorMessage = useErrorMessage();
  const { data, setData, loading, error } = useApi<{ patient: PatientSummary; history: HistoryEntry[]; appointments: Appointment[] }>(`/patients/${id}`);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const addEntry = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setFormError(null);
    try {
      const history = await api.post<HistoryEntry[]>(`/patients/${id}/history`, {
        type: form.get('type'),
        title: String(form.get('title')).trim(),
        details: String(form.get('details') ?? '').trim() || undefined,
        recordedAt: form.get('recordedAt') || undefined,
      });
      setData((d) => (d ? { ...d, history } : d));
      setAdding(false);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const deleteEntry = async (entryId: number) => {
    if (!confirm(`${t('record.delete')}?`)) return;
    const history = await api.delete<HistoryEntry[]>(`/patients/${id}/history/${entryId}`);
    setData((d) => (d ? { ...d, history } : d));
  };

  return (
    <Page>
      <Link to="/doctor" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" /> {t('nav.dashboard')}
      </Link>
      {loading && <Spinner />}
      {!!error && <Alert>{errorMessage(error)}</Alert>}
      {data && (
        <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
          <aside className="space-y-6">
            <div className="card p-6">
              <div className="flex items-center gap-4">
                <Avatar id={data.patient.id} firstName={data.patient.firstName} lastName={data.patient.lastName} size="lg" />
                <div>
                  <h1 className="text-xl font-bold text-slate-900">{fullName(data.patient)}</h1>
                  {data.patient.birthDate && <p className="text-sm text-slate-500">{t('record.age', { count: age(data.patient.birthDate) ?? 0 })}</p>}
                  {!data.patient.hasAccount && <Badge tone="amber">{t('record.walkIn')}</Badge>}
                </div>
              </div>
              <h2 className="mt-6 border-t border-slate-100 pt-5 text-sm font-semibold text-slate-900">{t('record.contact')}</h2>
              <dl className="mt-3 space-y-2 text-sm text-slate-600">
                {data.patient.phone && <div className="flex items-center gap-2"><Phone className="size-4 text-slate-400" />{data.patient.phone}</div>}
                {data.patient.email && <div className="flex items-center gap-2 truncate"><Mail className="size-4 text-slate-400" />{data.patient.email}</div>}
                {data.patient.amka && <div className="flex items-center gap-2"><span className="text-xs font-semibold text-slate-400">{t('auth.amka')}</span>{data.patient.amka}</div>}
                {data.patient.birthDate && <div className="flex items-center gap-2"><CalendarDays className="size-4 text-slate-400" />{formatShortDate(data.patient.birthDate)}</div>}
              </dl>
            </div>
            <div className="card p-6">
              <h2 className="text-sm font-semibold text-slate-900">{t('record.appointmentsWithYou')}</h2>
              <ul className="mt-3 space-y-3">
                {data.appointments.map((a) => (
                  <li key={a.id} className="text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800">{formatShortDate(a.date)} · {a.start}</span>
                      <StatusBadge status={a.status} />
                    </div>
                    {a.reason && <p className="truncate text-slate-500">{a.reason}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <section className="card p-6 sm:p-8">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <ClipboardList className="size-5 text-brand-700" />
                <h2 className="font-semibold text-slate-900">{t('record.history')}</h2>
                <Badge tone="brand">{data.history.length}</Badge>
              </div>
              {!adding && <Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" />{t('record.addEntry')}</Button>}
            </div>

            {adding && (
              <form onSubmit={addEntry} className="mb-8 space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                {formError && <Alert>{formError}</Alert>}
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label={t('record.type')}>
                    <select name="type" className="input" defaultValue="note">
                      {HISTORY_TYPES.map((ty) => <option key={ty} value={ty}>{t(`health.types.${ty}`)}</option>)}
                    </select>
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label={t('record.entryTitle')}><input name="title" className="input" required maxLength={200} /></Field>
                  </div>
                </div>
                <Field label={t('record.details')} hint={t('common.optional')}>
                  <textarea name="details" className="input min-h-24" maxLength={5000} />
                </Field>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <Field label={t('record.date')}><input name="recordedAt" type="date" className="input" defaultValue={today()} /></Field>
                  <div className="flex gap-2">
                    <Button type="button" variant="ghost" onClick={() => setAdding(false)}>{t('common.cancel')}</Button>
                    <Button type="submit" loading={busy}>{t('common.save')}</Button>
                  </div>
                </div>
              </form>
            )}

            {data.history.length === 0 ? (
              <p className="text-slate-500">{t('record.noHistory')}</p>
            ) : (
              <HistoryList entries={data.history} onDelete={deleteEntry} canDelete={(e) => e.doctor?.id === user?.id} />
            )}
          </section>
        </div>
      )}
    </Page>
  );
}

type Block = { weekday: number; start: string; end: string };

export function ScheduleSettingsPage() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const { data, setData, loading, error } = useApi<ScheduleSettings>('/doctor/schedule');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [offDate, setOffDate] = useState('');
  const [offReason, setOffReason] = useState('');
  const [offError, setOffError] = useState<string | null>(null);

  if (loading) return <Spinner />;
  if (error || !data) return <Page><Alert>{errorMessage(error)}</Alert></Page>;

  const update = (weekly: Block[]) => setData({ ...data, weekly });
  const setBlock = (index: number, patch: Partial<Block>) => update(data.weekly.map((b, i) => (i === index ? { ...b, ...patch } : b)));

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await api.put('/doctor/schedule', { slotMinutes: data.slotMinutes, weekly: data.weekly });
      setMessage({ kind: 'success', text: t('schedule.saved') });
    } catch (err) {
      setMessage({ kind: 'error', text: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const addOff = async (e: FormEvent) => {
    e.preventDefault();
    setOffError(null);
    try {
      const created = await api.post<{ id: number; date: string; reason: string | null }>('/doctor/time-off', { date: offDate, reason: offReason || undefined });
      setData({ ...data, timeOff: [...data.timeOff, created].sort((a, b) => a.date.localeCompare(b.date)) });
      setOffDate('');
      setOffReason('');
    } catch (err) {
      setOffError(errorMessage(err));
    }
  };

  const removeOff = async (id: number) => {
    await api.delete(`/doctor/time-off/${id}`);
    setData({ ...data, timeOff: data.timeOff.filter((o) => o.id !== id) });
  };

  return (
    <Page>
      <PageHeader title={t('schedule.title')} subtitle={t('schedule.subtitle')} />
      <div className="grid gap-8 xl:grid-cols-[1fr_340px]">
        <section className="card min-w-0 p-6 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-semibold text-slate-900">{t('schedule.weekly')}</h2>
            <label className="flex items-center gap-2 text-sm">
              <span className="font-medium text-slate-700">{t('schedule.slotLength')}</span>
              <select className="input w-auto" value={data.slotMinutes} onChange={(e) => setData({ ...data, slotMinutes: Number(e.target.value) })}>
                {[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{t('common.minutes', { count: m })}</option>)}
              </select>
            </label>
          </div>

          <ul className="mt-6 divide-y divide-slate-100">
            {[1, 2, 3, 4, 5, 6, 7].map((day) => {
              const blocks = data.weekly.map((b, i) => ({ ...b, i })).filter((b) => b.weekday === day);
              return (
                <li key={day} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
                  <span className="w-32 shrink-0 pt-2 font-medium text-slate-800">{t(`weekdays.${day}`)}</span>
                  <div className="flex-1 space-y-2">
                    {blocks.length === 0 && <p className="pt-2 text-sm text-slate-400">{t('schedule.notWorking')}</p>}
                    {blocks.map((b) => (
                      <div key={b.i} className="flex flex-wrap items-center gap-2">
                        <input type="time" className="input w-36" value={b.start} step={300} onChange={(e) => setBlock(b.i, { start: e.target.value })} />
                        <span className="text-slate-400">–</span>
                        <input type="time" className="input w-36" value={b.end} step={300} onChange={(e) => setBlock(b.i, { end: e.target.value })} />
                        <button className={buttonClass('ghost', 'sm')} onClick={() => update(data.weekly.filter((_, i) => i !== b.i))} aria-label="Remove">
                          <Trash2 className="size-4 text-slate-400" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button className={buttonClass('ghost', 'sm', 'self-start whitespace-nowrap text-brand-700')} onClick={() => update([...data.weekly, { weekday: day, start: '09:00', end: '14:00' }])}>
                    <Plus className="size-4" /> {t('schedule.addBlock')}
                  </button>
                </li>
              );
            })}
          </ul>
          {message && <div className="mt-4"><Alert kind={message.kind}>{message.text}</Alert></div>}
          <div className="mt-6 flex justify-end">
            <Button onClick={save} loading={saving}>{saving ? t('common.saving') : t('common.save')}</Button>
          </div>
        </section>

        <aside className="card h-fit p-6">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><CalendarOff className="size-5 text-brand-700" />{t('schedule.timeOff')}</h2>
          <p className="mt-1 text-sm text-slate-500">{t('schedule.timeOffSubtitle')}</p>
          <form onSubmit={addOff} className="mt-5 space-y-3">
            {offError && <Alert>{offError}</Alert>}
            <input type="date" className="input" required min={today()} value={offDate} onChange={(e) => setOffDate(e.target.value)} />
            <input className="input" placeholder={t('schedule.reason')} maxLength={200} value={offReason} onChange={(e) => setOffReason(e.target.value)} />
            <Button type="submit" variant="secondary" className="w-full"><Plus className="size-4" />{t('schedule.addTimeOff')}</Button>
          </form>
          <ul className="mt-6 space-y-2">
            {data.timeOff.length === 0 && <li className="text-sm text-slate-400">{t('schedule.noTimeOff')}</li>}
            {data.timeOff.map((o) => (
              <li key={o.id} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <div>
                  <div className="font-medium text-slate-800">{formatDate(o.date)}</div>
                  {o.reason && <div className="text-slate-500">{o.reason}</div>}
                </div>
                <button onClick={() => removeOff(o.id)} className="text-slate-400 hover:text-rose-600" aria-label="Remove"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </Page>
  );
}
