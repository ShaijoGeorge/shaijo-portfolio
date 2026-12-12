// M9.3 trusted media deletion request. The browser never touches Storage or the
// cleanup lease: this handler only asks the hardened database RPC to mark an
// unreferenced asset as pending deletion.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type ErrorLike = { message?: string; code?: string; statusCode?: number | string };
type AdminRow = { user_id: string };
type RpcRow = { status: string };

export interface Client {
  auth: {
    getUser(jwt: string): Promise<{
      data: { user: { id: string } | null };
      error: ErrorLike | null;
    }>;
  };
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        maybeSingle(): Promise<{ data: AdminRow | null; error: ErrorLike | null }>;
      };
    };
  };
  rpc(name: string, args: Record<string, unknown>): Promise<{
    data: unknown;
    error: ErrorLike | null;
  }>;
}

export type CreateClient = (url: string, key: string, options?: unknown) => Client;

export type DeletionRequestOutcome =
  | 'deletion_requested'
  | 'not_eligible'
  | 'not_found'
  | 'failed';

export type DeletionRequestResult = {
  outcome: DeletionRequestOutcome;
  message: string;
};

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5174',
  'http://127.0.0.1:5174',
] as const;

function parseAllowedOrigins(raw: string | undefined): readonly string[] {
  return !raw || raw.trim().length === 0
    ? DEFAULT_ALLOWED_ORIGINS
    : raw
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0 && origin !== '*');
}

function buildCorsHeaders(
  origin: string | null,
  allowed: readonly string[],
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function safe(
  result: DeletionRequestResult,
  status = 200,
  corsHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(result), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function first<T>(data: unknown): T | null {
  if (Array.isArray(data)) {
    return (data[0] as T | undefined) ?? null;
  }
  return data && typeof data === 'object' ? (data as T) : null;
}

function rpcFailure(error: ErrorLike): { status: number; result: DeletionRequestResult } {
  const code = error.code ?? '';
  if (code === 'P0002') {
    return {
      status: 404,
      result: { outcome: 'not_found', message: 'Media asset not found.' },
    };
  }
  if (code === '23514') {
    return {
      status: 409,
      result: {
        outcome: 'not_eligible',
        message: 'This media asset cannot be requested for deletion.',
      },
    };
  }
  return {
    status: 500,
    result: { outcome: 'failed', message: 'Deletion could not be requested.' },
  };
}

export function createRequestMediaDeletionHandler(deps: {
  createClient: CreateClient;
  getEnv: (name: string) => string | undefined;
}) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('Origin');
    const corsHeaders = buildCorsHeaders(
      origin,
      parseAllowedOrigins(deps.getEnv('CMS_ALLOWED_ORIGINS')),
    );

    if (origin && !corsHeaders['Access-Control-Allow-Origin']) {
      return safe(
        { outcome: 'failed', message: 'Origin not allowed.' },
        403,
        corsHeaders,
      );
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return safe({ outcome: 'failed', message: 'Method not allowed.' }, 405, corsHeaders);
    }

    const url = deps.getEnv('SUPABASE_URL')?.trim();
    const anon = deps.getEnv('SUPABASE_ANON_KEY')?.trim();
    const service = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY')?.trim();
    if (!url || !anon || !service) {
      return safe(
        { outcome: 'failed', message: 'Deletion service is unavailable.' },
        500,
        corsHeaders,
      );
    }

    const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!token) {
      return safe(
        { outcome: 'failed', message: 'Authentication required.' },
        401,
        corsHeaders,
      );
    }

    const userClient = deps.createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const serviceClient = deps.createClient(url, service, {});

    const user = await userClient.auth.getUser(token);
    if (user.error || !user.data.user) {
      return safe(
        { outcome: 'failed', message: 'Authentication failed.' },
        401,
        corsHeaders,
      );
    }
    const actor = user.data.user.id;

    const admin = await serviceClient
      .from('portfolio_admins')
      .select('user_id')
      .eq('user_id', actor)
      .maybeSingle();
    if (admin.error) {
      return safe(
        { outcome: 'failed', message: 'Authorization service is unavailable.' },
        500,
        corsHeaders,
      );
    }
    if (!admin.data) {
      return safe(
        { outcome: 'failed', message: 'Owner authorization required.' },
        403,
        corsHeaders,
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return safe(
        { outcome: 'failed', message: 'A media asset ID is required.' },
        400,
        corsHeaders,
      );
    }

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body as object).length !== 1 ||
      typeof (body as { mediaAssetId?: unknown }).mediaAssetId !== 'string' ||
      !UUID.test((body as { mediaAssetId: string }).mediaAssetId)
    ) {
      return safe(
        { outcome: 'failed', message: 'A valid media asset ID is required.' },
        400,
        corsHeaders,
      );
    }

    const mediaAssetId = (body as { mediaAssetId: string }).mediaAssetId;
    const deletion = await serviceClient.rpc('delete_unused_media', {
      p_media_asset_id: mediaAssetId,
      p_actor_user_id: actor,
    });

    if (deletion.error) {
      const failure = rpcFailure(deletion.error);
      return safe(failure.result, failure.status, corsHeaders);
    }

    const row = first<RpcRow>(deletion.data);
    if (!row || row.status !== 'pending_deletion') {
      return safe(
        { outcome: 'failed', message: 'Deletion could not be requested.' },
        500,
        corsHeaders,
      );
    }

    return safe(
      {
        outcome: 'deletion_requested',
        message: 'Media deletion requested. Physical cleanup is pending.',
      },
      200,
      corsHeaders,
    );
  };
}
