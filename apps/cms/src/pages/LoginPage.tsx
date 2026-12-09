import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, LogIn } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CmsFrame } from '../components/layout/CmsFrame';
import { useAuth } from '../hooks/useAuth';

type LoginMode = 'signin' | 'recovery_request';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const {
    status,
    error: authError,
    sessionExpiredNotice,
    signInWithPassword,
    requestPasswordReset,
    clearSessionExpiredNotice,
  } = useAuth();

  const [mode, setMode] = useState<LoginMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const errorBannerRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

  const isConfigError = status === 'error' && authError?.code === 'configuration_error';

  useEffect(() => {
    if (formError && errorBannerRef.current) {
      errorBannerRef.current.focus();
    }
  }, [formError]);

  const validateEmail = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) {
      return 'Enter an email address.';
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      return 'Enter a valid email address.';
    }
    return null;
  };

  const handleSignInSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setRecoveryNotice(null);
    clearSessionExpiredNotice();

    const nextEmailError = validateEmail(email);
    const nextPasswordError = password.length === 0 ? 'Enter your password.' : null;

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);

    if (nextEmailError) {
      emailInputRef.current?.focus();
      return;
    }
    if (nextPasswordError) {
      return;
    }

    setIsSubmitting(true);
    const result = await signInWithPassword(email, password);
    setIsSubmitting(false);

    if (!result.ok) {
      setFormError(result.error?.message ?? 'Unable to sign in.');
    }
  };

  const handleRecoverySubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setRecoveryNotice(null);

    const nextEmailError = validateEmail(email);
    setEmailError(nextEmailError);
    if (nextEmailError) {
      emailInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    const result = await requestPasswordReset(email);
    setIsSubmitting(false);

    if (!result.ok) {
      setFormError(result.error?.message ?? 'Unable to send recovery instructions.');
      return;
    }

    setRecoveryNotice(
      'If an authorized owner account matches that email address, recovery instructions have been sent.',
    );
  };

  const switchMode = (nextMode: LoginMode) => {
    setMode(nextMode);
    setEmailError(null);
    setPasswordError(null);
    setFormError(null);
    setRecoveryNotice(null);
  };

  return (
    <CmsFrame badgeLabel="Sign In Required" homeTo="/login">
      <section
        aria-labelledby="cms-login-heading"
        className="mx-auto max-w-md overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[var(--shadow-plate)]"
      >
        <div className="bg-prussian px-6 py-6 text-ink-on-dark drafting-grid-dark sm:px-8">
          <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
            Owner Access Only
          </p>
          <h1 id="cms-login-heading" className="mt-2 font-display text-2xl font-bold">
            {mode === 'signin' ? 'Sign in to Portfolio Studio' : 'Request password recovery'}
          </h1>
          <p className="mt-2 text-sm text-ink-on-dark-muted">
            {mode === 'signin'
              ? 'Authenticate with your owner credentials. Database policies verify ownership on every session.'
              : 'Enter the owner email address to receive a password recovery link.'}
          </p>
        </div>

        <div className="space-y-5 p-6 sm:p-8">
          {sessionExpiredNotice && (
            <div
              role="status"
              className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              Your previous CMS session ended or expired. Sign in again to continue.
            </div>
          )}

          {isConfigError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError.message}</span>
            </div>
          )}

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

          {recoveryNotice && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{recoveryNotice}</span>
            </div>
          )}

          {mode === 'signin' ? (
            <form onSubmit={handleSignInSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="cms-login-email"
                  className="block text-sm font-medium text-ink-primary"
                >
                  Email address
                </label>
                <input
                  ref={emailInputRef}
                  id="cms-login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                  aria-invalid={emailError ? 'true' : 'false'}
                  aria-describedby={emailError ? 'cms-login-email-error' : undefined}
                  disabled={isSubmitting || isConfigError}
                  className="mt-1.5 block w-full rounded-lg border border-border-strong bg-paper px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-tertiary disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="owner@example.test"
                />
                {emailError && (
                  <p id="cms-login-email-error" className="mt-1.5 text-xs font-medium text-red-700">
                    {emailError}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="cms-login-password"
                    className="block text-sm font-medium text-ink-primary"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('recovery_request')}
                    disabled={isConfigError}
                    className="text-xs font-medium text-accent hover:text-accent-hover disabled:opacity-50 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="cms-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    aria-invalid={passwordError ? 'true' : 'false'}
                    aria-describedby={passwordError ? 'cms-login-password-error' : undefined}
                    disabled={isSubmitting || isConfigError}
                    className="block w-full rounded-lg border border-border-strong bg-paper py-2.5 pr-11 pl-3.5 text-sm text-ink-primary disabled:cursor-not-allowed disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    disabled={isSubmitting || isConfigError}
                    className="absolute inset-y-0 right-1 my-auto flex h-9 w-9 items-center justify-center rounded-md text-ink-secondary hover:bg-stone hover:text-ink-primary disabled:opacity-50 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <Eye aria-hidden="true" className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {passwordError && (
                  <p
                    id="cms-login-password-error"
                    className="mt-1.5 text-xs font-medium text-red-700"
                  >
                    {passwordError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isConfigError}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                <LogIn aria-hidden="true" className="h-4 w-4" />
                {isSubmitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRecoverySubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="cms-recovery-email"
                  className="block text-sm font-medium text-ink-primary"
                >
                  Account email address
                </label>
                <input
                  ref={emailInputRef}
                  id="cms-recovery-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(null);
                  }}
                  aria-invalid={emailError ? 'true' : 'false'}
                  aria-describedby={emailError ? 'cms-recovery-email-error' : undefined}
                  disabled={isSubmitting || isConfigError}
                  className="mt-1.5 block w-full rounded-lg border border-border-strong bg-paper px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-tertiary disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="owner@example.test"
                />
                {emailError && (
                  <p
                    id="cms-recovery-email-error"
                    className="mt-1.5 text-xs font-medium text-red-700"
                  >
                    {emailError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isConfigError}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                <KeyRound aria-hidden="true" className="h-4 w-4" />
                {isSubmitting ? 'Sending recovery link…' : 'Send recovery email'}
              </button>

              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full rounded-lg border border-border-strong bg-paper px-4 py-2 text-sm font-medium text-ink-primary transition-colors hover:bg-stone cursor-pointer"
              >
                Back to sign in
              </button>
            </form>
          )}
        </div>
      </section>
    </CmsFrame>
  );
}
