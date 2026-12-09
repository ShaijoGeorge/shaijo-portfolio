import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { applyDocumentMetadata } from '../lib/seoMetadata';

export function NotFoundPage() {
  useEffect(() => {
    applyDocumentMetadata({
      title: 'Page Not Found | Shaijo George',
      description: 'The requested route does not exist in this portfolio application.',
      type: 'website',
    });
  }, []);

  return (
    <main className="drafting-grid-light flex min-h-screen items-center justify-center bg-[var(--bg-paper)] px-5 py-12 text-[var(--ink-primary)] sm:px-8">
      <section className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-plate)]">
        <p className="font-mono-tech text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
          404 · Route Not Found
        </p>
        <h1 className="font-display mt-2 text-3xl font-bold text-[var(--ink-primary)]">
          Page not found
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
          The requested route does not exist in this portfolio application.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[var(--accent-blue)] px-4 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue-hover)]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            Return home
          </Link>
        </div>
      </section>
    </main>
  );
}
