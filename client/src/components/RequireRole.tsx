import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { homeFor, useAuth } from '../context/AuthContext';
import type { Role } from '../lib/types';
import { Spinner } from './ui';

/** Route guard: only lets users with one of `roles` through */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return <>{children}</>;
}
