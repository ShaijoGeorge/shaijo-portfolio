import { createClient, type SupabaseClient, type SupabaseClientOptions } from '@supabase/supabase-js';
import { parseCmsEnv, type CmsEnvError, type CmsSupabaseConfig } from './env';

export type CmsSupabaseClient = SupabaseClient;

export type CmsSupabaseClientState =
  | {
      readonly ok: true;
      readonly client: CmsSupabaseClient;
      readonly config: CmsSupabaseConfig;
    }
  | {
      readonly ok: false;
      readonly error: CmsEnvError;
    };

export type CmsSupabaseClientFactory = (
  supabaseUrl: string,
  supabaseKey: string,
  options?: SupabaseClientOptions<'public'>,
) => CmsSupabaseClient;

export const CMS_SUPABASE_CLIENT_OPTIONS: SupabaseClientOptions<'public'> = {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
};

let cachedClientState: CmsSupabaseClientState | null = null;

/**
 * Pure factory that validates configuration and constructs a browser-safe Supabase client
 * without throwing when environment variables are absent or invalid.
 */
export function createCmsSupabaseClientState(
  rawEnv: Record<string, unknown> = import.meta.env as Record<string, unknown>,
  clientFactory: CmsSupabaseClientFactory = createClient,
): CmsSupabaseClientState {
  const envResult = parseCmsEnv(rawEnv);
  if (!envResult.ok) {
    return envResult;
  }

  const client = clientFactory(
    envResult.config.supabaseUrl,
    envResult.config.supabaseAnonKey,
    CMS_SUPABASE_CLIENT_OPTIONS,
  );

  return {
    ok: true,
    client,
    config: envResult.config,
  };
}

/**
 * Returns the centralised singleton client state for the CMS browser application.
 * Repeated imports and calls reuse the same underlying SupabaseClient instance.
 */
export function getCmsSupabaseClientState(): CmsSupabaseClientState {
  if (!cachedClientState) {
    cachedClientState = createCmsSupabaseClientState();
  }
  return cachedClientState;
}

/**
 * Test-only helper to clear the cached singleton between isolated Vitest runs.
 */
export function resetCmsSupabaseClientForTests(): void {
  cachedClientState = null;
}
