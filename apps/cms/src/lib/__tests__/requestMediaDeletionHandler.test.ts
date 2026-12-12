import { describe, expect, it } from 'vitest';
import { createRequestMediaDeletionHandler } from '../../../../../supabase/functions/request-media-deletion/handler';

const ALLOWED_ORIGIN = 'http://localhost:5174';
const MEDIA_ID = '123e4567-e89b-42d3-a456-426614174000';
const SERVICE_KEY = 'service-key';

type ErrorLike = { message?: string; code?: string; statusCode?: number | string };
type RpcResult = { data: unknown; error: ErrorLike | null };

const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://example.test',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  CMS_ALLOWED_ORIGINS: ALLOWED_ORIGIN,
};

function rig(options: {
  user?: 'ok' | 'missing' | 'invalid';
  admin?: 'ok' | 'none' | 'error';
  rpc?: () => RpcResult;
  envMissing?: boolean;
  getEnv?: (name: string) => string | undefined;
} = {}) {
  const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];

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
      return options.rpc ? options.rpc() : { data: [{ status: 'pending_deletion' }], error: null };
    },
  };

  const handler = createRequestMediaDeletionHandler({
    createClient: ((_url: string, key: string) =>
      key === SERVICE_KEY ? serviceClient : userClient) as never,
    getEnv:
      options.getEnv ??
      ((name: string) =>
        options.envMissing
          ? undefined
          : (ENV[name] as string | undefined)),
  });

  return { handler, rpcCalls };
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
  return new Request('https://example.test/functions/v1/request-media-deletion', {
    method,
    headers,
    ...(bodyText === undefined ? {} : { body: bodyText }),
  });
}

async function bodyOf(response: Response): Promise<{ outcome: string; message: string }> {
  return (await response.json()) as { outcome: string; message: string };
}

describe('request-media-deletion CORS policy', () => {
  it('returns the established CORS headers for allowed preflight requests', async () => {
    const { handler } = rig();
    const response = await handler(makeRequest(undefined, { origin: ALLOWED_ORIGIN, method: 'OPTIONS' }));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe(
      'authorization, x-client-info, apikey, content-type',
    );
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it('rejects disallowed origins without a permissive CORS header', async () => {
    const { handler } = rig();
    const response = await handler(makeRequest(undefined, { origin: 'https://attacker.example' }));
    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it('never allows a wildcard origin, even when configured', async () => {
    const { handler } = rig({
      getEnv: (name) =>
        name === 'CMS_ALLOWED_ORIGINS' ? '*' : ENV[name],
    });
    const response = await handler(makeRequest(undefined, { origin: 'https://attacker.example' }));
    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it.each([
    ['success', () => rig(), makeRequest()],
    ['authentication failure', () => rig(), makeRequest(undefined, { auth: null })],
    ['authorization failure', () => rig({ admin: 'none' }), makeRequest()],
    ['validation failure', () => rig(), makeRequest({ wrong: MEDIA_ID })],
    ['eligibility failure', () => rig({ rpc: () => ({ data: null, error: { code: '23514' } }) }), makeRequest()],
    ['service failure', () => rig({ rpc: () => ({ data: null, error: { message: 'db exploded' } }) }), makeRequest()],
  ])('adds safe CORS headers to %s responses', async (_case, build, input) => {
    const response = await build().handler(input);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);
    expect(response.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
    expect(response.headers.get('Vary')).toBe('Origin');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('request-media-deletion authentication and authorization', () => {
  it('rejects a missing JWT before any privileged operation', async () => {
    const { handler, rpcCalls } = rig();
    const response = await handler(makeRequest(undefined, { auth: null }));
    expect(response.status).toBe(401);
    expect(rpcCalls).toHaveLength(0);
  });

  it('rejects an invalid JWT before any privileged operation', async () => {
    const { handler, rpcCalls } = rig({ user: 'invalid' });
    const response = await handler(makeRequest());
    expect(response.status).toBe(401);
    expect(rpcCalls).toHaveLength(0);
  });

  it('rejects a non-admin owner before any privileged operation', async () => {
    const { handler, rpcCalls } = rig({ admin: 'none' });
    const response = await handler(makeRequest());
    expect(response.status).toBe(403);
    expect(rpcCalls).toHaveLength(0);
    expect((await bodyOf(response)).message).not.toMatch(/rpc|delete_unused_media|media_assets/i);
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

describe('request-media-deletion request validation', () => {
  it.each([
    ['malformed UUID', { mediaAssetId: 'not-a-uuid' }],
    ['non-versioned UUID', { mediaAssetId: '123e4567-e89b-02d3-a456-426614174000' }],
    ['unexpected body property', { mediaAssetId: MEDIA_ID, extra: true }],
    ['missing property', {}],
    ['null body', null],
    ['array body', [MEDIA_ID]],
    ['non-string id', { mediaAssetId: 42 }],
  ])('rejects %s before any privileged operation', async (_case, body) => {
    const { handler, rpcCalls } = rig();
    const response = await handler(makeRequest(body));
    expect(response.status).toBe(400);
    expect(rpcCalls).toHaveLength(0);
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

describe('request-media-deletion RPC mapping', () => {
  it('requests deletion through the hardened RPC for an eligible asset', async () => {
    const { handler, rpcCalls } = rig();
    const response = await handler(makeRequest());
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({
      outcome: 'deletion_requested',
      message: 'Media deletion requested. Physical cleanup is pending.',
    });
    expect(rpcCalls).toEqual([
      {
        name: 'delete_unused_media',
        args: { p_media_asset_id: MEDIA_ID, p_actor_user_id: 'owner-id' },
      },
    ]);
  });

  it('maps an eligibility rejection to a safe conflict response', async () => {
    const { handler } = rig({
      rpc: () => ({
        data: null,
        error: {
          code: '23514',
          message: 'Cannot mark media asset while referenced by content revisions',
        },
      }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(409);
    const body = await bodyOf(response);
    expect(body.outcome).toBe('not_eligible');
    expect(JSON.stringify(body)).not.toMatch(/revision|media_asset|23514/i);
  });

  it('maps an unknown asset to a safe not-found response', async () => {
    const { handler } = rig({ rpc: () => ({ data: null, error: { code: 'P0002' } }) });
    const response = await handler(makeRequest());
    expect(response.status).toBe(404);
    expect((await bodyOf(response)).outcome).toBe('not_found');
  });

  it('maps unexpected RPC failures without leaking raw database errors', async () => {
    const { handler } = rig({
      rpc: () => ({
        data: null,
        error: {
          code: 'XX000',
          message: 'permission denied for table media_assets at line 12',
        },
      }),
    });
    const response = await handler(makeRequest());
    expect(response.status).toBe(500);
    const text = JSON.stringify(await bodyOf(response));
    expect(text).not.toMatch(/permission|media_assets|line 12|XX000/i);
  });
});
