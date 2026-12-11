// M9.3 trusted media cleanup. The browser never receives Storage paths, tokens,
// or uploads/deletes objects directly. This handler uses the service-role client
// exclusively on the server and treats the database cleanup RPCs as the single
// source of truth for reservations, object paths, checkpoints, and finalization.
//
// Failure policy:
//  - A Storage 2xx response means the named object is gone and may be checkpointed.
//  - A Storage `NoSuchKey`/404 "Object not found" response is authoritative proof
//    that the object is absent and may be checkpointed (delete is idempotent).
//  - Every other Storage outcome is ambiguous. The lease is preserved so a later
//    reconciler can retry, and no checkpoint is fabricated.
//  - Explicit 401/403 credential or permission denials happen before object
//    mutation, so releasing the lease is safe; we never checkpoint in that case.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type ErrorLike = {
  message?: string;
  code?: string;
  status?: number | string;
  statusCode?: number | string;
};
type AdminRow = { user_id: string };
type ClaimRow = {
  media_asset_id: string;
  status: string;
  staging_object_path: string | null;
  public_object_path: string | null;
  cleanup_token: string | null;
};
type CleanupBucket = 'portfolio-staging' | 'portfolio-public';
type WorkItem = { bucket: CleanupBucket; path: string };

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
  storage: {
    from(bucket: string): {
      remove(paths: string[]): Promise<{ data: unknown; error: ErrorLike | null }>;
    };
  };
}

export type CreateClient = (url: string, key: string, options?: unknown) => Client;

export type CleanupOutcome =
  | 'cleanup_complete'
  | 'already_deleted'
  | 'cleanup_in_progress'
  | 'not_eligible'
  | 'not_found'
  | 'reservation_expired'
  | 'cleanup_incomplete'
  | 'retry_required'
  | 'failed';

export type CleanupResult = { outcome: CleanupOutcome; message: string };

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
  result: CleanupResult,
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

// Storage-js exposes StorageApiError.code ("NoSuchKey") and status/statusCode.
// Only an explicit missing-object signal proves absence; a generic 404 is not
// treated as proof because it can also mean a missing bucket or route.
function isConfirmedMissing(error: ErrorLike): boolean {
  if (String(error.code ?? '').toLowerCase() === 'nosuchkey') {
    return true;
  }
  const statusCode = String(error.statusCode ?? '');
  return (
    statusCode === '404' &&
    /object\s+not\s+found/i.test(String(error.message ?? ''))
  );
}

// Credential/permission denials are rejected before the object is mutated, so
// releasing the reservation is safe. They are not proof of absence.
function isDefinitiveDenial(error: ErrorLike): boolean {
  const status = Number(error.status ?? error.statusCode ?? 0);
  if (status === 401 || status === 403) {
    return true;
  }
  const code = String(error.code ?? '').toLowerCase();
  return [
    'accessdenied',
    'invalidjwt',
    'invalidaccesskeyid',
    'signaturedoesnotmatch',
  ].includes(code);
}

function claimFailure(
  error: ErrorLike,
): { status: number; result: CleanupResult } {
  const code = error.code ?? '';
  if (code === 'P0002') {
    return { status: 404, result: { outcome: 'not_found', message: 'Media asset not found.' } };
  }
  if (code === '23514') {
    return {
      status: 409,
      result: {
        outcome: 'not_eligible',
        message: 'This media asset cannot be cleaned up.',
      },
    };
  }
  if (code === '40001') {
    return {
      status: 409,
      result: {
        outcome: 'reservation_expired',
        message: 'The cleanup reservation is no longer current.',
      },
    };
  }
  if (code === '42501') {
    return {
      status: 500,
      result: { outcome: 'failed', message: 'Cleanup service is unavailable.' },
    };
  }
  return {
    status: 503,
    result: {
      outcome: 'retry_required',
      message: 'Cleanup could not be started. Retry later.',
    },
  };
}

export function createCleanupMediaHandler(deps: {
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
      return safe({ outcome: 'failed', message: 'Origin not allowed.' }, 403, corsHeaders);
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
        { outcome: 'failed', message: 'Cleanup service is unavailable.' },
        500,
        corsHeaders,
      );
    }

    const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!token) {
      return safe({ outcome: 'failed', message: 'Authentication required.' }, 401, corsHeaders);
    }

    const userClient = deps.createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const serviceClient = deps.createClient(url, service, {});

    const user = await userClient.auth.getUser(token);
    if (user.error || !user.data.user) {
      return safe({ outcome: 'failed', message: 'Authentication failed.' }, 401, corsHeaders);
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

    // Best-effort lease release, only used when the failure happened before any
    // object mutation (definitive denial) or when no objects are applicable.
    const releaseLease = async (cleanupToken: string): Promise<void> => {
      try {
        await serviceClient.rpc('fail_media_cleanup', {
          p_media_asset_id: mediaAssetId,
          p_cleanup_token: cleanupToken,
          p_actor_user_id: actor,
          p_clear_lease: true,
        });
      } catch {
        // A failed release leaves the lease to expire; it is never reported.
      }
    };

    try {
      const claim = await serviceClient.rpc('claim_media_cleanup', {
        p_media_asset_id: mediaAssetId,
        p_actor_user_id: actor,
      });
      if (claim.error) {
        const failure = claimFailure(claim.error);
        return safe(failure.result, failure.status, corsHeaders);
      }

      const row = first<ClaimRow>(claim.data);
      if (!row) {
        return safe(
          { outcome: 'failed', message: 'Cleanup could not be started.' },
          500,
          corsHeaders,
        );
      }

      if (row.status === 'deleted') {
        return safe(
          { outcome: 'already_deleted', message: 'This media asset is already deleted.' },
          200,
          corsHeaders,
        );
      }

      if (row.status === 'cleanup_in_progress') {
        return safe(
          {
            outcome: 'cleanup_in_progress',
            message: 'Cleanup is already in progress. Retry later.',
          },
          409,
          corsHeaders,
        );
      }

      if (row.status !== 'claimed' || !row.cleanup_token) {
        return safe(
          { outcome: 'failed', message: 'Cleanup could not be started.' },
          500,
          corsHeaders,
        );
      }

      const cleanupToken = row.cleanup_token;

      // Authoritative work items come only from the trusted RPC response.
      const workItems: WorkItem[] = [];
      if (row.staging_object_path !== null) {
        workItems.push({ bucket: 'portfolio-staging', path: row.staging_object_path });
      }
      if (row.public_object_path !== null) {
        workItems.push({ bucket: 'portfolio-public', path: row.public_object_path });
      }

      if (workItems.length === 0) {
        await releaseLease(cleanupToken);
        return safe(
          { outcome: 'failed', message: 'Cleanup could not be started.' },
          500,
          corsHeaders,
        );
      }

      for (const item of workItems) {
        const removal = await serviceClient.storage
          .from(item.bucket)
          .remove([item.path]);

        if (removal.error && !isConfirmedMissing(removal.error)) {
          if (isDefinitiveDenial(removal.error)) {
            await releaseLease(cleanupToken);
            return safe(
              { outcome: 'failed', message: 'Cleanup service is unavailable.' },
              500,
              corsHeaders,
            );
          }
          // Ambiguous outcome: keep the lease and every persisted checkpoint.
          // Never claim the object is absent from an arbitrary Storage error.
          return safe(
            {
              outcome: 'retry_required',
              message: 'Cleanup is incomplete. Retry later.',
            },
            503,
            corsHeaders,
          );
        }

        const checkpoint = await serviceClient.rpc('record_media_object_cleanup', {
          p_media_asset_id: mediaAssetId,
          p_cleanup_token: cleanupToken,
          p_bucket: item.bucket,
          p_actor_user_id: actor,
        });

        if (checkpoint.error) {
          const code = checkpoint.error.code ?? '';
          if (code === '40001') {
            return safe(
              {
                outcome: 'reservation_expired',
                message: 'The cleanup reservation is no longer current.',
              },
              409,
              corsHeaders,
            );
          }
          if (code === '42501') {
            return safe(
              { outcome: 'failed', message: 'Cleanup service is unavailable.' },
              500,
              corsHeaders,
            );
          }
          return safe(
            {
              outcome: 'retry_required',
              message: 'Cleanup is incomplete. Retry later.',
            },
            503,
            corsHeaders,
          );
        }
      }

      const finalized = await serviceClient.rpc('finalize_media_cleanup', {
        p_media_asset_id: mediaAssetId,
        p_cleanup_token: cleanupToken,
        p_actor_user_id: actor,
      });

      if (finalized.error) {
        const code = finalized.error.code ?? '';
        if (code === '40001') {
          return safe(
            {
              outcome: 'reservation_expired',
              message: 'The cleanup reservation is no longer current.',
            },
            409,
            corsHeaders,
          );
        }
        if (code === '23514') {
          return safe(
            {
              outcome: 'cleanup_incomplete',
              message: 'Cleanup could not be completed safely.',
            },
            409,
            corsHeaders,
          );
        }
        if (code === '42501') {
          return safe(
            { outcome: 'failed', message: 'Cleanup service is unavailable.' },
            500,
            corsHeaders,
          );
        }
        return safe(
          { outcome: 'retry_required', message: 'Cleanup is incomplete. Retry later.' },
          503,
          corsHeaders,
        );
      }

      const finalizedRow = first<{ status: string }>(finalized.data);
      if (!finalizedRow || finalizedRow.status !== 'deleted') {
        return safe(
          { outcome: 'retry_required', message: 'Cleanup is incomplete. Retry later.' },
          503,
          corsHeaders,
        );
      }

      return safe(
        { outcome: 'cleanup_complete', message: 'Media cleanup completed.' },
        200,
        corsHeaders,
      );
    } catch {
      // Never surface raw Storage or database errors, even on unexpected throws.
      return safe(
        { outcome: 'failed', message: 'Cleanup service is unavailable.' },
        500,
        corsHeaders,
      );
    }
  };
}
