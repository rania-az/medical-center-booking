import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CalendarCheck, ClipboardList, Radio, UserRoundSearch } from 'lucide-react';
import { useApi } from '../lib/hooks';
import { loc, sortByName } from '../lib/format';
import type { Specialty } from '../lib/types';
import { SpecialtyIcon } from '../components/icons';
import { buttonClass } from '../components/ui';

export function Home() {
  const { t } = useTranslation();
  const { data: specialties } = useApi<Specialty[]>('/specialties');
  const doctorCount = specialties?.reduce((n, s) => n + (s.doctorCount ?? 0), 0) ?? 0;

  const features = [
    { icon: Radio, title: t('home.f1Title'), text: t('home.f1Text') },
    { icon: UserRoundSearch, title: t('home.f2Title'), text: t('home.f2Text') },
    { icon: ClipboardList, title: t('home.f3Title'), text: t('home.f3Text') },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 text-white">
        <div className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full bg-brand-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-48 left-10 size-[420px] rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:py-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-brand-100 ring-1 ring-white/20">
              <CalendarCheck className="size-4" />
              {t('home.badge')}
            </span>
            <h1 className="mt-6 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{t('home.heroTitle')}</h1>
            <p className="mt-6 max-w-xl text-lg text-brand-100/90">{t('home.heroSubtitle')}</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link to="/specialties" className={buttonClass('secondary', 'lg', 'border-transparent !text-brand-800')}>
                {t('home.ctaBook')}
                <ArrowRight className="size-5" />
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { value: doctorCount || '—', label: t('home.statDoctors') },
              { value: specialties?.length ?? '—', label: t('home.statSpecialties') },
              { value: '24/7', label: 'Online' },
              { value: <Radio className="size-8" />, label: t('home.statRealtime') },
            ].map((s, i) => (
              <div key={i} className="rounded-2xl bg-white/10 p-6 ring-1 ring-white/15 backdrop-blur">
                <div className="text-3xl font-bold">{s.value}</div>
                <div className="mt-1 text-sm text-brand-100">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <h2 className="text-center text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{t('home.featuresTitle')}</h2>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="card p-8">
              <div className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <f.icon className="size-6" />
              </div>
              <h3 className="mt-5 text-lg font-semibold text-slate-900">{f.title}</h3>
              <p className="mt-2 text-slate-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Specialties */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{t('home.specialtiesTitle')}</h2>
              <p className="mt-2 text-slate-600">{t('home.specialtiesSubtitle', { count: specialties?.length ?? 0 })}</p>
            </div>
            <Link to="/specialties" className="flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-900">
              {t('home.viewAll')} <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4">
            {sortByName(specialties).map((s) => (
              <Link key={s.id} to={`/specialties/${s.id}`} className="group flex items-center gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-brand-300 hover:bg-brand-50/50">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 transition group-hover:bg-brand-700 group-hover:text-white">
                  <SpecialtyIcon icon={s.icon} className="size-5" />
                </span>
                <span className="text-sm font-medium text-slate-800">{loc(s.name)}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

    </>
  );
}
