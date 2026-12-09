import { Link } from 'react-router';
import { CmsFrame } from '../components/layout/CmsFrame';
import { useAuth } from '../hooks/useAuth';

export function NotFoundPage() {
  const { status } = useAuth();

  let destination = '/login';
  let ctaLabel = 'Return to sign in';

  if (status === 'authorized_owner') {
    destination = '/';
    ctaLabel = 'Return to CMS home';
  } else if (status === 'unauthorized_non_owner') {
    destination = '/unauthorized';
    ctaLabel = 'View access status';
  } else if (status === 'password_recovery') {
    destination = '/auth/recovery';
    ctaLabel = 'Return to password recovery';
  }

  return (
    <CmsFrame badgeLabel="Route Not Found" homeTo={destination}>
      <section
        aria-labelledby="cms-not-found-heading"
        className="mx-auto max-w-xl rounded-xl border border-border-strong bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
      >
        <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-accent">
          HTTP 404 — Route Not Found
        </p>
        <h1 id="cms-not-found-heading" className="mt-2 font-display text-2xl font-bold text-ink-primary">
          CMS route not available
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          The requested path does not match an active CMS route.
        </p>
        <div className="mt-6">
          <Link
            to={destination}
            className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white no-underline transition-colors hover:bg-accent-hover"
          >
            {ctaLabel}
          </Link>
        </div>
      </section>
    </CmsFrame>
  );
}
