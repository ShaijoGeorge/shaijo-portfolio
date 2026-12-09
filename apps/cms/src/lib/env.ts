export interface CmsSupabaseConfig {
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
}

export type CmsEnvErrorCode =
  | 'missing_env'
  | 'invalid_url'
  | 'invalid_key'
  | 'forbidden_secret_key';

export interface CmsEnvError {
  readonly code: CmsEnvErrorCode;
  readonly message: string;
  readonly missingKeys?: readonly ('VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY')[];
}

export type CmsEnvResult =
  | { readonly ok: true; readonly config: CmsSupabaseConfig }
  | { readonly ok: false; readonly error: CmsEnvError };

const FORBIDDEN_SECRET_ENV_KEYS = [
  'VITE_SERVICE_ROLE_KEY',
  'VITE_SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'VITE_SECRET_KEY',
] as const;

const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function readTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function decodeJwtPayloadObject(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return null;
  }

  const base64UrlSegment = /^[A-Za-z0-9_-]+$/;
  if (!parts.every((segment) => base64UrlSegment.test(segment))) {
    return null;
  }

  try {
    const decodeSegment = (segment: string): unknown => {
      const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      return JSON.parse(atob(padded));
    };

    const header = decodeSegment(parts[0]);
    const payload = decodeSegment(parts[1]);
    if (
      typeof header !== 'object' ||
      header === null ||
      Array.isArray(header) ||
      typeof payload !== 'object' ||
      payload === null ||
      Array.isArray(payload)
    ) {
      return null;
    }

    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Parses and validates browser-safe Supabase environment configuration for apps/cms.
 * Never logs or includes raw URLs or API keys in returned error messages.
 */
export function parseCmsEnv(
  rawEnv: Record<string, unknown> = import.meta.env as Record<string, unknown>,
): CmsEnvResult {
  for (const secretKeyName of FORBIDDEN_SECRET_ENV_KEYS) {
    if (readTrimmedString(rawEnv[secretKeyName]).length > 0) {
      return {
        ok: false,
        error: {
          code: 'forbidden_secret_key',
          message:
            'Privileged service-role or secret keys must never be configured in CMS browser variables.',
        },
      };
    }
  }

  const rawUrl = readTrimmedString(rawEnv.VITE_SUPABASE_URL);
  const rawKey = readTrimmedString(rawEnv.VITE_SUPABASE_ANON_KEY);

  const missingKeys: ('VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY')[] = [];
  if (!rawUrl) {
    missingKeys.push('VITE_SUPABASE_URL');
  }
  if (!rawKey) {
    missingKeys.push('VITE_SUPABASE_ANON_KEY');
  }

  if (missingKeys.length > 0) {
    return {
      ok: false,
      error: {
        code: 'missing_env',
        message: `Missing required CMS Supabase configuration: ${missingKeys.join(', ')}.`,
        missingKeys,
      },
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return {
      ok: false,
      error: {
        code: 'invalid_url',
        message: 'VITE_SUPABASE_URL is not a valid URL.',
      },
    };
  }

  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash) {
    return {
      ok: false,
      error: {
        code: 'invalid_url',
        message:
          'VITE_SUPABASE_URL must be an origin-only URL without credentials, query parameters, or fragments.',
      },
    };
  }

  const isHttps = parsedUrl.protocol === 'https:';
  const isLocalHttp =
    parsedUrl.protocol === 'http:' && LOCAL_HTTP_HOSTS.has(parsedUrl.hostname.toLowerCase());

  if (!isHttps && !isLocalHttp) {
    return {
      ok: false,
      error: {
        code: 'invalid_url',
        message:
          'VITE_SUPABASE_URL must use HTTPS (or HTTP only for localhost / 127.0.0.1 local development).',
      },
    };
  }

  if (/\s/.test(rawKey) || rawKey.length < 20 || rawKey === 'your-supabase-anon-key') {
    return {
      ok: false,
      error: {
        code: 'invalid_key',
        message:
          'VITE_SUPABASE_ANON_KEY must be a valid non-placeholder public Supabase anon or publishable key.',
      },
    };
  }

  if (rawKey.startsWith('sb_secret_')) {
    return {
      ok: false,
      error: {
        code: 'forbidden_secret_key',
        message:
          'Rejected privileged secret/service_role key in VITE_SUPABASE_ANON_KEY. Use only a public anon or publishable key.',
      },
    };
  }

  const isPublishableKey = /^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(rawKey);
  const jwtPayload = isPublishableKey ? null : decodeJwtPayloadObject(rawKey);

  if (!isPublishableKey && !jwtPayload) {
    return {
      ok: false,
      error: {
        code: 'invalid_key',
        message:
          'VITE_SUPABASE_ANON_KEY must be a valid public Supabase JWT or publishable key.',
      },
    };
  }

  if (jwtPayload && jwtPayload.role === 'service_role') {
    return {
      ok: false,
      error: {
        code: 'forbidden_secret_key',
        message:
          'Rejected privileged secret/service_role key in VITE_SUPABASE_ANON_KEY. Use only a public anon or publishable key.',
      },
    };
  }

  const normalizedPathname =
    parsedUrl.pathname === '/' ? '' : parsedUrl.pathname.replace(/\/+$/, '');

  return {
    ok: true,
    config: {
      supabaseUrl: `${parsedUrl.origin}${normalizedPathname}`,
      supabaseAnonKey: rawKey,
    },
  };
}
