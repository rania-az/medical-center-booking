import i18n from '../i18n';
import type { Localized } from './types';

const locale = () => (i18n.language === 'el' ? 'el-GR' : 'en-GB');

/** Pick the right language from a { el, en } object coming from the API */
export function loc(value: Localized | { el: string | null; en: string | null } | null | undefined): string {
  if (!value) return '';
  const lang = i18n.language === 'el' ? 'el' : 'en';
  return value[lang] || value.el || value.en || '';
}

const asDate = (date: string) => new Date(`${date}T12:00:00`);

export function formatDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) {
  return asDate(date).toLocaleDateString(locale(), opts);
}

export const formatShortDate = (date: string) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
export const weekdayShort = (date: string) => formatDate(date, { weekday: 'short' });
export const dayNumber = (date: string) => formatDate(date, { day: 'numeric' });
export const monthShort = (date: string) => formatDate(date, { month: 'short' });

/** Local YYYY-MM-DD without time-zone conversion */
export function toISODate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(date: string, days: number) {
  const d = asDate(date);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export const today = () => toISODate(new Date());

export function age(birthDate: string | null) {
  if (!birthDate) return null;
  const b = asDate(birthDate);
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
  return a;
}

/** Sort items alphabetically by their name in the current language */
export function sortByName<T extends { name: Localized }>(items: T[] | null | undefined): T[] {
  return [...(items ?? [])].sort((a, b) => loc(a.name).localeCompare(loc(b.name), locale()));
}

export const fullName = (p: { firstName: string | null; lastName: string | null }) => `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim();
