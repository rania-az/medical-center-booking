import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Activity, Briefcase, ChevronRight, Clock, Languages, MapPin, NotebookPen, Pill, ShieldAlert, Syringe, UserPen } from 'lucide-react';
import type { AppointmentStatus, Doctor, HistoryEntry, HistoryType } from '../lib/types';
import { formatShortDate, fullName, loc } from '../lib/format';
import { Avatar } from './icons';
import { Badge, buttonClass } from './ui';

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const { t } = useTranslation();
  const tone = status === 'booked' ? 'brand' : status === 'completed' ? 'green' : 'red';
  return <Badge tone={tone}>{t(`appointments.status.${status}`)}</Badge>;
}

export function DoctorCard({ doctor }: { doctor: Doctor }) {
  const { t } = useTranslation();
  return (
    <div className="card group flex flex-col p-6 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-200/60">
      <div className="flex items-start gap-4">
        <Avatar id={doctor.id} firstName={doctor.firstName} lastName={doctor.lastName} />
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">Dr. {fullName(doctor)}</h3>
          <p className="text-sm text-brand-700">{loc(doctor.title) || loc(doctor.specialty)}</p>
        </div>
      </div>
      <p className="mt-4 line-clamp-2 text-sm text-slate-600">{loc(doctor.bio)}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-sm text-slate-600">
        <div className="flex items-center gap-1.5"><Briefcase className="size-4 text-slate-400" />{t('doctors.yearsExp', { count: doctor.yearsExperience })}</div>
        <div className="flex items-center gap-1.5"><Clock className="size-4 text-slate-400" />{t('common.minutes', { count: doctor.slotMinutes })}</div>
        {doctor.office && <div className="flex items-center gap-1.5"><MapPin className="size-4 text-slate-400" />{t('doctors.office')} {doctor.office}</div>}
        {doctor.languages.length > 0 && <div className="flex items-center gap-1.5 truncate"><Languages className="size-4 shrink-0 text-slate-400" /><span className="truncate">{doctor.languages.join(', ')}</span></div>}
      </dl>
      <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
        {doctor.consultationFee !== null ? (
          <span className="text-sm text-slate-500">
            {t('doctors.fee')}: <span className="font-semibold text-slate-900">{t('common.euro', { value: doctor.consultationFee })}</span>
          </span>
        ) : <span />}
        <Link to={`/doctors/${doctor.id}`} className={buttonClass('primary', 'sm')}>
          {t('doctors.book')}
          <ChevronRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}

const historyIcons: Record<HistoryType, typeof Activity> = {
  condition: Activity,
  allergy: ShieldAlert,
  medication: Pill,
  surgery: Syringe,
  note: NotebookPen,
};
const historyTone: Record<HistoryType, string> = {
  condition: 'bg-sky-50 text-sky-700',
  allergy: 'bg-rose-50 text-rose-700',
  medication: 'bg-violet-50 text-violet-700',
  surgery: 'bg-amber-50 text-amber-700',
  note: 'bg-slate-100 text-slate-600',
};

export { historyIcons, historyTone };

export function HistoryList({ entries, onDelete, canDelete }: { entries: HistoryEntry[]; onDelete?: (id: number) => void; canDelete?: (e: HistoryEntry) => boolean }) {
  const { t } = useTranslation();
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-6">
      {entries.map((e) => {
        const Icon = historyIcons[e.type];
        return (
          <li key={e.id} className="relative">
            <span className={`absolute -left-[37px] grid size-7 place-items-center rounded-full ring-4 ring-white ${historyTone[e.type]}`}>
              <Icon className="size-3.5" />
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-900">{e.title}</span>
              <Badge>{t(`health.types.${e.type}`)}</Badge>
              {e.source === 'patient' && (
                <span title={t('health.selfReportedHint')} className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 ring-1 ring-teal-200">
                  <UserPen className="size-3" />
                  {t('health.selfReported')}
                </span>
              )}
            </div>
            {e.details && <p className="mt-1 text-sm text-slate-600">{e.details}</p>}
            <p className="mt-1 text-xs text-slate-400">
              {formatShortDate(e.recordedAt)}
              {e.doctor && ` · ${t('health.recordedBy', { name: fullName(e.doctor) })}`}
              {onDelete && canDelete?.(e) && (
                <button onClick={() => onDelete(e.id)} className="ml-2 text-rose-600 hover:underline">
                  {t('record.delete')}
                </button>
              )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
