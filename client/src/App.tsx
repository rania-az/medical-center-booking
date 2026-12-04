import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AuthProvider, homeFor, useAuth } from './context/AuthContext';
import { Layout, Page } from './components/Layout';
import { RequireRole } from './components/RequireRole';
import { buttonClass } from './components/ui';
import { Home } from './pages/Home';
import { Login, Register } from './pages/Auth';
import { DoctorProfile, Specialties, SpecialtyDoctors } from './pages/Catalog';
import { MyAppointments, MyHealth } from './pages/Patient';
import { DoctorDashboard, PatientRecord, ScheduleSettingsPage } from './pages/Doctor';
import { ReceptionBook, ReceptionDashboard } from './pages/Reception';

function NotFound() {
  const { t } = useTranslation();
  return (
    <Page narrow>
      <div className="py-20 text-center">
        <p className="text-6xl font-bold text-brand-700">404</p>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{t('notFound.title')}</h1>
        <p className="mt-2 text-slate-600">{t('notFound.text')}</p>
        <Link to="/" className={buttonClass('primary', 'md', 'mt-8')}>{t('notFound.home')}</Link>
      </div>
    </Page>
  );
}

/** Logged-in users skip the login/register pages */
function GuestOnly({ children, afterRegister }: { children: React.ReactNode; afterRegister?: boolean }) {
  const { user, ready } = useAuth();
  // a patient who just signed up goes straight to the health questionnaire
  if (ready && user) return <Navigate to={afterRegister && user.role === 'patient' ? '/health?welcome=1' : homeFor(user)} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
            <Route path="register" element={<GuestOnly afterRegister><Register /></GuestOnly>} />
            <Route path="specialties" element={<Specialties />} />
            <Route path="specialties/:id" element={<SpecialtyDoctors />} />
            <Route path="doctors/:id" element={<DoctorProfile />} />

            <Route path="appointments" element={<RequireRole roles={['patient']}><MyAppointments /></RequireRole>} />
            <Route path="health" element={<RequireRole roles={['patient']}><MyHealth /></RequireRole>} />

            <Route path="doctor" element={<RequireRole roles={['doctor']}><DoctorDashboard /></RequireRole>} />
            <Route path="doctor/schedule" element={<RequireRole roles={['doctor']}><ScheduleSettingsPage /></RequireRole>} />
            <Route path="doctor/patients/:id" element={<RequireRole roles={['doctor']}><PatientRecord /></RequireRole>} />

            <Route path="reception" element={<RequireRole roles={['secretary']}><ReceptionDashboard /></RequireRole>} />
            <Route path="reception/book" element={<RequireRole roles={['secretary']}><ReceptionBook /></RequireRole>} />

            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
