// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { portfolioSource, type PortfolioDataSource } from '../../lib/portfolioSource';
import type { PublishedPortfolioData } from '../../types/portfolio';
import { HomePage } from '../HomePage';
import { NotFoundPage } from '../NotFoundPage';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('HomePage and NotFoundPage', () => {
  it('renders loading, error with retry, and ready states cleanly', async () => {
    const validData = await portfolioSource.getPublishedPortfolio();
    const firstAttempt = createDeferred<PublishedPortfolioData>();
    let attemptCount = 0;

    const flakySource: PortfolioDataSource = {
      getPublishedPortfolio: () => {
        attemptCount += 1;
        if (attemptCount === 1) {
          return firstAttempt.promise;
        }
        return Promise.resolve(validData);
      },
      getPublishedProjectBySlug: () => Promise.resolve(null),
    };

    render(
      <MemoryRouter>
        <HomePage source={flakySource} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Preparing portfolio view');

    firstAttempt.reject(new Error('Validation snapshot failed'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unable to load portfolio data');
    expect(alert).toHaveTextContent('Validation snapshot failed');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: validData.profile.headline }),
      ).toBeInTheDocument();
    });
    expect(document.getElementById('contact')).toBeInTheDocument();
  });

  it('ignores async resolution after unmount cleanly', async () => {
    const validData = await portfolioSource.getPublishedPortfolio();
    const deferred = createDeferred<PublishedPortfolioData>();

    const slowSource: PortfolioDataSource = {
      getPublishedPortfolio: () => deferred.promise,
      getPublishedProjectBySlug: () => Promise.resolve(null),
    };

    const { unmount } = render(
      <MemoryRouter>
        <HomePage source={slowSource} />
      </MemoryRouter>,
    );

    unmount();
    deferred.resolve(validData);
    await Promise.resolve();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });

  it('renders NotFoundPage and navigates back to HomePage', async () => {
    const validData = await portfolioSource.getPublishedPortfolio();
    const staticSource: PortfolioDataSource = {
      getPublishedPortfolio: () => Promise.resolve(validData),
      getPublishedProjectBySlug: () => Promise.resolve(null),
    };

    render(
      <MemoryRouter initialEntries={['/missing-route']}>
        <Routes>
          <Route path="/" element={<HomePage source={staticSource} />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    const homeLink = screen.getByRole('link', { name: 'Return home' });
    expect(homeLink).toHaveAttribute('href', '/');

    fireEvent.click(homeLink);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: validData.profile.headline }),
      ).toBeInTheDocument();
    });
  });

  it('renders every enabled section cleanly from static snapshot data with zero runtime network requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    const data = await portfolioSource.getPublishedPortfolio();
    expect(
      await screen.findByRole('heading', { level: 1, name: data.profile.headline }),
    ).toBeInTheDocument();

    for (const anchorId of [
      'work',
      'experience',
      'about',
      'skills',
      'education',
      'certifications',
      'contact',
    ]) {
      expect(document.getElementById(anchorId)).toBeInTheDocument();
    }

    expect(screen.getByText('SimplifyThem')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
