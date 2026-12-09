// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CMS_SUPABASE_CLIENT_OPTIONS,
  createCmsSupabaseClientState,
  getCmsSupabaseClientState,
  resetCmsSupabaseClientForTests,
  type CmsSupabaseClient,
} from '../supabaseClient';

const VALID_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.' +
  'signature-placeholder-only';

afterEach(() => {
  resetCmsSupabaseClientForTests();
  vi.unstubAllEnvs();
});

describe('supabaseClient', () => {
  it('returns recoverable error state without throwing when env configuration is missing', () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    vi.stubEnv('VITE_SERVICE_ROLE_KEY', '');
    vi.stubEnv('VITE_SUPABASE_SERVICE_ROLE_KEY', '');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    vi.stubEnv('VITE_SECRET_KEY', '');

    const state = getCmsSupabaseClientState();
    expect(state.ok).toBe(false);
    if (!state.ok) {
      expect(state.error.code).toBe('missing_env');
    }
  });

  it('constructs a browser-safe client with persistSession, autoRefreshToken, detectSessionInUrl, and pkce', () => {
    const mockClient = { auth: {} } as unknown as CmsSupabaseClient;
    const factory = vi.fn(() => mockClient);

    const state = createCmsSupabaseClientState(
      {
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
        VITE_SUPABASE_ANON_KEY: VALID_ANON_KEY,
      },
      factory,
    );

    expect(state.ok).toBe(true);
    if (state.ok) {
      expect(state.client).toBe(mockClient);
      expect(state.config).toEqual({
        supabaseUrl: 'http://127.0.0.1:54321',
        supabaseAnonKey: VALID_ANON_KEY,
      });
    }

    expect(factory).toHaveBeenCalledTimes(1);
    expect(factory).toHaveBeenCalledWith(
      'http://127.0.0.1:54321',
      VALID_ANON_KEY,
      CMS_SUPABASE_CLIENT_OPTIONS,
    );
    expect(CMS_SUPABASE_CLIENT_OPTIONS.auth).toEqual({
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    });
  });

  it('caches singleton client state across repeated calls without creating duplicate clients', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', VALID_ANON_KEY);

    const first = getCmsSupabaseClientState();
    const second = getCmsSupabaseClientState();

    expect(first.ok).toBe(true);
    expect(second).toBe(first);
    if (first.ok && second.ok) {
      expect(second.client).toBe(first.client);
    }
  });
});
