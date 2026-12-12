import type { CmsSupabaseClient } from './supabaseClient';

export type MediaDeletionRequestOutcome =
  | 'deletion_requested'
  | 'not_eligible'
  | 'not_found'
  | 'unauthorized'
  | 'unavailable'
  | 'failed';

export type MediaCleanupOutcome =
  | 'cleanup_complete'
  | 'already_deleted'
  | 'cleanup_in_progress'
  | 'not_eligible'
  | 'not_found'
  | 'reservation_expired'
  | 'cleanup_incomplete'
  | 'retry_required'
  | 'unauthorized'
  | 'unavailable'
  | 'failed';

export type MediaActionTone = 'success' | 'info' | 'error';

export interface MediaActionResult<Outcome extends string> {
  readonly outcome: Outcome;
  readonly message: string;
  readonly tone: MediaActionTone;
}

interface FunctionPayload {
  readonly outcome: string;
  readonly message?: string;
}

interface InvocationSnapshot {
  readonly payload: FunctionPayload | null;
  readonly status: number | null;
}

const DELETION_REQUEST_OUTCOMES: readonly MediaDeletionRequestOutcome[] = [
  'deletion_requested',
  'not_eligible',
  'not_found',
  'unauthorized',
  'unavailable',
  'failed',
];

const CLEANUP_OUTCOMES: readonly MediaCleanupOutcome[] = [
  'cleanup_complete',
  'already_deleted',
  'cleanup_in_progress',
  'not_eligible',
  'not_found',
  'reservation_expired',
  'cleanup_incomplete',
  'retry_required',
  'unauthorized',
  'unavailable',
  'failed',
];

const REQUEST_MESSAGES: Readonly<Record<MediaDeletionRequestOutcome, string>> = {
  deletion_requested:
    'Deletion requested. The asset is now pending physical cleanup; storage objects are removed only by the trusted cleanup service.',
  not_eligible:
    'This asset cannot be deleted because it is still referenced by content or is not eligible for deletion.',
  not_found: 'This media asset no longer exists.',
  unauthorized:
    'Your session is not authorized to delete media. Re-verification may be required before retrying.',
  unavailable:
    'The media deletion service is unavailable. Check the local Supabase services and retry.',
  failed: 'Media deletion could not be requested. Retry later or contact an administrator.',
};

const CLEANUP_MESSAGES: Readonly<Record<MediaCleanupOutcome, string>> = {
  cleanup_complete:
    'Physical cleanup completed. The media asset remains only as a deleted tombstone.',
  already_deleted: 'Physical cleanup was already completed for this asset.',
  cleanup_in_progress:
    'Cleanup is already in progress. Retry after the current cleanup lease expires.',
  not_eligible:
    'Cleanup is blocked because the asset is still referenced or is no longer pending deletion.',
  not_found: 'This media asset no longer exists.',
  reservation_expired:
    'The cleanup reservation changed or expired. Refresh the library and retry.',
  cleanup_incomplete:
    'Cleanup could not be completed safely because a required object checkpoint is missing. Refresh the library and retry; do not re-upload or recreate the asset.',
  retry_required:
    'Cleanup is incomplete. Some objects may already be removed; refresh and retry. Do not re-upload or recreate the asset.',
  unauthorized:
    'Your session is not authorized to clean up media. Re-verification may be required before retrying.',
  unavailable:
    'The media cleanup service is unavailable. Check the local Supabase services and retry.',
  failed: 'Media cleanup could not be completed. Retry later or contact an administrator.',
};

function asFunctionPayload(value: unknown): FunctionPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const candidate = value as { outcome?: unknown; message?: unknown };
  if (typeof candidate.outcome !== 'string') {
    return null;
  }
  return {
    outcome: candidate.outcome,
    message: typeof candidate.message === 'string' ? candidate.message : undefined,
  };
}

async function readErrorPayload(error: unknown): Promise<FunctionPayload | null> {
  if (!error || typeof error !== 'object') {
    return null;
  }
  const context = (error as { context?: unknown }).context;
  if (!context || typeof context !== 'object') {
    return null;
  }
  const json = (context as { json?: unknown }).json;
  if (typeof json !== 'function') {
    return null;
  }
  try {
    return asFunctionPayload(await (json as () => Promise<unknown>).call(context));
  } catch {
    return null;
  }
}

function readErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') {
    return null;
  }
  const context = (error as { context?: unknown }).context;
  if (!context || typeof context !== 'object') {
    return null;
  }
  const status = (context as { status?: unknown }).status;
  return typeof status === 'number' ? status : null;
}

async function invokeMediaFunction(
  client: CmsSupabaseClient,
  functionName: 'request-media-deletion' | 'cleanup-media',
  mediaAssetId: string,
): Promise<InvocationSnapshot> {
  try {
    // The browser sends only the opaque media UUID. Storage and service-role
    // credentials remain exclusively in the Edge Function runtime.
    const response = await client.functions.invoke(functionName, {
      body: { mediaAssetId },
    });

    const directPayload = asFunctionPayload(response.data);
    if (directPayload) {
      return { payload: directPayload, status: 200 };
    }

    const error = response.error;
    const payload = await readErrorPayload(error);
    return { payload, status: readErrorStatus(error) };
  } catch {
    return { payload: null, status: null };
  }
}

function classifyRequestOutcome(snapshot: InvocationSnapshot): MediaDeletionRequestOutcome {
  const raw = snapshot.payload?.outcome;
  if (raw && (DELETION_REQUEST_OUTCOMES as readonly string[]).includes(raw)) {
    return raw as MediaDeletionRequestOutcome;
  }
  if (snapshot.status === 401 || snapshot.status === 403) {
    return 'unauthorized';
  }
  if (snapshot.status === 404) {
    return 'not_found';
  }
  if (snapshot.status === 409) {
    return 'not_eligible';
  }
  if (snapshot.status === null || (snapshot.status >= 500 && snapshot.status <= 599)) {
    return 'unavailable';
  }
  return 'failed';
}

function classifyCleanupOutcome(snapshot: InvocationSnapshot): MediaCleanupOutcome {
  const raw = snapshot.payload?.outcome;
  if (raw && (CLEANUP_OUTCOMES as readonly string[]).includes(raw)) {
    return raw as MediaCleanupOutcome;
  }
  if (snapshot.status === 401 || snapshot.status === 403) {
    return 'unauthorized';
  }
  if (snapshot.status === 404) {
    return 'not_found';
  }
  if (snapshot.status === 409) {
    return 'retry_required';
  }
  if (snapshot.status === null || (snapshot.status >= 500 && snapshot.status <= 599)) {
    return 'unavailable';
  }
  return 'failed';
}

export async function requestMediaDeletion(
  client: CmsSupabaseClient,
  mediaAssetId: string,
): Promise<MediaActionResult<MediaDeletionRequestOutcome>> {
  const outcome = classifyRequestOutcome(
    await invokeMediaFunction(client, 'request-media-deletion', mediaAssetId),
  );
  return {
    outcome,
    message: REQUEST_MESSAGES[outcome],
    tone: outcome === 'deletion_requested' ? 'success' : 'error',
  };
}

export async function cleanupMediaAsset(
  client: CmsSupabaseClient,
  mediaAssetId: string,
): Promise<MediaActionResult<MediaCleanupOutcome>> {
  const outcome = classifyCleanupOutcome(
    await invokeMediaFunction(client, 'cleanup-media', mediaAssetId),
  );
  return {
    outcome,
    message: CLEANUP_MESSAGES[outcome],
    tone:
      outcome === 'cleanup_complete' || outcome === 'already_deleted'
        ? 'success'
        : outcome === 'cleanup_in_progress'
          ? 'info'
          : 'error',
  };
}

export const MEDIA_DELETION_CONFIRMATION =
  'This operation is irreversible. The asset must be unreferenced; the server re-checks every content revision and rejects the request if any reference exists. Its public Storage object will be removed where applicable. CDN invalidation may take time. Browser caches, downloads, and third-party copies cannot be reliably revoked, so immediate global erasure cannot be guaranteed.';

export const MEDIA_CLEANUP_CONFIRMATION =
  'Completing cleanup is irreversible. The trusted server will remove the remaining Storage objects. CDN invalidation may take time, and browser caches, downloads, or third-party copies may still persist; immediate global erasure cannot be guaranteed.';
