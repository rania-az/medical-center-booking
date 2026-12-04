import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Globe, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './icons';
import { buttonClass } from './ui';

function Logo() {
  const { t } = useTranslation();
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-9" aria-hidden>
        <rect width="32" height="32" rx="9" className="fill-brand-700" />
        <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#fff" />
      </svg>
      <div className="leading-tight">
        <div className="font-bold tracking-tight text-slate-900">{t('common.appName')}</div>
        <div className="text-[11px] font-medium uppercase tracking-widest text-brand-700">{t('common.tagline')}</div>
      </div>
    </Link>
  );
}

export function Layout() {
  const { t, i18n } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const { pathname } = useLocation();
  const links: { to: string; label: string }[] = [];
  // On the home page the specialties are already listed, so the link would be redundant there
  if ((!user || user.role === 'patient') && pathname !== '/') links.push({ to: '/specialties', label: t('nav.specialties') });
  if (user?.role === 'patient') links.push({ to: '/appointments', label: t('nav.myAppointments') }, { to: '/health', label: t('nav.myHealth') });
  if (user?.role === 'doctor') links.push({ to: '/doctor', label: t('nav.dashboard') }, { to: '/doctor/schedule', label: t('nav.schedule') });
  if (user?.role === 'secretary') links.push({ to: '/reception', label: t('nav.reception') }, { to: '/reception/book', label: t('nav.newBooking') }, { to: '/specialties', label: t('nav.specialties') });

  const toggleLang = () => i18n.changeLanguage(i18n.language === 'el' ? 'en' : 'el');
  const doLogout = () => {
    logout();
    setOpen(false);
    navigate('/');
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end className={navClass}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            <button onClick={toggleLang} className={buttonClass('ghost', 'sm')} aria-label="Change language">
              <Globe className="size-4" />
              {t('nav.language')}
            </button>
            {user ? (
              <div className="flex items-center gap-3 border-l border-slate-200 pl-3">
                <Avatar id={user.id} firstName={user.firstName} lastName={user.lastName} size="sm" />
                <div className="text-sm leading-tight">
                  <div className="font-semibold text-slate-900">
                    {user.role === 'doctor' ? 'Dr. ' : ''}
                    {user.firstName} {user.lastName}
                  </div>
                  <div className="text-xs text-slate-500">{t(`roles.${user.role}`)}</div>
                </div>
                <button onClick={doLogout} className={buttonClass('ghost', 'sm')} title={t('nav.logout')}>
                  <LogOut className="size-4" />
                </button>
              </div>
            ) : (
              <>
                <Link to="/login" className={buttonClass('ghost', 'sm')}>
                  {t('nav.login')}
                </Link>
                <Link to="/register" className={buttonClass('primary', 'sm')}>
                  {t('nav.register')}
                </Link>
              </>
            )}
          </div>
          <button className="md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
            {open ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
        {open && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden" onClick={() => setOpen(false)}>
            <nav className="flex flex-col gap-1">
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} end className={navClass}>
                  {l.label}
                </NavLink>
              ))}
              <button onClick={toggleLang} className="rounded-lg px-3 py-2 text-left text-sm text-slate-600">
                {t('nav.language')}
              </button>
              {user ? (
                <button onClick={doLogout} className="rounded-lg px-3 py-2 text-left text-sm text-rose-700">
                  {t('nav.logout')}
                </button>
              ) : (
                <>
                  <NavLink to="/login" className={navClass}>{t('nav.login')}</NavLink>
                  <NavLink to="/register" className={navClass}>{t('nav.register')}</NavLink>
                </>
              )}
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:px-6">
          <span>© {new Date().getFullYear()} {t('common.appName')} · {t('common.tagline')}</span>
          <span>React · Node.js · TypeScript · MySQL · Socket.IO</span>
        </div>
      </footer>
    </div>
  );
}

/** Standard page container */
export function Page({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) {
  return <div className={`mx-auto px-4 py-10 sm:px-6 ${narrow ? 'max-w-3xl' : 'max-w-7xl'}`}>{children}</div>;
}
