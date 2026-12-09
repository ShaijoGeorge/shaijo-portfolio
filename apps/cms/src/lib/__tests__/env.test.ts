// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseCmsEnv } from '../env';

function buildJwtWithRole(role: string): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const payload = btoa(JSON.stringify({ iss: 'supabase-demo', role, exp: 1983812996 }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${payload}.signature-placeholder-only`;
}

const SAMPLE_ANON_JWT = buildJwtWithRole('anon');
const SAMPLE_SERVICE_JWT = buildJwtWithRole('service_role');

describe('parseCmsEnv', () => {
  it('accepts valid localhost and 127.0.0.1 HTTP configuration for local dev', () => {
    const res127 = parseCmsEnv({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321/',
      VITE_SUPABASE_ANON_KEY: SAMPLE_ANON_JWT,
    });
    expect(res127).toEqual({
      ok: true,
      config: {
        supabaseUrl: 'http://127.0.0.1:54321',
        supabaseAnonKey: SAMPLE_ANON_JWT,
      },
    });

    const resLocalhost = parseCmsEnv({
      VITE_SUPABASE_URL: 'http://localhost:54321',
      VITE_SUPABASE_ANON_KEY: 'sb_publishable_example_public_key_value',
    });
    expect(resLocalhost.ok).toBe(true);
  });

  it('accepts valid hosted HTTPS configuration', () => {
    const result = parseCmsEnv({
      VITE_SUPABASE_URL: 'https://example-project-ref.supabase.co',
      VITE_SUPABASE_ANON_KEY: SAMPLE_ANON_JWT,
    });

    expect(result).toEqual({
      ok: true,
      config: {
        supabaseUrl: 'https://example-project-ref.supabase.co',
        supabaseAnonKey: SAMPLE_ANON_JWT,
      },
    });
  });

  it('reports missing URL and key cleanly without revealing values', () => {
    const missingBoth = parseCmsEnv({});
    expect(missingBoth.ok).toBe(false);
    if (!missingBoth.ok) {
      expect(missingBoth.error.code).toBe('missing_env');
      expect(missingBoth.error.missingKeys).toEqual([
        'VITE_SUPABASE_URL',
        'VITE_SUPABASE_ANON_KEY',
      ]);
    }

    const missingKey = parseCmsEnv({ VITE_SUPABASE_URL: 'https://example.supabase.co' });
    expect(missingKey.ok).toBe(false);
    if (!missingKey.ok) {
      expect(missingKey.error.code).toBe('missing_env');
      expect(missingKey.error.missingKeys).toEqual(['VITE_SUPABASE_ANON_KEY']);
    }
  });

  it('rejects whitespace-only values', () => {
    const result = parseCmsEnv({
      VITE_SUPABASE_URL: '   ',
      VITE_SUPABASE_ANON_KEY: '   \t\n ',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('missing_env');
    }
  });

  it('rejects malformed URLs and non-local HTTP URLs', () => {
    const malformed = parseCmsEnv({
      VITE_SUPABASE_URL: 'not-a-url',
      VITE_SUPABASE_ANON_KEY: SAMPLE_ANON_JWT,
    });
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error.code).toBe('invalid_url');
    }

    const nonLocalHttp = parseCmsEnv({
      VITE_SUPABASE_URL: 'http://example-project.supabase.co',
      VITE_SUPABASE_ANON_KEY: SAMPLE_ANON_JWT,
    });
    expect(nonLocalHttp.ok).toBe(false);
    if (!nonLocalHttp.ok) {
      expect(nonLocalHttp.error.code).toBe('invalid_url');
      expect(nonLocalHttp.error.message).not.toContain('example-project');
    }

    const withQuery = parseCmsEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co?leak=1',
      VITE_SUPABASE_ANON_KEY: SAMPLE_ANON_JWT,
    });
    expect(withQuery.ok).toBe(false);
  });

  it('rejects invalid keys and never leaks key material in errors', () => {
    const shortKey = 'too-short-secret';
    const shortRes = parseCmsEnv({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: shortKey,
    });
    expect(shortRes.ok).toBe(false);
    if (!shortRes.ok) {
      expect(shortRes.error.code).toBe('invalid_key');
      expect(shortRes.error.message).not.toContain(shortKey);
    }

    const placeholderRes = parseCmsEnv({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: 'your-supabase-anon-key',
    });
    expect(placeholderRes.ok).toBe(false);
    if (!placeholderRes.ok) {
      expect(placeholderRes.error.code).toBe('invalid_key');
    }

    const malformedKey = 'not-a-valid-supabase-key-format';
    const malformedRes = parseCmsEnv({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: malformedKey,
    });
    expect(malformedRes.ok).toBe(false);
    if (!malformedRes.ok) {
      expect(malformedRes.error.code).toBe('invalid_key');
      expect(malformedRes.error.message).not.toContain(malformedKey);
    }
  });

  it('rejects service_role JWTs, sb_secret_ keys, and forbidden service_role env vars without echoing values', () => {
    const jwtRes = parseCmsEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: SAMPLE_SERVICE_JWT,
    });
    expect(jwtRes.ok).toBe(false);
    if (!jwtRes.ok) {
      expect(jwtRes.error.code).toBe('forbidden_secret_key');
      expect(jwtRes.error.message).not.toContain(SAMPLE_SERVICE_JWT);
    }

    const secretPrefixKey = 'sb_secret_super_sensitive_token_value';
    const prefixRes = parseCmsEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: secretPrefixKey,
    });
    expect(prefixRes.ok).toBe(false);
    if (!prefixRes.ok) {
      expect(prefixRes.error.code).toBe('forbidden_secret_key');
      expect(prefixRes.error.message).not.toContain(secretPrefixKey);
    }

    const forbiddenVar = parseCmsEnv({
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: SAMPLE_ANON_JWT,
      VITE_SERVICE_ROLE_KEY: 'leaked-service-key',
    });
    expect(forbiddenVar.ok).toBe(false);
    if (!forbiddenVar.ok) {
      expect(forbiddenVar.error.code).toBe('forbidden_secret_key');
      expect(forbiddenVar.error.message).not.toContain('leaked-service-key');
    }
  });
});
