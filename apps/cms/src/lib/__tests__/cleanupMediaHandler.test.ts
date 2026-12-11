import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCleanupMediaHandler } from '../../../../../supabase/functions/cleanup-media/handler';

const ALLOWED_ORIGIN = 'http://localhost:5174';
const MEDIA_ID = '123e4567-e89b-42d3-a456-426614174000';
const SERVICE_KEY = 'service-key';
const TOKEN = '11111111-1111-4111-8111-111111111111';
const STAGING_PATH = 'media/v1/staged-source.png';
const PUBLIC_PATH = 'media/v1/published.png';

type ErrorLike = {
  message?: string;
  code?: string;
  status?: number | string;
  statusCode?: number | string;
};
type RpcResult = { data: unknown; error: ErrorLike | null };
type ClaimRow = {
  media_asset_id: string;
  status: string;
  staging_object_path: string | null;
  public_object_path: string | null;
  cleanup_token: string | null;
};

const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://example.test',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  CMS_ALLOWED_ORIGINS: ALLOWED_ORIGIN,
};

function claimRow(overrides: Partial<ClaimRow> = {}): ClaimRow {
  return {
    media_asset_id: MEDIA_ID,
    status: 'claimed',
    staging_object_path: STAGING_PATH,
    public_object_path: null,
    cleanup_token: TOKEN,
    ...overrides,
  };
}

function ok(data: unknown = null): RpcResult {
  return { data, error: null };
}

function rig(options: {
  user?: 'ok' | 'missing' | 'invalid';
  admin?: 'ok' | 'none' | 'error';
  envMissing?: boolean;
  getEnv?: (name: string) => string | undefined;
  claim?: (count: number) => RpcResult;
  record?: (count: number) => RpcResult;
  finalize?: () => RpcResult;
  fail?: () => RpcResult;
  remove?: (
    bucket: string,
    paths: string[],
    count: number,
  ) => RpcResult | Promise<RpcResult>;
} = {}) {
  const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
  const removeCalls: { bucket: string; paths: string[] }[] = [];
  const userStorageCalls: string[][] = [];
  const state = { claimCount: 0, recordCount: 0, removeCount: 0, failCount: 0 };

  const userClient = {
    auth: {
      getUser: async () =>
        options.user === 'missing'
          ? { data: { user: null }, error: null }
          : options.user === 'invalid'
            ? { data: { user: null }, error: { message: 'invalid jwt' } }
            : { data: { user: { id: 'owner-id' } }, error: null },
    },
    from: () => {
      throw new Error('user client must not query tables');
    },
    rpc: async () => {
      throw new Error('user client must not call privileged RPCs');
    },
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          userStorageCalls.push(paths);
          return { data: null, error: { message: 'browser storage access denied' } };
        },
        upload: async () => {
          throw new Error('browser upload is forbidden');
        },
      }),
    },
  };

  const serviceClient = {
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            options.admin === 'error'
              ? { data: null, error: { message: 'admin lookup failed' } }
              : options.admin === 'none'
                ? { data: null, error: null }
                : { data: { user_id: 'owner-id' }, error: null },
        }),
      }),
    }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      if (name === 'claim_media_cleanup') {
        state.claimCount += 1;
        return options.claim ? options.claim(state.claimCount) : ok([claimRow()]);
      }
      if (name === 'record_media_object_cleanup') {
        state.recordCount += 1;
        return options.record ? options.record(state.recordCount) : ok();
      }
      if (name === 'finalize_media_cleanup') {
        return options.finalize
          ? options.finalize()
          : ok([{ media_asset_id: MEDIA_ID, status: 'deleted' }]);
      }
      if (name === 'fail_media_cleanup') {
        state.failCount += 1;
        return options.fail ? options.fail() : ok();
      }
      return { data: null, error: { message: `unexpected rpc ${name}` } };
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          state.removeCount += 1;
          removeCalls.push({ bucket, paths });
          if (!options.remove) {
            return { data: { message: 'Successfully deleted' }, error: null };
          }
          return options.remove(bucket, paths, state.removeCount);
        },
        upload: async () => {
          throw new Error('server must never recreate or overwrite objects');
        },
      }),
    },
  };

  const handler = createCleanupMediaHandler({
    createClient: ((_url: string, key: string) =>
      key === SERVICE_KEY ? serviceClient : userClient) as never,
    getEnv:
      options.getEnv ??
      ((name: string) => (options.envMissing ? undefined : ENV[name])),
  });

  return { handler, rpcCalls, removeCalls, userStorageCalls, state };
}

function makeRequest(
  body: unknown = { mediaAssetId: MEDIA_ID },
  options: {
    origin?: string | null;
    auth?: string | null;
    method?: string;
    rawBody?: string;
  } = {},
) {
  const headers: Record<string, string> = {};
  const origin = options.origin === undefined ? ALLOWED_ORIGIN : options.origin;
  if (origin) headers.Origin = origin;
  const auth = options.auth === undefined ? 'Bearer jwt' : options.auth;
  if (auth) headers.Authorization = auth;
  const method = options.method ?? 'POST';
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  const bodyText = options.rawBody ?? (method === 'POST' ? JSON.stringify(body) : undefined);
  return new Request('https://example.test/functions/v1/cleanup-media', {
    method,
    headers,
    ...(bodyText === undefined ? {} : { body: bodyText }),
  });
}

async function bodyOf(response: Response): Promise<{ outcome: string; message: string }> {
  return (await response.json()) as { outcome: string; message: string };
}

const NO_SUCH_KEY: RpcResult = {
  data: null,
  error: {
    statusCode: '404',
    status: 400,
    code: 'NoSuchKey',
    message: 'Object not found',
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('cleanup-media CORS policy', () => {
  it('returns the established CORS headers for allowed preflight requests', async () => {
    const { handler } = rig();
    const response = await handler(
      makeRequest(undefined, { origin: ALLOWED_ORIGIN, method: 'OPTIONS' }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe(
      'authorization, x-client-info, apikey, content-type',
    );
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it('rejects disallowed origins without a permissive CORS header', async () => {
    const { handler, rpcCalls } = rig();
    const response = await handler(
      makeRequest(undefined, { origin: 'https://attacker.example' }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Vary')).toBe('Origin');
    expect(rpcCalls).toHaveLength(0);
  });

  it('never allows a wildcard origin, even when configured', async () => {
    const { handler } = rig({
      getEnv: (name) => (name === 'CMS_ALLOWED_ORIGINS' ? '*' : ENV[name]),
    });
    const response = await handler(
      makeRequest(undefined, { origin: 'https://attacker.example' }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it.each([
    ['success', () => rig(), makeRequest()],
    ['authentication failure', () => rig(), makeRequest(undefined, { auth: null })],
    ['authorization failure', () => rig({ admin: 'none' }), makeRequest()],
    ['validation failure', () => rig(), makeRequest({ mediaAssetId: MEDIA_ID, extra: 1 })],
    [
      'eligibility failure',
      () => rig({ claim: () => ({ data: null, error: { code: '23514' } }) }),
      makeRequest(),
    ],
    [
      'in-progress conflict',
      () => rig({ claim: () => ok([claimRow({ status: 'cleanup_in_progress' })]) }),
      makeRequest(),
    ],
    [
      'ambiguous storage failure',
      () =>
        rig({
          remove: () => ({ data: null, error: { message: 'upstream timeout', status: 504 } }),
        }),
      makeRequest(),
    ],
  ])('adds safe CORS headers to %s responses', async (_case, build, input) => {
    const response = await build().handler(input);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);
    expect(response.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
    expect(response.headers.get('Vary')).toBe('Origin');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('cleanup-media authentication and authorization', () => {
  it('rejects a missing JWT before any privileged operation', async () => {
    const { handler, rpcCalls, removeCalls } = rig();
    const response = await handler(makeRequest(undefined, { auth: null }));
    expect(response.status).toBe(401);
    expect(rpcCalls).toHaveLength(0);
    expect(removeCalls).toHaveLength(0);
  });

  it('rejects an invalid JWT before any privileged operation', async () => {
    const { handler, rpcCalls, removeCalls } = rig({ user: 'invalid' });
    const response = await handler(makeRequest());
    expect(response.status).toBe(401);
    expect(rpcCalls).toHaveLength(0);
    expect(removeCalls).toHaveLength(0);
  });

  it('rejects a non-admin owner before any privileged operation', async () => {
    const { handler, rpcCalls, removeCalls } = rig({ admin: 'none' });
    const response = await handler(makeRequest());
    expect(response.status).toBe(403);
    expect(rpcCalls).toHaveLength(0);
    expect(removeCalls).toHaveLength(0);
  });

  it('fails closed when admin verification is unavailable', async () => {
    const { handler, rpcCalls } = rig({ admin: 'error' });
    const response = await handler(makeRequest());
    expect(response.status).toBe(500);
    expect(rpcCalls).toHaveLength(0);
    expect(JSON.stringify(await bodyOf(response))).not.toContain('admin lookup failed');
  });

  it('fails closed when server configuration is missing', async () => {
    const { handler, rpcCalls } = rig({ envMissing: true });
    const response = await handler(makeRequest());
    expect(response.status).toBe(500);
    expect(rpcCalls).toHaveLength(0);
  });
});

describe('cleanup-media request validation', () => {
  it.each([
    ['malformed UUID', { mediaAssetId: 'not-a-uuid' }],
    ['non-versioned UUID', { mediaAssetId: '123e4567-e89b-02d3-a456-426614174000' }],
    ['unexpected body property', { mediaAssetId: MEDIA_ID, token: TOKEN }],
    ['missing property', {}],
    ['null body', null],
    ['array body', [MEDIA_ID]],
    ['non-string id', { mediaAssetId: 42 }],
  ])('rejects %s before any privileged operation', async (_case, body) => {
    const { handler, rpcCalls, removeCalls } = rig();
    const response = await handler(makeRequest(body));
    expect(response.status).toBe(400);
    expect(rpcCalls).toHaveLength(0);
    expect(removeCalls).toHaveLength(0);
  });

  it('rejects malformed JSON before any privileged operation', async () => {
    const { handler, rpcCalls } = rig();
    const response = await handler(makeRequest(undefined, { rawBody: '{not-json' }));
    expect(response.status).toBe(400);
    expect(rpcCalls).toHaveLength(0);
  });

  it('rejects unsupported methods', async () => {
    const { handler, rpcCalls } = rig();
    const response = await handler(makeRequest(undefined, { method: 'GET' }));
    expect(response.status).toBe(405);
    expect(rpcCalls).toHaveLength(0);
  });
});

describe('cleanup-media claim outcomes', () => {
  it('reports already-deleted tombstones without touching Storage', async () => {
    const { handler, removeCalls } = rig({
      claim: () =>
        ok([
          claimRow({
            status: 'deleted',
            cleanup_token: null,
            staging_object_path: null,
          }),
        ]),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(200);
    expect((await bodyOf(response)).outcome).toBe('already_deleted');
    expect(removeCalls).toHaveLength(0);
  });

  it('reports a concurrent in-progress cleanup without touching Storage', async () => {
    const { handler, removeCalls } = rig({
      claim: () =>
        ok([
          claimRow({
            status: 'cleanup_in_progress',
            cleanup_token: null,
          }),
        ]),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(409);
    expect((await bodyOf(response)).outcome).toBe('cleanup_in_progress');
    expect(removeCalls).toHaveLength(0);
  });

  it('serialises two genuinely overlapping attempts behind the database lease', async () => {
    let releaseFirst: (() => void) | undefined;
    let signalRemoveStarted: (() => void) | undefined;
    const removeStarted = new Promise<void>((resolve) => {
      signalRemoveStarted = resolve;
    });
    const firstRemoveBlocked = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const { handler, removeCalls, state } = rig({
      claim: (count) =>
        count === 1
          ? ok([claimRow()])
          : ok([
              claimRow({
                status: 'cleanup_in_progress',
                cleanup_token: null,
              }),
            ]),
      remove: async () => {
        signalRemoveStarted?.();
        await firstRemoveBlocked;
        return { data: { message: 'Successfully deleted' }, error: null };
      },
    });

    const first = handler(makeRequest());
    await removeStarted;
    const second = await handler(makeRequest());
    expect(second.status).toBe(409);
    expect((await bodyOf(second)).outcome).toBe('cleanup_in_progress');
    expect(removeCalls).toHaveLength(1);
    expect(state.claimCount).toBe(2);

    releaseFirst?.();
    const firstResponse = await first;
    expect(firstResponse.status).toBe(200);
    expect((await bodyOf(firstResponse)).outcome).toBe('cleanup_complete');
    expect(removeCalls).toHaveLength(1);
  });

  it('maps eligibility failures to a safe conflict', async () => {
    const { handler, removeCalls } = rig({
      claim: () => ({ data: null, error: { code: '23514' } }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(409);
    expect((await bodyOf(response)).outcome).toBe('not_eligible');
    expect(removeCalls).toHaveLength(0);
  });

  it('maps an unknown asset to a safe not-found response', async () => {
    const { handler } = rig({ claim: () => ({ data: null, error: { code: 'P0002' } }) });
    const response = await handler(makeRequest());
    expect(response.status).toBe(404);
    expect((await bodyOf(response)).outcome).toBe('not_found');
  });

  it('maps a stale claim reservation', async () => {
    const { handler } = rig({ claim: () => ({ data: null, error: { code: '40001' } }) });
    const response = await handler(makeRequest());
    expect(response.status).toBe(409);
    expect((await bodyOf(response)).outcome).toBe('reservation_expired');
  });

  it('keeps the lease and reports retryable on an unexpected claim failure', async () => {
    const { handler } = rig({
      claim: () => ({ data: null, error: { message: 'connection reset' } }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(503);
    expect((await bodyOf(response)).outcome).toBe('retry_required');
  });

  it('fails closed if the claim omits the cleanup token', async () => {
    const { handler, removeCalls } = rig({
      claim: () => ok([claimRow({ cleanup_token: null })]),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(500);
    expect(removeCalls).toHaveLength(0);
  });
});

describe('cleanup-media object workflows', () => {
  it('cleans a staging-only asset and finalizes exactly once', async () => {
    const { handler, rpcCalls, removeCalls } = rig();
    const response = await handler(makeRequest());
    expect(response.status).toBe(200);
    expect((await bodyOf(response)).outcome).toBe('cleanup_complete');
    expect(removeCalls).toEqual([{ bucket: 'portfolio-staging', paths: [STAGING_PATH] }]);
    expect(rpcCalls.map((call) => call.name)).toEqual([
      'claim_media_cleanup',
      'record_media_object_cleanup',
      'finalize_media_cleanup',
    ]);
    expect(rpcCalls[1].args).toEqual({
      p_media_asset_id: MEDIA_ID,
      p_cleanup_token: TOKEN,
      p_bucket: 'portfolio-staging',
      p_actor_user_id: 'owner-id',
    });
  });

  it('cleans a public-only asset', async () => {
    const { handler, rpcCalls, removeCalls } = rig({
      claim: () =>
        ok([claimRow({ staging_object_path: null, public_object_path: PUBLIC_PATH })]),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(200);
    expect(removeCalls).toEqual([{ bucket: 'portfolio-public', paths: [PUBLIC_PATH] }]);
    expect(
      rpcCalls.filter((call) => call.name === 'record_media_object_cleanup'),
    ).toHaveLength(1);
  });

  it('cleans dual-object assets with both checkpoints before finalization', async () => {
    const { handler, rpcCalls, removeCalls } = rig({
      claim: () =>
        ok([claimRow({ staging_object_path: STAGING_PATH, public_object_path: PUBLIC_PATH })]),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(200);
    expect(removeCalls).toEqual([
      { bucket: 'portfolio-staging', paths: [STAGING_PATH] },
      { bucket: 'portfolio-public', paths: [PUBLIC_PATH] },
    ]);
    const sequence = rpcCalls.map((call) => call.name);
    expect(sequence).toEqual([
      'claim_media_cleanup',
      'record_media_object_cleanup',
      'record_media_object_cleanup',
      'finalize_media_cleanup',
    ]);
    expect(sequence.lastIndexOf('record_media_object_cleanup')).toBeLessThan(
      sequence.indexOf('finalize_media_cleanup'),
    );
  });

  it('treats NoSuchKey as confirmed absence and checkpoints it', async () => {
    const { handler, rpcCalls } = rig({
      remove: () => NO_SUCH_KEY,
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(200);
    expect(
      rpcCalls.filter((call) => call.name === 'record_media_object_cleanup'),
    ).toHaveLength(1);
  });

  it('treats a 404 Object not found response as confirmed absence', async () => {
    const { handler, rpcCalls } = rig({
      remove: () => ({
        data: null,
        error: { statusCode: '404', message: 'Object not found' },
      }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(200);
    expect(
      rpcCalls.some((call) => call.name === 'finalize_media_cleanup'),
    ).toBe(true);
  });

  it('never deletes through the user client or recreates objects', async () => {
    const { handler, userStorageCalls } = rig();
    await handler(makeRequest());
    expect(userStorageCalls).toHaveLength(0);
  });
});

describe('cleanup-media failure and retry semantics', () => {
  it.each([
    ['timeout', { message: 'upstream timeout', status: 504 }],
    ['server error', { message: 'storage internal error', status: 500 }],
    ['ambiguous not-found without NoSuchKey', { statusCode: '404', message: 'bucket missing' }],
    ['network error', { message: 'fetch failed' }],
  ])('keeps the lease and checkpoints nothing on %s', async (_case, error) => {
    const { handler, rpcCalls, state } = rig({
      remove: () => ({ data: null, error }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(503);
    expect((await bodyOf(response)).outcome).toBe('retry_required');
    expect(state.recordCount).toBe(0);
    expect(state.failCount).toBe(0);
    expect(rpcCalls.map((call) => call.name)).toEqual(['claim_media_cleanup']);
  });

  it('releases the lease only for definitive credential denials', async () => {
    const { handler, rpcCalls, state } = rig({
      remove: () => ({ data: null, error: { status: 403, message: 'Access denied' } }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(500);
    expect((await bodyOf(response)).outcome).toBe('failed');
    expect(state.recordCount).toBe(0);
    expect(state.failCount).toBe(1);
    expect(rpcCalls.at(-1)?.name).toBe('fail_media_cleanup');
    expect(rpcCalls.at(-1)?.args).toMatchObject({
      p_media_asset_id: MEDIA_ID,
      p_cleanup_token: TOKEN,
      p_actor_user_id: 'owner-id',
      p_clear_lease: true,
    });
  });

  it('preserves the first checkpoint and resumes after a partial failure', async () => {
    const first = rig({
      claim: () =>
        ok([claimRow({ staging_object_path: STAGING_PATH, public_object_path: PUBLIC_PATH })]),
      remove: (bucket) =>
        bucket === 'portfolio-staging'
          ? { data: { message: 'Successfully deleted' }, error: null }
          : { data: null, error: { message: 'upstream timeout', status: 504 } },
    });
    const firstResponse = await first.handler(makeRequest());
    expect(firstResponse.status).toBe(503);
    expect(first.state.recordCount).toBe(1);
    expect(first.state.failCount).toBe(0);
    expect(first.rpcCalls.map((call) => call.name)).not.toContain(
      'finalize_media_cleanup',
    );

    const retry = rig({
      claim: () =>
        ok([
          claimRow({
            staging_object_path: STAGING_PATH,
            public_object_path: PUBLIC_PATH,
            cleanup_token: '22222222-2222-4222-8222-222222222222',
          }),
        ]),
      remove: (bucket) =>
        bucket === 'portfolio-staging'
          ? NO_SUCH_KEY
          : { data: { message: 'Successfully deleted' }, error: null },
    });
    const retryResponse = await retry.handler(makeRequest());
    expect(retryResponse.status).toBe(200);
    expect((await bodyOf(retryResponse)).outcome).toBe('cleanup_complete');
    expect(retry.state.recordCount).toBe(2);
    expect(retry.rpcCalls.map((call) => call.name).at(-1)).toBe(
      'finalize_media_cleanup',
    );
  });

  it('keeps the lease when a checkpoint write fails', async () => {
    const { handler, rpcCalls, state } = rig({
      record: () => ({ data: null, error: { message: 'checkpoint write failed' } }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(503);
    expect((await bodyOf(response)).outcome).toBe('retry_required');
    expect(state.failCount).toBe(0);
    expect(rpcCalls.map((call) => call.name)).toEqual([
      'claim_media_cleanup',
      'record_media_object_cleanup',
    ]);
  });

  it('maps a stale token during checkpointing to a conflict', async () => {
    const { handler, rpcCalls } = rig({
      record: () => ({ data: null, error: { code: '40001' } }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(409);
    expect((await bodyOf(response)).outcome).toBe('reservation_expired');
    expect(rpcCalls.map((call) => call.name)).not.toContain('finalize_media_cleanup');
  });

  it.each([
    ['generic failure', { message: 'finalize failed' }, 503, 'retry_required'],
    ['stale reservation', { code: '40001' }, 409, 'reservation_expired'],
    ['incomplete cleanup', { code: '23514' }, 409, 'cleanup_incomplete'],
  ])(
    'maps a finalization %s without leaking details',
    async (_case, error, status, outcome) => {
      const { handler } = rig({ finalize: () => ({ data: null, error }) });
      const response = await handler(makeRequest());
      expect(response.status).toBe(status);
      expect((await bodyOf(response)).outcome).toBe(outcome);
    },
  );

  it('reports retryable when finalization returns an unexpected status', async () => {
    const { handler } = rig({
      finalize: () => ok([{ media_asset_id: MEDIA_ID, status: 'pending_deletion' }]),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(503);
    expect((await bodyOf(response)).outcome).toBe('retry_required');
  });
});

describe('cleanup-media response hygiene', () => {
  it('never returns paths, tokens, bucket names, or raw errors on any path', async () => {
    const scenarios = [
      rig(),
      rig({ claim: () => ({ data: null, error: { message: 'raw sql failure' } }) }),
      rig({ remove: () => NO_SUCH_KEY }),
      rig({ remove: () => ({ data: null, error: { message: 'upstream timeout', status: 504 } }) }),
      rig({ finalize: () => ({ data: null, error: { message: 'raw finalize failure' } }) }),
    ];

    for (const scenario of scenarios) {
      const response = await scenario.handler(makeRequest());
      const text = await response.text();
      expect(text).not.toContain(STAGING_PATH);
      expect(text).not.toContain(PUBLIC_PATH);
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain('portfolio-staging');
      expect(text).not.toContain('portfolio-public');
      expect(text).not.toContain('NoSuchKey');
      expect(text).not.toMatch(/raw sql|raw finalize|upstream timeout|media_assets/i);
      const parsed = JSON.parse(text) as Record<string, unknown>;
      expect(Object.keys(parsed).sort()).toEqual(['message', 'outcome']);
    }
  });

  it('emits no console output for failures or success', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await rig().handler(makeRequest());
    await rig({
      remove: () => ({ data: null, error: { message: 'upstream timeout', status: 504 } }),
    }).handler(makeRequest());
    await rig({ admin: 'none' }).handler(makeRequest());

    expect(spy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
  });
});
