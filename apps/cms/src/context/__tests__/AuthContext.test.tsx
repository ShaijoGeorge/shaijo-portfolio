// @vitest-environment jsdom
import '../../test/setupDom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useAuth } from '../../hooks/useAuth';
import {
  createDeferred,
  createMockSupabaseHarness,
  makeSession,
  type MockQueryResult,
} from '../../test/mockSupabaseClient';
import { AuthProvider } from '../AuthContext';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

function AuthProbe() {
  const {
    status,
    user,
    error,
    sessionExpiredNotice,
    signInWithPassword,
    signOut,
    retryOwnerVerification,
  } = useAuth();

  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="email">{user?.email ?? 'none'}</span>
      <span data-testid="error">{error?.message ?? 'none'}</span>
      <span data-testid="expired">{String(sessionExpiredNotice)}</span>
      <button
        type="button"
        onClick={() => void signInWithPassword('owner.dev@portfolio.test', 'pw')}
      >
        SignIn
      </button>
      <button type="button" onClick={() => void signOut()}>
        SignOut
      </button>
      <button type="button" onClick={retryOwnerVerification}>
        Retry
      </button>
    </div>
  );
}

describe('AuthContext', () => {
  it('starts in initializing then transitions to unauthenticated when no session exists', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: null,
      deferInitialSession: true,
    });

    harness.spies.getSession.mockImplementationOnce(
      () => new Promise(() => {}),
    );

    render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    expect(screen.getByTestId('status')).toHaveTextContent('initializing');

    act(() => {
      harness.emitAuthEvent('INITIAL_SESSION', null);
    });

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    });
  });

  it('restores owner session and verifies against portfolio_admins selecting only user_id', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: (userId) => ({
        data: userId === OWNER_ID ? [{ user_id: OWNER_ID }] : [],
        error: null,
      }),
    });

    render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authorized_owner');
    });
    expect(screen.getByTestId('email')).toHaveTextContent('owner.dev@portfolio.test');
    expect(harness.spies.from).toHaveBeenCalledWith('portfolio_admins');
    expect(harness.spies.select).toHaveBeenCalledWith('user_id');
    expect(harness.spies.eq).toHaveBeenCalledWith('user_id', OWNER_ID);
    expect(harness.spies.limit).toHaveBeenCalledWith(1);
  });

  it('marks authenticated user with 0 allowlist rows as unauthorized_non_owner', async () => {
    const nonOwnerSession = makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: nonOwnerSession,
      onAdminCheck: () => ({ data: [], error: null }),
    });

    render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthorized_non_owner');
    });
    expect(screen.getByTestId('email')).toHaveTextContent('nonowner.dev@portfolio.test');
  });

  it('fails closed on owner lookup error and succeeds when retried', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    let attempt = 0;

    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => {
        attempt += 1;
        if (attempt === 1) {
          return { data: null, error: { message: 'network failure' } };
        }
        return { data: [{ user_id: OWNER_ID }], error: null };
      },
    });

    render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('error');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authorized_owner');
    });
  });

  it('keeps authorized_owner mounted across TOKEN_REFRESHED and detects user switch', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const nonOwnerSession = makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test');

    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: (uid) => ({
        data: uid === OWNER_ID ? [{ user_id: OWNER_ID }] : [],
        error: null,
      }),
    });

    render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authorized_owner');
    });

    const checksBeforeRefresh = harness.spies.limit.mock.calls.length;
    act(() => {
      harness.emitAuthEvent('TOKEN_REFRESHED', ownerSession);
    });

    expect(screen.getByTestId('status')).toHaveTextContent('authorized_owner');
    expect(harness.spies.limit.mock.calls.length).toBe(checksBeforeRefresh);

    // Switching account to non-owner triggers fresh owner check
    act(() => {
      harness.emitAuthEvent('SIGNED_IN', nonOwnerSession);
    });

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthorized_non_owner');
    });
  });

  it('clears state immediately on signOut and discards stale in-flight owner verification', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const deferredCheck = createDeferred<MockQueryResult>();
    const deferredSignOut = createDeferred<{ error: null }>();

    const harness = createMockSupabaseHarness({
      initialSession: null,
      onAdminCheck: () => deferredCheck.promise,
    });
    harness.spies.signOut.mockImplementationOnce(() => deferredSignOut.promise);

    render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    });

    act(() => {
      harness.emitAuthEvent('SIGNED_IN', ownerSession);
    });
    expect(screen.getByTestId('status')).toHaveTextContent('checking_owner');

    // User signs out while owner check is still in flight
    fireEvent.click(screen.getByRole('button', { name: 'SignOut' }));
    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('email')).toHaveTextContent('none');

    // Stale owner lookup resolves afterward — must NOT restore authorized_owner
    await act(async () => {
      deferredCheck.resolve({ data: [{ user_id: OWNER_ID }], error: null });
      deferredSignOut.resolve({ error: null });
    });

    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('email')).toHaveTextContent('none');
  });

  it('sets sessionExpiredNotice on unexpected SIGNED_OUT event', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    });

    render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('authorized_owner');
    });

    act(() => {
      harness.emitAuthEvent('SIGNED_OUT', null);
    });

    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('expired')).toHaveTextContent('true');
  });

  it('registers one subscription and unsubscribes cleanly on unmount', async () => {
    const harness = createMockSupabaseHarness({ initialSession: null });
    const { unmount } = render(
      <AuthProvider clientOverride={harness.client}>
        <AuthProbe />
      </AuthProvider>,
    );

    expect(harness.getSubscriptionCount()).toBe(1);
    unmount();
    expect(harness.getUnsubscribeCount()).toBe(1);
  });
});
