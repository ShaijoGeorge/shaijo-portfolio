import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { vi } from 'vitest';
import type { CmsSupabaseClient } from '../lib/supabaseClient';

export function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function makeSession(userId: string, email: string): Session {
  const user = {
    id: userId,
    email,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-12-09T00:00:00Z',
  } as User;

  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    expires_in: 3600,
    token_type: 'bearer',
    user,
  } as Session;
}

export interface MockQueryResult {
  data: Array<{ user_id: string }> | null;
  error: { message: string; code?: string } | null;
}

export interface MockSupabaseHarness {
  client: CmsSupabaseClient;
  emitAuthEvent: (event: AuthChangeEvent, session: Session | null) => void;
  getSubscriptionCount: () => number;
  getUnsubscribeCount: () => number;
  spies: {
    getSession: ReturnType<typeof vi.fn>;
    signInWithPassword: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
    resetPasswordForEmail: ReturnType<typeof vi.fn>;
    updateUser: ReturnType<typeof vi.fn>;
    from: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    limit: ReturnType<typeof vi.fn>;
  };
}

export function createMockSupabaseHarness(options?: {
  initialSession?: Session | null;
  deferInitialSession?: boolean;
  onAdminCheck?: (userId: string) => Promise<MockQueryResult> | MockQueryResult;
}): MockSupabaseHarness {
  let currentSession: Session | null = options?.initialSession ?? null;
  const listeners = new Set<(event: AuthChangeEvent, session: Session | null) => void>();
  let subscriptionCount = 0;
  let unsubscribeCount = 0;
  let lastQueriedUserId = '';

  const limit = vi.fn(async () => {
    if (options?.onAdminCheck) {
      return await options.onAdminCheck(lastQueriedUserId);
    }
    return { data: [], error: null };
  });

  const eq = vi.fn((_column: string, value: string) => {
    lastQueriedUserId = value;
    return { limit };
  });

  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  const getSession = vi.fn(async () => ({
    data: { session: currentSession },
    error: null,
  }));

  const onAuthStateChange = vi.fn(
    (cb: (event: AuthChangeEvent, session: Session | null) => void) => {
      subscriptionCount += 1;
      listeners.add(cb);

      if (!options?.deferInitialSession) {
        queueMicrotask(() => {
          if (listeners.has(cb)) {
            cb('INITIAL_SESSION', currentSession);
          }
        });
      }

      return {
        data: {
          subscription: {
            id: `sub-${subscriptionCount}`,
            callback: cb,
            unsubscribe: vi.fn(() => {
              unsubscribeCount += 1;
              listeners.delete(cb);
            }),
          },
        },
      };
    },
  );

  const emitAuthEvent = (event: AuthChangeEvent, session: Session | null) => {
    currentSession = session;
    for (const cb of [...listeners]) {
      cb(event, session);
    }
  };

  const signInWithPassword = vi.fn(async () => ({
    data: { session: currentSession, user: currentSession?.user ?? null },
    error: null,
  }));

  const signOut = vi.fn(async () => {
    emitAuthEvent('SIGNED_OUT', null);
    return { error: null };
  });

  const resetPasswordForEmail = vi.fn(async () => ({ data: {}, error: null }));
  const updateUser = vi.fn(async () => ({
    data: { user: currentSession?.user ?? null },
    error: null,
  }));

  const client = {
    auth: {
      getSession,
      onAuthStateChange,
      signInWithPassword,
      signOut,
      resetPasswordForEmail,
      updateUser,
    },
    from,
  } as unknown as CmsSupabaseClient;

  return {
    client,
    emitAuthEvent,
    getSubscriptionCount: () => subscriptionCount,
    getUnsubscribeCount: () => unsubscribeCount,
    spies: {
      getSession,
      signInWithPassword,
      signOut,
      resetPasswordForEmail,
      updateUser,
      from,
      select,
      eq,
      limit,
    },
  };
}
