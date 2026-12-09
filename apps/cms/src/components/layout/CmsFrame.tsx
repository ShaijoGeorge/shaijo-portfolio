import { Lock } from 'lucide-react';
import { Link } from 'react-router';

export interface CmsFrameProps {
  children: React.ReactNode;
  badgeLabel?: string;
  homeTo?: string;
  headerActions?: React.ReactNode;
}

export function CmsSkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-prussian focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink-on-dark focus:shadow-lg"
    >
      Skip to main content
    </a>
  );
}

export interface CmsBrandMarkProps {
  homeTo?: string;
}

export function CmsBrandMark({ homeTo = '/' }: CmsBrandMarkProps) {
  return (
    <Link
      to={homeTo}
      className="inline-flex items-center gap-3 text-ink-primary no-underline hover:text-accent"
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-prussian text-ink-on-dark"
      >
        <Lock className="h-4 w-4" />
      </span>
      <span className="flex flex-col">
        <span className="font-display text-base font-semibold leading-tight">
          Portfolio Studio
        </span>
        <span className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
          Private CMS
        </span>
      </span>
    </Link>
  );
}

export function CmsFrame({
  children,
  badgeLabel = 'Owner Auth',
  homeTo = '/',
  headerActions,
}: CmsFrameProps) {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink-primary drafting-grid-light">
      <CmsSkipLink />

      <header className="border-b border-border-light bg-surface/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <CmsBrandMark homeTo={homeTo} />

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-stone px-3 py-1 font-mono-tech text-xs font-medium text-ink-secondary">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-viridian" />
              {badgeLabel}
            </span>
            {headerActions}
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>

      <footer className="border-t border-border-light bg-surface">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-5 text-xs text-ink-tertiary sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Portfolio Studio — Private CMS</span>
          <span className="font-mono-tech">Authorized owner access enforced by RLS</span>
        </div>
      </footer>
    </div>
  );
}
