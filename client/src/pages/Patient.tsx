import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarDays, CalendarPlus, ClipboardList, ClipboardPen, Clock, MapPin, Plus, Save, X } from 'lucide-react';
import { api } from '../lib/api';
import { useApi, useSocketEvent } from '../lib/hooks';
import { age, formatDate, formatShortDate, fullName, loc, today } from '../lib/format';
import type { Appointment, HistoryEntry, HistoryType, PatientSummary } from '../lib/types';
import { Page } from '../components/Layout';
import { Avatar } from '../components/icons';
import { HistoryList, historyIcons, historyTone, StatusBadge } from '../components/shared';
import { Alert, Badge, Button, buttonClass, EmptyState, PageHeader, Spinner, useErrorMessage } from '../components/ui';

function AppointmentRow({ appt, onCancel }: { appt: Appointment; onCancel?: () => void }) {
  const { t } = useTranslation();
  const upcoming = appt.status === 'booked';
  return (
    <div className={`card flex flex-col gap-4 p-5 sm:flex-row sm:items-center ${upcoming ? '' : 'opacity-75'}`}>
      <div className={`flex w-20 shrink-0 flex-col items-center rounded-xl py-2 ${upcoming ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
        <span className="text-xs font-medium uppercase">{formatDate(appt.date, { month: 'short' })}</span>
        <span className="text-2xl font-bold leading-none">{formatDate(appt.date, { day: 'numeric' })}</span>
        <span className="text-xs">{formatDate(appt.date, { weekday: 'short' })}</span>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Avatar id={appt.doctor.id} firstName={appt.doctor.firstName} lastName={appt.doctor.lastName} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">Dr. {fullName(appt.doctor)}</span>
            <StatusBadge status={appt.status} />
          </div>
          <div className="text-sm text-brand-700">{loc(appt.doctor.specialty)}</div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
            <span className="flex items-center gap-1"><Clock className="size-3.5" />{appt.start} – {appt.end}</span>
            {appt.doctor.office && <span className="flex items-center gap-1"><MapPin className="size-3.5" />{t('appointments.office', { office: appt.doctor.office })}</span>}
          </div>
          {appt.reason && <p className="mt-1 truncate text-sm text-slate-500">“{appt.reason}”</p>}
        </div>
      </div>
      {onCancel && (
        <Button variant="danger" size="sm" onClick={onCancel}>
          {t('appointments.cancel')}
        </Button>
      )}
    </div>
  );
}

export function MyAppointments() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const { data, loading, error, refresh } = useApi<Appointment[]>('/appointments/mine');
  const [actionError, setActionError] = useState<string | null>(null);

  // e.g. the reception desk cancelled one of our appointments
  useSocketEvent('appointments:changed', () => refresh());

  const cancel = async (id: number) => {
    if (!confirm(t('appointments.cancelConfirm'))) return;
    setActionError(null);
    try {
      await api.patch(`/appointments/${id}/cancel`);
      refresh();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const now = today();
  const upcoming = (data ?? []).filter((a) => a.status === 'booked' && a.date >= now).sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  const past = (data ?? []).filter((a) => !upcoming.includes(a));

  return (
    <Page>
      <PageHeader
        title={t('appointments.title')}
        subtitle={t('appointments.subtitle')}
        actions={<Link to="/specialties" className={buttonClass('primary')}><CalendarPlus className="size-4" />{t('appointments.bookNew')}</Link>}
      />
      {loading && <Spinner />}
      {!!error && <Alert>{errorMessage(error)}</Alert>}
      {actionError && <div className="mb-4"><Alert>{actionError}</Alert></div>}
      {data && data.length === 0 && (
        <EmptyState icon={<CalendarDays className="size-6" />} action={<Link to="/specialties" className={buttonClass('primary', 'sm')}>{t('appointments.bookNew')}</Link>}>
          {t('appointments.none')}
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="space-y-10">
          <section>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">{t('appointments.upcoming')}</h2>
            {upcoming.length === 0 ? <p className="text-slate-500">{t('appointments.noneUpcoming')}</p> : (
              <div className="space-y-3">{upcoming.map((a) => <AppointmentRow key={a.id} appt={a} onCancel={() => cancel(a.id)} />)}</div>
            )}
          </section>
          {past.length > 0 && (
            <section>
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">{t('appointments.past')}</h2>
              <div className="space-y-3">{past.map((a) => <AppointmentRow key={a.id} appt={a} />)}</div>
            </section>
          )}
        </div>
      )}
    </Page>
  );
}

const SECTIONS: HistoryType[] = ['condition', 'allergy', 'medication', 'surgery', 'note'];

interface DraftRow { key: number; title: string; details: string; since: string }
type Draft = Record<HistoryType, DraftRow[]>;

let rowKey = 0;
const emptyRow = (): DraftRow => ({ key: ++rowKey, title: '', details: '', since: '' });
const emptyDraft = (): Draft => Object.fromEntries(SECTIONS.map((s) => [s, [emptyRow()]])) as Draft;

/**
 * Health history questionnaire filled in by the patient. Every non-empty row
 * becomes a self-reported entry (source = 'patient') that the doctor sees in the patient record.
 */
function HealthQuestionnaire({ onSaved, onCancel }: { onSaved: (history: HistoryEntry[]) => void; onCancel?: () => void }) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (section: HistoryType, key: number, patch: Partial<DraftRow>) =>
    setDraft((d) => ({ ...d, [section]: d[section].map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
  const addRow = (section: HistoryType) => setDraft((d) => ({ ...d, [section]: [...d[section], emptyRow()] }));
  const removeRow = (section: HistoryType, key: number) =>
    setDraft((d) => ({ ...d, [section]: d[section].length > 1 ? d[section].filter((r) => r.key !== key) : [emptyRow()] }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const entries = SECTIONS.flatMap((type) =>
      draft[type]
        .filter((r) => r.title.trim())
        .map((r) => ({ type, title: r.title.trim(), details: r.details.trim() || undefined, recordedAt: r.since || undefined })),
    );
    if (entries.length === 0) {
      setError(t('health.nothingToSave'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.post<HistoryEntry[]>('/patients/me/history', { entries }));
      setDraft(emptyDraft());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';

  return (
    <form onSubmit={submit} className="space-y-6">
      {SECTIONS.map((section) => {
        const Icon = historyIcons[section];
        return (
          <fieldset key={section} className="rounded-xl border border-slate-200 p-4">
            <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-slate-900">
              <span className={`grid size-6 place-items-center rounded-full ${historyTone[section]}`}><Icon className="size-3.5" /></span>
              {t(`health.sections.${section}.title`)}
            </legend>
            <div className="space-y-3">
              {draft[section].map((row) => (
                <div key={row.key} className="grid gap-2 sm:grid-cols-[1fr_1fr_150px_auto] sm:items-center">
                  <input className={input} value={row.title} maxLength={200} placeholder={t(`health.sections.${section}.placeholder`)}
                    onChange={(e) => update(section, row.key, { title: e.target.value })} />
                  <input className={input} value={row.details} maxLength={2000} placeholder={t('health.detailsPlaceholder')}
                    onChange={(e) => update(section, row.key, { details: e.target.value })} />
                  <input className={input} type="date" value={row.since} max={today()} title={t('health.since')} aria-label={t('health.since')}
                    onChange={(e) => update(section, row.key, { since: e.target.value })} />
                  <button type="button" onClick={() => removeRow(section, row.key)} title={t('health.removeRow')} aria-label={t('health.removeRow')}
                    className="justify-self-end rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => addRow(section)} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
              <Plus className="size-4" />{t('health.addRow')}
            </button>
          </fieldset>
        );
      })}
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap justify-end gap-3">
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel}>{t('health.cancel')}</Button>}
        <Button type="submit" loading={busy}><Save className="size-4" />{t('health.submit')}</Button>
      </div>
    </form>
  );
}

export function MyHealth() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const [params] = useSearchParams();
  const { data, setData, loading, error } = useApi<{ patient: PatientSummary; history: HistoryEntry[] }>('/patients/me');
  const [formOpen, setFormOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const hasSelfReport = !!data?.history.some((h) => h.source === 'patient');
  const showForm = !!data && (formOpen || !hasSelfReport) && !saved;

  const onSaved = (history: HistoryEntry[]) => {
    setData((d) => (d ? { ...d, history } : d));
    setFormOpen(false);
    setSaved(true);
  };

  const remove = async (entryId: number) => {
    if (!confirm(t('health.deleteConfirm'))) return;
    setActionError(null);
    try {
      const history = await api.delete<HistoryEntry[]>(`/patients/me/history/${entryId}`);
      setData((d) => (d ? { ...d, history } : d));
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  return (
    <Page>
      <PageHeader
        title={t('health.title')}
        subtitle={t('health.subtitle')}
        actions={data && !showForm && (
          <Button variant="secondary" onClick={() => { setFormOpen(true); setSaved(false); }}>
            <Plus className="size-4" />{t('health.addMore')}
          </Button>
        )}
      />
      {params.get('welcome') && !hasSelfReport && <div className="mb-6"><Alert kind="info">{t('health.welcome')}</Alert></div>}
      {saved && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="flex-1"><Alert kind="success">{t('health.saved')}</Alert></div>
          <Link to="/specialties" className={buttonClass('primary')}><CalendarPlus className="size-4" />{t('health.bookNow')}</Link>
        </div>
      )}
      {actionError && <div className="mb-4"><Alert>{actionError}</Alert></div>}
      {showForm && (
        <section className="card mb-8 p-6 sm:p-8">
          <div className="mb-6 flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><ClipboardPen className="size-5" /></span>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{hasSelfReport ? t('health.addMoreTitle') : t('health.intakeTitle')}</h2>
              <p className="mt-1 text-sm text-slate-500">{hasSelfReport ? t('health.addMoreText') : t('health.intakeText')}</p>
            </div>
          </div>
          <HealthQuestionnaire onSaved={onSaved} onCancel={hasSelfReport ? () => setFormOpen(false) : undefined} />
        </section>
      )}
      {loading && <Spinner />}
      {!!error && <Alert>{errorMessage(error)}</Alert>}
      {data && (
        <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
          <aside className="card h-fit p-6">
            <h2 className="text-sm font-semibold text-slate-900">{t('health.personal')}</h2>
            <div className="mt-4 flex items-center gap-3">
              <Avatar id={data.patient.id} firstName={data.patient.firstName} lastName={data.patient.lastName} />
              <div>
                <div className="font-semibold text-slate-900">{fullName(data.patient)}</div>
                {data.patient.birthDate && <div className="text-sm text-slate-500">{formatShortDate(data.patient.birthDate)} · {t('record.age', { count: age(data.patient.birthDate) ?? 0 })}</div>}
              </div>
            </div>
            <dl className="mt-5 space-y-2 text-sm">
              {data.patient.amka && <div className="flex justify-between"><dt className="text-slate-500">{t('auth.amka')}</dt><dd className="font-medium">{data.patient.amka}</dd></div>}
              {data.patient.phone && <div className="flex justify-between"><dt className="text-slate-500">{t('auth.phone')}</dt><dd className="font-medium">{data.patient.phone}</dd></div>}
              {data.patient.email && <div className="flex justify-between gap-4"><dt className="text-slate-500">{t('auth.email')}</dt><dd className="truncate font-medium">{data.patient.email}</dd></div>}
            </dl>
          </aside>
          <section className="card p-6 sm:p-8">
            <div className="mb-6 flex items-center gap-2">
              <ClipboardList className="size-5 text-brand-700" />
              <h2 className="font-semibold text-slate-900">{t('record.history')}</h2>
              <Badge tone="brand">{data.history.length}</Badge>
            </div>
            {data.history.length === 0 ? <p className="text-slate-500">{t('health.empty')}</p> : <HistoryList entries={data.history} onDelete={remove} canDelete={(e) => e.source === 'patient'} />}
          </section>
        </div>
      )}
    </Page>
  );
}
