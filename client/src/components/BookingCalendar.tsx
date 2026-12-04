import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarX2, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useApi, useSocketConnected, useSocketEvent, useWatchDoctor } from '../lib/hooks';
import { addDays, dayNumber, formatDate, monthShort, today, weekdayShort } from '../lib/format';
import type { Availability } from '../lib/types';
import { Alert, LiveIndicator, Spinner, useErrorMessage } from './ui';

export interface SelectedSlot {
  date: string;
  time: string;
}

const DAYS_PER_PAGE = 7;
const MAX_PAGES = 8; // ~2 months ahead

/**
 * Doctor availability calendar: a week strip of days + the free times of the selected day.
 * Listens on the doctor's Socket.IO room and refreshes the moment anyone (online patient
 * or reception desk) books or cancels — taken slots flash and become disabled.
 */
export function BookingCalendar({
  doctorId,
  selected,
  onSelect,
}: {
  doctorId: number;
  selected: SelectedSlot | null;
  onSelect: (slot: SelectedSlot | null) => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const [page, setPage] = useState(0);
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [lostNotice, setLostNotice] = useState(false);
  const [flashed, setFlashed] = useState<Set<string>>(new Set());
  const connected = useSocketConnected();

  const from = addDays(today(), page * DAYS_PER_PAGE);
  const { data, loading, error, refresh } = useApi<Availability>(`/doctors/${doctorId}/availability?from=${from}&days=${DAYS_PER_PAGE}`);

  useWatchDoctor(doctorId);
  useSocketEvent<{ doctorId: number }>('availability:changed', (p) => {
    if (p.doctorId === doctorId) refresh();
  });

  // Remember previous availability so newly-taken slots can flash
  const prev = useRef<Map<string, boolean>>(new Map());
  useEffect(() => {
    if (!data) return;
    const next = new Map<string, boolean>();
    const changed = new Set<string>();
    for (const d of data.days) {
      for (const s of d.slots) {
        const key = `${d.date} ${s.time}`;
        next.set(key, s.available);
        if (prev.current.get(key) === true && !s.available) changed.add(key);
      }
    }
    prev.current = next;
    if (changed.size) setFlashed(changed);

    // pick a sensible default day
    if (!activeDate || !data.days.some((d) => d.date === activeDate)) {
      const firstFree = data.days.find((d) => d.slots.some((s) => s.available));
      setActiveDate(firstFree?.date ?? data.days[0]?.date ?? null);
    }
    // if the slot the user had picked was just booked by someone else, drop it
    if (selected && next.get(`${selected.date} ${selected.time}`) === false) {
      onSelect(null);
      setLostNotice(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const day = useMemo(() => data?.days.find((d) => d.date === activeDate) ?? null, [data, activeDate]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">{t('booking.chooseDay')}</h3>
        <LiveIndicator connected={connected} />
      </div>

      {lostNotice && <Alert kind="warning">{t('booking.slotTakenLive')}</Alert>}
      {!!error && <Alert>{errorMessage(error)}</Alert>}

      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => setPage((p) => Math.max(0, p - 1))}
          disabled={page === 0}
          className="grid w-9 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
          aria-label={t('booking.prevWeek')}
        >
          <ChevronLeft className="size-5" />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1.5 sm:gap-2">
          {(data?.days ?? []).map((d) => {
            const free = d.slots.filter((s) => s.available).length;
            const away = d.timeOffReason !== null; // doctor declared a day off
            const off = d.closed || away;
            const isActive = d.date === activeDate;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => setActiveDate(d.date)}
                title={away ? t('booking.timeOff') : off ? t('booking.off') : free > 0 ? t('booking.free', { count: free }) : t('booking.full')}
                className={`flex min-w-0 flex-col items-center rounded-xl border px-1 py-2.5 transition ${
                  isActive
                    ? away
                      ? 'border-amber-500 bg-amber-500 text-white shadow-md shadow-amber-500/20'
                      : 'border-brand-600 bg-brand-700 text-white shadow-md shadow-brand-700/20'
                    : away
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : free > 0
                        ? 'border-slate-200 bg-white hover:border-brand-400 hover:bg-brand-50'
                        : 'border-slate-100 bg-slate-50 text-slate-400'
                }`}
              >
                <span className={`text-[11px] font-medium uppercase ${isActive ? 'text-brand-100' : ''}`}>{weekdayShort(d.date)}</span>
                <span className="text-lg font-bold leading-tight">{dayNumber(d.date)}</span>
                <span className={`text-[11px] ${isActive ? 'text-brand-100' : ''}`}>{monthShort(d.date)}</span>
                {/* compact: just a coloured dot + number; the full label is in the tooltip */}
                <span
                  className={`mt-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${
                    isActive ? 'bg-white/20 text-white' : away ? 'bg-amber-100 text-amber-800' : free > 0 ? 'bg-emerald-50 text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  {away ? t('booking.away') : off ? '—' : free}
                </span>
              </button>
            );
          })}
          {!data && loading && <div className="col-span-7"><Spinner /></div>}
        </div>
        <button
          type="button"
          onClick={() => setPage((p) => Math.min(MAX_PAGES - 1, p + 1))}
          disabled={page >= MAX_PAGES - 1}
          className="grid w-9 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30"
          aria-label={t('booking.nextWeek')}
        >
          <ChevronRight className="size-5" />
        </button>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-900">
            {t('booking.chooseTime')}
            {day && <span className="ml-2 font-normal text-slate-500">· {formatDate(day.date)}</span>}
          </h3>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-brand-300 bg-white" />{t('booking.legendFree')}</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded bg-slate-200" />{t('booking.legendTaken')}</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-amber-300 bg-amber-100" />{t('booking.legendAway')}</span>
          </div>
        </div>

        {!day ? (
          <p className="text-sm text-slate-500">{t('booking.selectDayFirst')}</p>
        ) : day.timeOffReason !== null ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-sm font-medium text-amber-900">
            <CalendarX2 className="size-5 text-amber-600" />
            {t('booking.timeOff')}
            {day.timeOffReason ? ` (${day.timeOffReason})` : ''}
          </div>
        ) : day.closed || day.slots.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-500">
            <CalendarX2 className="size-5 text-slate-400" />
            {day.closed ? t('booking.closed') : t('booking.noSlots')}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">
            {day.slots.map((s) => {
              const key = `${day.date} ${s.time}`;
              const isSelected = selected?.date === day.date && selected.time === s.time;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={!s.available}
                  onClick={() => {
                    setLostNotice(false);
                    onSelect({ date: day.date, time: s.time });
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-sm font-semibold transition ${
                    isSelected
                      ? 'border-brand-700 bg-brand-700 text-white shadow-md shadow-brand-700/25'
                      : s.available
                        ? 'border-brand-200 bg-white text-brand-800 hover:border-brand-500 hover:bg-brand-50'
                        : `cursor-not-allowed border-transparent bg-slate-100 text-slate-400 line-through ${flashed.has(key) ? 'flash' : ''}`
                  }`}
                >
                  <Clock className="size-3.5 opacity-60" />
                  {s.time}
                </button>
              );
            })}
          </div>
        )}
        {day && day.slots.length > 0 && !day.slots.some((s) => s.available) && <p className="mt-3 text-sm text-slate-500">{t('booking.noSlots')}</p>}
      </div>
    </div>
  );
}
