import { AlertTriangle, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { CmsFrame } from '../layout/CmsFrame';

export interface PublicOnlyRouteProps {
  children?: React.ReactNode;
}

export function PublicOnlyRoute({ children }: PublicOnlyRouteProps) {
  const { status, session, error, retryOwnerVerification, signOut } = useAuth();

  if (status === 'initializing' || status === 'checking_owner') {
    return (
      <CmsFrame badgeLabel="Checking Session" homeTo="/login">
        <section
          role="status"
          aria-live="polite"
          className="mx-auto max-w-lg rounded-xl border border-border-strong bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
        >
          <div className="flex items-center gap-3 text-prussian">
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <h1 className="font-display text-lg font-semibold">Checking authentication state</h1>
          </div>
          <p className="mt-2 text-sm text-ink-secondary">
            Validating any existing browser session before displaying the sign-in form…
          </p>
        </section>
      </CmsFrame>
    );
  }

  if (status === 'authorized_owner') {
    return <Navigate to="/" replace />;
  }

  if (status === 'unauthorized_non_owner') {
    return <Navigate to="/unauthorized" replace />;
  }

  if (status === 'password_recovery') {
    return <Navigate to="/auth/recovery" replace />;
  }

  if (status === 'error' && session) {
    return (
      <CmsFrame badgeLabel="Session Check Error" homeTo="/login">
        <section
          role="alert"
          className="mx-auto max-w-lg rounded-xl border border-red-300 bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
        >
          <div className="flex items-center gap-2.5 text-red-700">
            <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" />
            <h1 className="font-display text-lg font-semibold">
              Unable to verify signed-in session
            </h1>
          </div>
          <p className="mt-3 text-sm text-ink-secondary">
            {error?.message ?? 'Owner verification failed.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={retryOwnerVerification}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover cursor-pointer"
            >
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Retry verification
            </button>
            <button
              type="button"
              onClick={() => {
                void signOut();
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-paper px-4 py-2.5 text-sm font-medium text-ink-primary transition-colors hover:bg-stone cursor-pointer"
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </section>
      </CmsFrame>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
