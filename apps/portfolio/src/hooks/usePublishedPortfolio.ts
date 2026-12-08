import { useCallback, useEffect, useState } from 'react';
import { portfolioSource, type PortfolioDataSource } from '../lib/portfolioSource';
import type { PublishedPortfolioData } from '../types/portfolio';

export type PublishedPortfolioState =
  | { status: 'loading' }
  | { status: 'ready'; data: PublishedPortfolioData }
  | { status: 'error'; error: Error };

export interface UsePublishedPortfolioResult {
  state: PublishedPortfolioState;
  reload: () => void;
}

export function usePublishedPortfolio(
  source: PortfolioDataSource = portfolioSource,
): UsePublishedPortfolioResult {
  const [state, setState] = useState<PublishedPortfolioState>({ status: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setReloadNonce((current) => current + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    source
      .getPublishedPortfolio()
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const normalizedError =
            error instanceof Error ? error : new Error('Failed to load portfolio data.');
          setState({ status: 'error', error: normalizedError });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [source, reloadNonce]);

  return { state, reload };
}
