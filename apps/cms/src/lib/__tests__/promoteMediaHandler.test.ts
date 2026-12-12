import { describe, expect, it } from 'vitest';
import { createPromoteMediaHandler, inspectMedia, sha256Hex } from '../../../../../supabase/functions/promote-media/handler';

const allowedOrigin = 'http://localhost:5174';
const mediaAssetId = '123e4567-e89b-42d3-a456-426614174000';
function handlerFor(options?: { readonly user?: boolean; readonly admin?: boolean; readonly reserveError?: boolean }) {
  const client = {
    auth: { getUser: async () => ({ data: { user: options?.user === false ? null : { id: 'owner-id' } }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: options?.admin === false ? null : { user_id: 'owner-id' }, error: null }) }) }) }),
    rpc: async (name: string) => name === 'reserve_media_promotion' && options?.reserveError ? { data: null, error: { message: 'private storage failure' } } : { data: [{ status: 'public', staging_object_path: null, promotion_token: null }], error: null },
    storage: { from: () => ({ download: async () => ({ data: null, error: null }), upload: async () => ({ data: null, error: null }) }) },
  };
  return createPromoteMediaHandler({ createClient: () => client as never, getEnv: (name) => ({ SUPABASE_URL: 'https://example.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' }[name]) });
}
function request(method: string, body?: unknown, origin = allowedOrigin, authorization = 'Bearer jwt') { return new Request('https://example.test/functions/v1/promote-media', { method, headers: { Origin: origin, ...(authorization ? { Authorization: authorization, 'Content-Type': 'application/json' } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); }

describe('trusted media inspection', () => {
  it('calculates SHA-256 from actual bytes', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('rejects spoofed and PDF input fail closed', () => {
    expect(inspectMedia(new TextEncoder().encode('%PDF-1.7'))).toHaveProperty('error');
    expect(inspectMedia(new Uint8Array([1, 2, 3]))).toHaveProperty('error');
  });
  it('extracts bounded PNG dimensions only from a complete structural stream', () => {
    const bytes = new Uint8Array(45);
    bytes.set([137,80,78,71,13,10,26,10]);
    bytes.set([0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,2,0,0,0,0,0,0,0], 8);
    bytes.set([0,0,0,0,73,69,78,68,0,0,0,0], 33);
    expect(inspectMedia(bytes)).toEqual({ mime: 'image/png', width: 1, height: 1 });
  });
});

describe('promote-media CORS policy', () => {
  it('returns the established CORS headers for allowed preflight requests', async () => {
    const response = await handlerFor()(request('OPTIONS', undefined, allowedOrigin, ''));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(allowedOrigin);
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
    expect(response.headers.get('Access-Control-Allow-Headers')).toBe('authorization, x-client-info, apikey, content-type');
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it('rejects disallowed origins without a permissive CORS header', async () => {
    const response = await handlerFor()(request('OPTIONS', undefined, 'https://attacker.example', ''));
    expect(response.status).toBe(403);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it.each([
    ['successful promotion', handlerFor(), request('POST', { mediaAssetId })],
    ['authentication failure', handlerFor(), request('POST', { mediaAssetId }, allowedOrigin, '')],
    ['validation failure', handlerFor(), request('POST', { wrong: mediaAssetId })],
    ['service failure', handlerFor({ reserveError: true }), request('POST', { mediaAssetId })],
  ])('adds safe CORS headers to %s', async (_case, handler, input) => {
    const response = await handler(input);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(allowedOrigin);
    expect(response.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
    expect(response.headers.get('Vary')).toBe('Origin');
  });
});
