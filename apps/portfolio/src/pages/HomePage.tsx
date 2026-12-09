import { useEffect } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { PortfolioShell } from '../components/layout/PortfolioShell';
import { usePublishedPortfolio } from '../hooks/usePublishedPortfolio';
import type { PortfolioDataSource } from '../lib/portfolioSource';
import { applyDocumentMetadata } from '../lib/seoMetadata';

export interface HomePageProps {
  source?: PortfolioDataSource;
}

export function HomePage({ source }: HomePageProps) {
  const { state, reload } = usePublishedPortfolio(source);

  useEffect(() => {
    if (state.status === 'ready') {
      const { siteSettings } = state.data;
      applyDocumentMetadata({
        title: siteSettings.defaultSeoTitle,
        description: siteSettings.defaultSeoDescription,
        siteName: siteSettings.siteName,
        type: 'website',
        canonicalBaseUrl: siteSettings.canonicalBaseUrl,
        routePath: '/',
        fallbackSocialImage: siteSettings.defaultSocialImage,
      });
    }
  }, [state]);

  if (state.status === 'loading') {
    return (
      <main
        aria-busy="true"
        className="drafting-grid-light flex min-h-screen items-center justify-center bg-[var(--bg-paper)] px-5 py-12 text-[var(--ink-primary)] sm:px-8"
      >
        <section
          role="status"
          aria-live="polite"
          className="w-full max-w-lg rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-plate)]"
        >
          <p className="font-mono-tech text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
            Loading Dossier
          </p>
          <h1 className="font-display mt-2 text-2xl font-bold text-[var(--ink-primary)]">
            Preparing portfolio view
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Validating published portfolio data and section layout configuration.
          </p>
        </section>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <main className="drafting-grid-light flex min-h-screen items-center justify-center bg-[var(--bg-paper)] px-5 py-12 text-[var(--ink-primary)] sm:px-8">
        <section
          role="alert"
          className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-plate)]"
        >
          <div className="flex items-center gap-2 text-[var(--accent-blue)]">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="font-mono-tech m-0 text-xs font-medium tracking-wider uppercase">
              Portfolio Unavailable
            </p>
          </div>
          <h1 className="font-display mt-3 text-2xl font-bold text-[var(--ink-primary)]">
            Unable to load portfolio data
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {state.error.message}
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={reload}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-[var(--accent-blue)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              Try again
            </button>
          </div>
        </section>
      </main>
    );
  }

  return <PortfolioShell data={state.data} />;
}
