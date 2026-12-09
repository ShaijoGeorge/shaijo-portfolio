// @vitest-environment jsdom
import '../../../test/setupDom';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../../../context/AuthContext';
import { createMockSupabaseHarness, makeSession } from '../../../test/mockSupabaseClient';
import { PublicOnlyRoute } from '../PublicOnlyRoute';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('PublicOnlyRoute', () => {
  it('allows unauthenticated callers to view /login', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider clientOverride={harness.client}>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<h1>Login Form</h1>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Login Form' })).toBeInTheDocument();
    });
  });

  it('redirects authorized owner away from /login to /', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider clientOverride={harness.client}>
          <Routes>
            <Route path="/" element={<h1>Protected CMS Home</h1>} />
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<h1>Login Form</h1>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Protected CMS Home' })).toBeInTheDocument();
    });
  });

  it('routes non-owner away from /login to /unauthorized cleanly', async () => {
    const nonOwnerSession = makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: nonOwnerSession,
      onAdminCheck: () => ({ data: [], error: null }),
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider clientOverride={harness.client}>
          <Routes>
            <Route path="/unauthorized" element={<h1>Access Restricted</h1>} />
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<h1>Login Form</h1>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Access Restricted' })).toBeInTheDocument();
    });
  });
});
