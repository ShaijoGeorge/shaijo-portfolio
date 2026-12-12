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

export interface MockTableQueryFilter {
  op: 'eq' | 'in';
  column: string;
  value: string | readonly string[];
}

export interface MockTableQueryRequest {
  table: string;
  columns: string;
  selectOptions?: unknown;
  filters?: MockTableQueryFilter[];
  orders: Array<{ column: string; options?: unknown }>;
  range?: { from: number; to: number };
  limit?: number;
}

export interface MockTableQueryResult {
  data: unknown[] | null;
  error: { message: string; code?: string; status?: number } | null;
  count?: number | null;
}

export interface MockRpcResult {
  data: unknown;
  error: { message: string; code?: string; status?: number; details?: string } | null;
}

export interface MockFunctionInvokeResult {
  data: unknown;
  error: { message: string; context?: unknown } | null;
}

export interface MockStorageUploadRequest {
  bucket: string;
  path: string;
  file: File | Blob | ArrayBuffer | ArrayBufferView | string;
  options?: { contentType?: string; upsert?: boolean };
}

export interface MockStorageUploadResult {
  data: { path: string } | null;
  error: { message: string; statusCode?: string } | null;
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
    rpc: ReturnType<typeof vi.fn>;
    functionsInvoke: ReturnType<typeof vi.fn>;
    storageFrom: ReturnType<typeof vi.fn>;
    storageUpload: ReturnType<typeof vi.fn>;
  };
}

export function createMockSupabaseHarness(options?: {
  initialSession?: Session | null;
  deferInitialSession?: boolean;
  onAdminCheck?: (userId: string) => Promise<MockQueryResult> | MockQueryResult;
  onTableQuery?: (
    request: MockTableQueryRequest,
  ) => Promise<MockTableQueryResult> | MockTableQueryResult;
  onRpc?: (
    fnName: string,
    args: Record<string, unknown>,
  ) => Promise<MockRpcResult> | MockRpcResult;
  onFunctionInvoke?: (
    fnName: string,
    invokeOptions?: { body?: unknown },
  ) => Promise<MockFunctionInvokeResult> | MockFunctionInvokeResult;
  onStorageUpload?: (
    request: MockStorageUploadRequest,
  ) => Promise<MockStorageUploadResult> | MockStorageUploadResult;
}): MockSupabaseHarness {
  let currentSession: Session | null = options?.initialSession ?? null;
  const listeners = new Set<(event: AuthChangeEvent, session: Session | null) => void>();
  let subscriptionCount = 0;
  let unsubscribeCount = 0;

  const eq = vi.fn();
  const limit = vi.fn();
  const select = vi.fn();

  const buildTableQueryChain = (table: string, columns: string, selectOptions?: unknown) => {
    const request: MockTableQueryRequest = {
      table,
      columns,
      selectOptions,
      filters: [],
      orders: [],
    };
    let eqUserId = '';

    const execute = async (): Promise<MockTableQueryResult> => {
      if (table === 'portfolio_admins') {
        if (options?.onAdminCheck) {
          return await options.onAdminCheck(eqUserId);
        }
        return { data: [], error: null };
      }

      if (options?.onTableQuery) {
        return await options.onTableQuery(request);
      }

      return { data: [], error: null, count: 0 };
    };

    const builder = {
      eq: (column: string, value: string) => {
        eq(column, value);
        eqUserId = value;
        request.filters?.push({ op: 'eq', column, value });
        return builder;
      },
      in: (column: string, values: readonly string[]) => {
        request.filters?.push({ op: 'in', column, value: [...values] });
        return builder;
      },
      order: (column: string, orderOptions?: unknown) => {
        request.orders.push({ column, options: orderOptions });
        return builder;
      },
      range: (from: number, to: number) => {
        request.range = { from, to };
        return execute();
      },
      limit: (count: number) => {
        limit(count);
        request.limit = count;
        return execute();
      },
      maybeSingle: async () => {
        request.limit = 1;
        const result = await execute();
        return {
          data: result.data && result.data.length > 0 ? result.data[0] : null,
          error: result.error,
        };
      },
    };

    return builder;
  };

  const from = vi.fn((table: string) => ({
    select: (columns: string, selectOptions?: unknown) => {
      if (selectOptions !== undefined) {
        select(columns, selectOptions);
      } else {
        select(columns);
      }
      return buildTableQueryChain(table, columns, selectOptions);
    },
  }));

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

  const rpc = vi.fn(async (fnName: string, args: Record<string, unknown> = {}) => {
    if (options?.onRpc) {
      return await options.onRpc(fnName, args);
    }
    return { data: null, error: null };
  });

  const functionsInvoke = vi.fn(
    async (fnName: string, invokeOptions?: { body?: unknown }) => {
      if (options?.onFunctionInvoke) {
        return await options.onFunctionInvoke(fnName, invokeOptions);
      }
      return { data: null, error: null };
    },
  );

  const storageUpload = vi.fn(
    async (
      bucket: string,
      path: string,
      file: File | Blob | ArrayBuffer | ArrayBufferView | string,
      uploadOptions?: { contentType?: string; upsert?: boolean },
    ) => {
      if (options?.onStorageUpload) {
        return await options.onStorageUpload({ bucket, path, file, options: uploadOptions });
      }
      return { data: { path }, error: null };
    },
  );
  const storageFrom = vi.fn((bucket: string) => ({
    upload: (
      path: string,
      file: File | Blob | ArrayBuffer | ArrayBufferView | string,
      uploadOptions?: { contentType?: string; upsert?: boolean },
    ) => storageUpload(bucket, path, file, uploadOptions),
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
    rpc,
    functions: {
      invoke: functionsInvoke,
    },
    storage: {
      from: storageFrom,
    },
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
      rpc,
      functionsInvoke,
      storageFrom,
      storageUpload,
    },
  };
}
