import { useCallback, useEffect, useState } from 'react';
import { portfolioSource, type PortfolioDataSource } from '../lib/portfolioSource';
import { resolvePublishedProjectRoute } from '../lib/slugRedirects';
import type { ProjectItem, PublishedPortfolioData } from '../types/portfolio';

export type PublishedProjectState =
  | { status: 'loading' }
  | { status: 'ready'; project: ProjectItem; portfolio: PublishedPortfolioData }
  | { status: 'redirect'; redirectToSlug: string; portfolio: PublishedPortfolioData }
  | { status: 'not-found'; portfolio: PublishedPortfolioData | null }
  | { status: 'error'; error: Error };

type InternalPublishedProjectState =
  | { status: 'loading'; slug: string | undefined }
  | {
      status: 'ready';
      slug: string;
      project: ProjectItem;
      portfolio: PublishedPortfolioData;
    }
  | {
      status: 'redirect';
      slug: string;
      redirectToSlug: string;
      portfolio: PublishedPortfolioData;
    }
  | {
      status: 'not-found';
      slug: string | undefined;
      portfolio: PublishedPortfolioData | null;
    }
  | { status: 'error'; slug: string | undefined; error: Error };

export interface UsePublishedProjectResult {
  state: PublishedProjectState;
  reload: () => void;
}

export function usePublishedProject(
  slug: string | undefined,
  source: PortfolioDataSource = portfolioSource,
): UsePublishedProjectResult {
  const normalizedSlug = slug?.trim();
  const [internalState, setInternalState] =
    useState<InternalPublishedProjectState>({
      status: 'loading',
      slug: normalizedSlug,
    });
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setInternalState({ status: 'loading', slug: normalizedSlug });
    setReloadNonce((current) => current + 1);
  }, [normalizedSlug]);

  useEffect(() => {
    let cancelled = false;

    setInternalState({ status: 'loading', slug: normalizedSlug });

    if (!normalizedSlug) {
      setInternalState({
        status: 'not-found',
        slug: normalizedSlug,
        portfolio: null,
      });
      return () => {
        cancelled = true;
      };
    }

    Promise.all([
      source.getPublishedProjectBySlug(normalizedSlug),
      source.getPublishedPortfolio(),
    ])
      .then(([project, portfolio]) => {
        if (cancelled) {
          return;
        }
        if (project) {
          setInternalState({
            status: 'ready',
            slug: normalizedSlug,
            project,
            portfolio,
          });
          return;
        }

        const routeResolution = resolvePublishedProjectRoute(normalizedSlug, portfolio);
        if (routeResolution.kind === 'match') {
          setInternalState({
            status: 'ready',
            slug: normalizedSlug,
            project: routeResolution.project,
            portfolio,
          });
          return;
        }

        if (routeResolution.kind === 'redirect') {
          setInternalState({
            status: 'redirect',
            slug: normalizedSlug,
            redirectToSlug: routeResolution.destinationSlug,
            portfolio,
          });
          return;
        }

        setInternalState({
          status: 'not-found',
          slug: normalizedSlug,
          portfolio,
        });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const normalizedError =
            error instanceof Error
              ? error
              : new Error('Failed to load project case study.');
          setInternalState({
            status: 'error',
            slug: normalizedSlug,
            error: normalizedError,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedSlug, source, reloadNonce]);

  // Render-time stale guard: if slug changes before the next effect flushes,
  // expose loading immediately so previous slug content never flashes.
  if (internalState.slug !== normalizedSlug) {
    return { state: { status: 'loading' }, reload };
  }

  switch (internalState.status) {
    case 'loading':
      return { state: { status: 'loading' }, reload };
    case 'ready':
      return {
        state: {
          status: 'ready',
          project: internalState.project,
          portfolio: internalState.portfolio,
        },
        reload,
      };
    case 'redirect':
      return {
        state: {
          status: 'redirect',
          redirectToSlug: internalState.redirectToSlug,
          portfolio: internalState.portfolio,
        },
        reload,
      };
    case 'not-found':
      return {
        state: {
          status: 'not-found',
          portfolio: internalState.portfolio,
        },
        reload,
      };
    case 'error':
      return {
        state: {
          status: 'error',
          error: internalState.error,
        },
        reload,
      };
  }
}
