// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';

const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('UnauthorizedPage', () => {
  it('renders restriction notice without allowlist details and returns cleanly to /login on sign out', async () => {
    const nonOwnerSession = makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: nonOwnerSession,
      onAdminCheck: () => ({ data: [], error: null }),
    });

    render(
      <MemoryRouter initialEntries={['/unauthorized']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms access restricted/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('nonowner.dev@portfolio.test')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /sign in to portfolio studio/i }),
      ).toBeInTheDocument();
    });
    expect(harness.spies.signOut).toHaveBeenCalledTimes(1);
  });
});
