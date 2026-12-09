import { Navigate, Route, Routes } from 'react-router';
import { PublicOnlyRoute } from './components/auth/PublicOnlyRoute';
import { RequireOwnerRoute } from './components/auth/RequireOwnerRoute';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './hooks/useAuth';
import type { CmsSupabaseClient } from './lib/supabaseClient';
import { AuthRecoveryPage } from './pages/AuthRecoveryPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProtectedHomePage } from './pages/ProtectedHomePage';
import { UnauthorizedPage } from './pages/UnauthorizedPage';

export interface AppProps {
  clientOverride?: CmsSupabaseClient;
}

function UnauthorizedRouteGuard() {
  const { status } = useAuth();

  if (status === 'authorized_owner') {
    return <Navigate to="/" replace />;
  }
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }
  if (status === 'password_recovery') {
    return <Navigate to="/auth/recovery" replace />;
  }
  if (status === 'unauthorized_non_owner') {
    return <UnauthorizedPage />;
  }

  return <RequireOwnerRoute />;
}

export function CmsRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route path="/auth/recovery" element={<AuthRecoveryPage />} />

      <Route path="/unauthorized" element={<UnauthorizedRouteGuard />} />

      <Route element={<RequireOwnerRoute />}>
        <Route path="/" element={<ProtectedHomePage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export function App({ clientOverride }: AppProps) {
  return (
    <AuthProvider clientOverride={clientOverride}>
      <CmsRoutes />
    </AuthProvider>
  );
}
