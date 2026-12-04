import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, ClipboardList, KeyRound, Stethoscope, UserRound } from 'lucide-react';
import { homeFor, useAuth } from '../context/AuthContext';
import { useApi } from '../lib/hooks';
import { loc } from '../lib/format';
import type { Role, Specialty } from '../lib/types';
import { Alert, Button, Field, useErrorMessage } from '../components/ui';

const DEMO_PASSWORD = 'Demo1234!';
const demoAccount: Record<Role, string> = {
  patient: 'patient@demo.gr',
  doctor: 'g.papadopoulos@medcenter.gr',
  secretary: 'reception@medcenter.gr',
};

const roleIcon: Record<Role, typeof UserRound> = { patient: UserRound, doctor: Stethoscope, secretary: ClipboardList };

/**
 * The chosen role lives in the URL (?as=patient|doctor|secretary) so the browser
 * back button returns to the role choice and links can pre-select a role.
 */
function useChosenRole(allowed: Role[]) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const value = params.get('as') as Role | null;
  const role = value && allowed.includes(value) ? value : null;
  // keep router state (e.g. "return to this doctor after login") while switching steps
  const setRole = (r: Role | null) => setParams(r ? { as: r } : {}, { state: location.state });
  return [role, setRole] as const;
}

/** Step 1: "I am a patient" / "I am a doctor" */
function RoleChooser({ mode, onChoose }: { mode: 'login' | 'register'; onChoose: (r: Role) => void }) {
  const { t } = useTranslation();
  const cards: { role: Role; title: string; text: string }[] = [
    { role: 'patient', title: t('auth.patientCardTitle'), text: t('auth.patientCardText') },
    { role: 'doctor', title: t('auth.doctorCardTitle'), text: t('auth.doctorCardText') },
  ];
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <div className="text-center">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {mode === 'login' ? t('auth.chooseRoleLogin') : t('auth.chooseRoleRegister')}
        </h1>
        <p className="mt-2 text-slate-600">{t('auth.chooseRoleSubtitle')}</p>
      </div>
      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {cards.map((c) => {
          const Icon = roleIcon[c.role];
          return (
            <button
              key={c.role}
              type="button"
              onClick={() => onChoose(c.role)}
              className="card group flex flex-col items-start p-8 text-left transition hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-lg hover:shadow-slate-200/60"
            >
              <span className="grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-700 transition group-hover:bg-brand-700 group-hover:text-white">
                <Icon className="size-7" />
              </span>
              <span className="mt-6 text-lg font-semibold text-slate-900">{c.title}</span>
              <span className="mt-1.5 text-sm text-slate-600">{c.text}</span>
              <span className="mt-6 flex items-center gap-1 text-sm font-semibold text-brand-700">
                {mode === 'login' ? t('nav.login') : t('nav.register')}
                <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
              </span>
            </button>
          );
        })}
      </div>
      {mode === 'login' ? (
        <p className="mt-8 text-center text-sm">
          <button type="button" onClick={() => onChoose('secretary')} className="font-medium text-slate-500 hover:text-brand-700 hover:underline">
            {t('auth.receptionLink')}
          </button>
        </p>
      ) : (
        <p className="mt-8 text-center text-sm text-slate-600">
          {t('auth.haveAccount')}{' '}
          <Link to="/login" className="font-semibold text-brand-700 hover:underline">{t('nav.login')}</Link>
        </p>
      )}
    </div>
  );
}

/** Step 2 frame: shows the chosen role with a "Change" link back to step 1 */
function AuthShell({ role, title, subtitle, onChange, children, aside }: {
  role: Role;
  title: string;
  subtitle: string;
  onChange: () => void;
  children: ReactNode;
  aside?: ReactNode;
}) {
  const { t } = useTranslation();
  const Icon = roleIcon[role];
  return (
    <div className={`mx-auto grid gap-8 px-4 py-14 sm:px-6 ${aside ? 'max-w-5xl lg:grid-cols-[1fr_300px]' : 'max-w-3xl'}`}>
      <div className="card p-8 sm:p-10">
        <button type="button" onClick={onChange} className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
          <ArrowLeft className="size-4" /> {t('auth.change')}
        </button>
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-brand-700 text-white"><Icon className="size-5" /></span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
            <p className="text-slate-600">{subtitle}</p>
          </div>
        </div>
        <div className="mt-8">{children}</div>
      </div>
      {aside}
    </div>
  );
}

export function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const errorMessage = useErrorMessage();
  const [role, setRole] = useChosenRole(['patient', 'doctor', 'secretary']);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!role) return <RoleChooser mode="login" onChoose={setRole} />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(email, password, role);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && user.role === 'patient' ? from : homeFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const changeRole = () => {
    setError(null);
    setRole(null);
  };

  const aside = (
    <aside className="card h-fit p-6">
      <div className="flex items-center gap-2 font-semibold text-slate-900">
        <KeyRound className="size-4 text-brand-700" />
        {t('auth.demoOne')}
      </div>
      <p className="mt-1 text-sm text-slate-500">{t('auth.demoText', { password: DEMO_PASSWORD })}</p>
      <button
        type="button"
        onClick={() => {
          setEmail(demoAccount[role]);
          setPassword(DEMO_PASSWORD);
        }}
        className="mt-4 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50"
      >
        <div className="text-xs font-semibold uppercase tracking-wide text-brand-700">{t(`roles.${role}`)}</div>
        <div className="truncate text-sm text-slate-700">{demoAccount[role]}</div>
      </button>
    </aside>
  );

  return (
    <AuthShell role={role} title={t(`auth.loginAs.${role}`)} subtitle={t('auth.loginSubtitle')} onChange={changeRole} aside={aside}>
      <form onSubmit={submit} className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <Field label={t('auth.email')}>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={t('auth.password')}>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {t('auth.submitLogin')}
        </Button>
        {role !== 'secretary' && (
          <p className="text-center text-sm text-slate-600">
            {t('auth.noAccount')}{' '}
            <Link to={`/register?as=${role}`} className="font-semibold text-brand-700 hover:underline">
              {t('nav.register')}
            </Link>
          </p>
        )}
      </form>
    </AuthShell>
  );
}

export function Register() {
  const { t } = useTranslation();
  const { register } = useAuth();
  const navigate = useNavigate();
  const errorMessage = useErrorMessage();
  const [role, setRole] = useChosenRole(['patient', 'doctor']);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: specialties } = useApi<Specialty[]>(role === 'doctor' ? '/specialties' : null);

  if (!role) return <RoleChooser mode="register" onChoose={setRole} />;
  const kind = role as 'patient' | 'doctor';

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const str = (k: string) => {
      const v = String(form.get(k) ?? '').trim();
      return v === '' ? undefined : v;
    };
    const data: Record<string, unknown> = {
      email: str('email'),
      password: str('password'),
      firstName: str('firstName'),
      lastName: str('lastName'),
      phone: str('phone'),
    };
    if (kind === 'patient') {
      data.birthDate = str('birthDate');
      data.amka = str('amka');
    } else {
      data.specialtyId = Number(form.get('specialtyId'));
      const title = str('title');
      data.titleEl = title;
      data.titleEn = title;
      data.yearsExperience = str('yearsExperience') ? Number(str('yearsExperience')) : undefined;
      data.office = str('office');
    }
    setBusy(true);
    setError(null);
    try {
      const user = await register(kind, data);
      // new patients go straight to the health questionnaire
      navigate(user.role === 'patient' ? '/health?welcome=1' : homeFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell role={kind} title={t(`auth.registerAs.${kind}`)} subtitle={t('auth.registerSubtitle')} onChange={() => setRole(null)}>
      <form onSubmit={submit} className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('auth.firstName')}>
            <input name="firstName" className="input" required autoComplete="given-name" />
          </Field>
          <Field label={t('auth.lastName')}>
            <input name="lastName" className="input" required autoComplete="family-name" />
          </Field>
          <Field label={t('auth.email')}>
            <input name="email" type="email" className="input" required autoComplete="email" />
          </Field>
          <Field label={t('auth.phone')}>
            <input name="phone" type="tel" className="input" autoComplete="tel" />
          </Field>
          <Field label={t('auth.password')} hint={t('auth.passwordHint')}>
            <input name="password" type="password" className="input" required minLength={8} autoComplete="new-password" />
          </Field>

          {kind === 'patient' ? (
            <>
              <Field label={t('auth.birthDate')} hint={t('common.optional')}>
                <input name="birthDate" type="date" className="input" />
              </Field>
              <Field label={t('auth.amka')} hint={t('auth.amkaHint')}>
                <input name="amka" className="input" inputMode="numeric" pattern="\d{11}" maxLength={11} />
              </Field>
            </>
          ) : (
            <>
              <Field label={t('auth.specialty')}>
                <select name="specialtyId" className="input" required defaultValue="">
                  <option value="" disabled>{t('auth.selectSpecialty')}</option>
                  {specialties?.map((s) => (
                    <option key={s.id} value={s.id}>{loc(s.name)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('auth.proTitle')} hint={t('common.optional')}>
                <input name="title" className="input" placeholder={t('auth.proTitlePlaceholder')} />
              </Field>
              <Field label={t('auth.yearsExperience')}>
                <input name="yearsExperience" type="number" min={0} max={70} className="input" />
              </Field>
              <Field label={t('auth.office')} hint={t('common.optional')}>
                <input name="office" className="input" />
              </Field>
            </>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {t('auth.submitRegister')}
        </Button>
        <p className="text-center text-sm text-slate-600">
          {t('auth.haveAccount')}{' '}
          <Link to={`/login?as=${kind}`} className="font-semibold text-brand-700 hover:underline">
            {t('nav.login')}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
