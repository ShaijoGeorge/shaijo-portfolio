import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { CmsFrame } from '../components/layout/CmsFrame';
import { useAuth } from '../hooks/useAuth';
import { MIN_SUPABASE_PASSWORD_LENGTH } from '../lib/ownerAuth';
import { UnauthorizedPage } from './UnauthorizedPage';

export function AuthRecoveryPage() {
  const { status, updatePassword } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [recoverySubmitted, setRecoverySubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const errorBannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (formError && errorBannerRef.current) {
      errorBannerRef.current.focus();
    }
  }, [formError]);

  if (status === 'initializing' || status === 'checking_owner') {
    return (
      <CmsFrame badgeLabel="Password Recovery" homeTo="/login">
        <section
          role="status"
          aria-live="polite"
          className="mx-auto max-w-md rounded-xl border border-border-strong bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
        >
          <div className="flex items-center gap-3 text-prussian">
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <h1 className="font-display text-lg font-semibold">
              {status === 'checking_owner'
                ? 'Verifying owner authorization…'
                : 'Validating recovery session…'}
            </h1>
          </div>
          <p className="mt-2 text-sm text-ink-secondary">
            Checking your recovery session before continuing.
          </p>
        </section>
      </CmsFrame>
    );
  }

  if (status === 'unauthorized_non_owner') {
    return <UnauthorizedPage />;
  }

  if (status === 'authorized_owner' && !recoverySubmitted) {
    return <Navigate to="/" replace />;
  }

  if (status === 'authorized_owner' && recoverySubmitted) {
    return (
      <CmsFrame badgeLabel="Password Updated" homeTo="/">
        <section
          role="status"
          aria-labelledby="recovery-complete-heading"
          className="mx-auto max-w-md rounded-xl border border-border-strong bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
        >
          <div className="flex items-center gap-2.5 text-viridian">
            <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0" />
            <h1 id="recovery-complete-heading" className="font-display text-xl font-bold">
              Password updated
            </h1>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            Your password has been updated and your owner authorization has been verified.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-accent-hover"
            >
              Continue to CMS
            </Link>
          </div>
        </section>
      </CmsFrame>
    );
  }

  if (status !== 'password_recovery') {
    return (
      <CmsFrame badgeLabel="Recovery Unavailable" homeTo="/login">
        <section
          aria-labelledby="recovery-missing-heading"
          className="mx-auto max-w-md rounded-xl border border-border-strong bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
        >
          <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-amber-800">
            Session Missing or Expired
          </p>
          <h1 id="recovery-missing-heading" className="mt-2 font-display text-xl font-bold">
            Recovery link invalid or expired
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            Open the password recovery link directly from your recovery email, or return to the
            sign-in screen to request a fresh recovery link.
          </p>
          <div className="mt-6">
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-accent-hover"
            >
              Return to sign in
            </Link>
          </div>
        </section>
      </CmsFrame>
    );
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const nextPasswordError =
      newPassword.length < MIN_SUPABASE_PASSWORD_LENGTH
        ? `Password must be at least ${MIN_SUPABASE_PASSWORD_LENGTH} characters long.`
        : null;
    const nextConfirmError =
      confirmPassword !== newPassword ? 'Passwords do not match.' : null;

    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);

    if (nextPasswordError || nextConfirmError) {
      return;
    }

    setIsSubmitting(true);
    const result = await updatePassword(newPassword);
    setIsSubmitting(false);

    if (!result.ok) {
      setFormError(result.error?.message ?? 'Password update failed.');
      return;
    }

    setRecoverySubmitted(true);
  };

  return (
    <CmsFrame badgeLabel="Set New Password" homeTo="/auth/recovery">
      <section
        aria-labelledby="recovery-form-heading"
        className="mx-auto max-w-md overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[var(--shadow-plate)]"
      >
        <div className="bg-prussian px-6 py-6 text-ink-on-dark drafting-grid-dark sm:px-8">
          <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
            Password Recovery
          </p>
          <h1 id="recovery-form-heading" className="mt-2 font-display text-2xl font-bold">
            Choose a new password
          </h1>
          <p className="mt-2 text-sm text-ink-on-dark-muted">
            After updating your password, your session still passes standard backend owner
            verification before any CMS view loads.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-6 sm:p-8">
          {formError && (
            <div
              ref={errorBannerRef}
              role="alert"
              tabIndex={-1}
              className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 focus:outline-none"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="cms-recovery-new-password"
              className="block text-sm font-medium text-ink-primary"
            >
              New password
            </label>
            <div className="relative mt-1.5">
              <input
                id="cms-recovery-new-password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                aria-invalid={passwordError ? 'true' : 'false'}
                aria-describedby={passwordError ? 'cms-recovery-new-password-error' : undefined}
                disabled={isSubmitting}
                className="block w-full rounded-lg border border-border-strong bg-paper py-2.5 pr-11 pl-3.5 text-sm text-ink-primary disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                aria-pressed={showNewPassword}
                className="absolute inset-y-0 right-1 my-auto flex h-9 w-9 items-center justify-center rounded-md text-ink-secondary hover:bg-stone hover:text-ink-primary cursor-pointer"
              >
                {showNewPassword ? (
                  <EyeOff aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Eye aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
            </div>
            {passwordError && (
              <p
                id="cms-recovery-new-password-error"
                className="mt-1.5 text-xs font-medium text-red-700"
              >
                {passwordError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="cms-recovery-confirm-password"
              className="block text-sm font-medium text-ink-primary"
            >
              Confirm new password
            </label>
            <div className="relative mt-1.5">
              <input
                id="cms-recovery-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (confirmError) setConfirmError(null);
                }}
                aria-invalid={confirmError ? 'true' : 'false'}
                aria-describedby={
                  confirmError ? 'cms-recovery-confirm-password-error' : undefined
                }
                disabled={isSubmitting}
                className="block w-full rounded-lg border border-border-strong bg-paper py-2.5 pr-11 pl-3.5 text-sm text-ink-primary disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword
                    ? 'Hide password confirmation'
                    : 'Show password confirmation'
                }
                aria-pressed={showConfirmPassword}
                className="absolute inset-y-0 right-1 my-auto flex h-9 w-9 items-center justify-center rounded-md text-ink-secondary hover:bg-stone hover:text-ink-primary cursor-pointer"
              >
                {showConfirmPassword ? (
                  <EyeOff aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Eye aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
            </div>
            {confirmError && (
              <p
                id="cms-recovery-confirm-password-error"
                className="mt-1.5 text-xs font-medium text-red-700"
              >
                {confirmError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            <KeyRound aria-hidden="true" className="h-4 w-4" />
            {isSubmitting ? 'Updating password…' : 'Update password'}
          </button>
        </form>
      </section>
    </CmsFrame>
  );
}
