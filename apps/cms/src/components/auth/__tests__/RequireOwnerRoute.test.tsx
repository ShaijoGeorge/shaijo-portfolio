// @vitest-environment jsdom
import '../../../test/setupDom';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../../../context/AuthContext';
import {
  createDeferred,
  createMockSupabaseHarness,
  makeSession,
  type MockQueryResult,
} from '../../../test/mockSupabaseClient';
import { RequireOwnerRoute } from '../RequireOwnerRoute';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('RequireOwnerRoute', () => {
  it('never renders protected children while initializing or checking_owner', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const deferredCheck = createDeferred<MockQueryResult>();

    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => deferredCheck.promise,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider clientOverride={harness.client}>
          <Routes>
            <Route element={<RequireOwnerRoute />}>
              <Route path="/" element={<div>Protected Owner Secret</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByText('Protected Owner Secret')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();

    deferredCheck.resolve({ data: [{ user_id: OWNER_ID }], error: null });

    await waitFor(() => {
      expect(screen.getByText('Protected Owner Secret')).toBeInTheDocument();
    });
  });

  it('redirects unauthenticated callers to /login', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider clientOverride={harness.client}>
          <Routes>
            <Route path="/login" element={<h1>Login Screen</h1>} />
            <Route element={<RequireOwnerRoute />}>
              <Route path="/" element={<div>Protected Owner Secret</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Login Screen' })).toBeInTheDocument();
    });
    expect(screen.queryByText('Protected Owner Secret')).not.toBeInTheDocument();
  });

  it('renders UnauthorizedPage directly without redirect loops for non-owners', async () => {
    const nonOwnerSession = makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: nonOwnerSession,
      onAdminCheck: () => ({ data: [], error: null }),
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider clientOverride={harness.client}>
          <Routes>
            <Route path="/login" element={<h1>Login Screen</h1>} />
            <Route element={<RequireOwnerRoute />}>
              <Route path="/" element={<div>Protected Owner Secret</div>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms access restricted/i }),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText('Protected Owner Secret')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });
});
