import { AlertTriangle, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { UnauthorizedPage } from '../../pages/UnauthorizedPage';
import { CmsFrame } from '../layout/CmsFrame';

export interface RequireOwnerRouteProps {
  children?: React.ReactNode;
}

export function RequireOwnerRoute({ children }: RequireOwnerRouteProps) {
  const { status, session, error, retryOwnerVerification, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (status === 'initializing' || status === 'checking_owner') {
    const statusText =
      status === 'initializing'
        ? 'Restoring CMS authentication session…'
        : 'Verifying owner authorization with backend…';

    return (
      <CmsFrame badgeLabel="Verifying Access">
        <section
          role="status"
          aria-live="polite"
          className="mx-auto max-w-lg rounded-xl border border-border-strong bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
        >
          <div className="flex items-center gap-3 text-prussian">
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <h1 className="font-display text-lg font-semibold">Checking CMS access</h1>
          </div>
          <p className="mt-2 text-sm text-ink-secondary">{statusText}</p>
        </section>
      </CmsFrame>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (status === 'password_recovery') {
    return <Navigate to="/auth/recovery" replace />;
  }

  if (status === 'unauthorized_non_owner') {
    return <UnauthorizedPage />;
  }

  if (status === 'error') {
    return (
      <CmsFrame badgeLabel="Authorization Error">
        <section
          role="alert"
          aria-labelledby="auth-check-error-heading"
          className="mx-auto max-w-lg rounded-xl border border-red-300 bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
        >
          <div className="flex items-center gap-2.5 text-red-700">
            <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" />
            <h1 id="auth-check-error-heading" className="font-display text-lg font-semibold">
              Unable to verify CMS access
            </h1>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            {error?.message ?? 'Authorization verification failed. No protected data has been loaded.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {error?.code !== 'configuration_error' && (
              <button
                type="button"
                onClick={retryOwnerVerification}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover cursor-pointer"
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
                Retry verification
              </button>
            )}
            {session && (
              <button
                type="button"
                onClick={() => {
                  void signOut().then(() => {
                    navigate('/login', { replace: true });
                  });
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-paper px-4 py-2.5 text-sm font-medium text-ink-primary transition-colors hover:bg-stone cursor-pointer"
              >
                <LogOut aria-hidden="true" className="h-4 w-4" />
                Sign out
              </button>
            )}
          </div>
        </section>
      </CmsFrame>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
