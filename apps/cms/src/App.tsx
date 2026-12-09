import { Database, Lock, ShieldCheck } from 'lucide-react';
import { Link, Route, Routes } from 'react-router';

function FoundationLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink-primary drafting-grid-light">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-prussian focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink-on-dark focus:shadow-lg"
      >
        Skip to main content
      </a>

      <header className="border-b border-border-light bg-surface/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link
            to="/"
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
                Private CMS Foundation
              </span>
            </span>
          </Link>

          <span className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-stone px-3 py-1 font-mono-tech text-xs font-medium text-ink-secondary">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-viridian" />
            M6.1 Shell
          </span>
        </div>
      </header>

      <main id="main-content" className="flex-1 px-4 py-10 sm:px-6 sm:py-16">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>

      <footer className="border-t border-border-light bg-surface">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-5 text-xs text-ink-tertiary sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Portfolio Studio — Private CMS Workspace</span>
          <span className="font-mono-tech">Runtime isolated from public portfolio</span>
        </div>
      </footer>
    </div>
  );
}

function FoundationWelcomePage() {
  return (
    <div className="space-y-8">
      <section
        aria-labelledby="cms-foundation-heading"
        className="overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[var(--shadow-plate)]"
      >
        <div className="bg-prussian px-6 py-8 text-ink-on-dark drafting-grid-dark sm:px-8">
          <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
            M6.1 Application Scaffold
          </p>
          <h1
            id="cms-foundation-heading"
            className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl"
          >
            Portfolio Studio — Private CMS
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-on-dark-muted sm:text-base">
            Independent React, TypeScript, Vite, and Tailwind CSS v4 foundation for the private
            portfolio management interface.
          </p>
        </div>

        <div className="grid gap-6 p-6 sm:grid-cols-2 sm:p-8">
          <div className="rounded-lg border border-border-light bg-paper p-5">
            <div className="flex items-center gap-2.5 text-prussian">
              <ShieldCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
              <h2 className="font-display text-base font-semibold">
                Authentication Pending M6.2–M6.3
              </h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Supabase client wiring, owner-only sign-in, session protection, and protected dashboard
              views will be added in subsequent M6 increments backed by M5 Row Level Security.
            </p>
          </div>

          <div className="rounded-lg border border-border-light bg-paper p-5">
            <div className="flex items-center gap-2.5 text-prussian">
              <Database aria-hidden="true" className="h-5 w-5 shrink-0 text-viridian" />
              <h2 className="font-display text-base font-semibold">
                Content Workflows Deferred to M7–M9
              </h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Draft editing, preview rendering, trusted publishing validation, and media promotion
              remain deferred to later milestones without exposing privileged credentials in browser
              code.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function NotFoundPage() {
  return (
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
        The requested path is not part of the M6.1 CMS foundation. Protected CMS modules will be
        registered as subsequent M6–M9 milestones are completed.
      </p>
      <div className="mt-6">
        <Link
          to="/"
          className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white no-underline transition-colors hover:bg-accent-hover"
        >
          Return to CMS foundation
        </Link>
      </div>
    </section>
  );
}

export function App() {
  return (
    <FoundationLayout>
      <Routes>
        <Route path="/" element={<FoundationWelcomePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </FoundationLayout>
  );
}
