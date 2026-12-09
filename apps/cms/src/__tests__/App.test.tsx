// @vitest-environment jsdom
import '../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { createMockSupabaseHarness, makeSession } from '../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';

describe('CMS Routing Foundation', () => {
  it('redirects unauthenticated root navigation to /login with accessible landmarks', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /sign in to portfolio studio/i }),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    const skipLink = screen.getByRole('link', { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');
  });

  it('allows authorized owner onto / and handles sign-out + unknown routes safely', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /portfolio studio overview/i }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /sign out/i })[0]);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /sign in to portfolio studio/i }),
      ).toBeInTheDocument();
    });
    unmount();

    const harnessAnon = createMockSupabaseHarness({ initialSession: null });
    render(
      <MemoryRouter initialEntries={['/missing-cms-route']}>
        <App clientOverride={harnessAnon.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms route not available/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /return to sign in/i })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
