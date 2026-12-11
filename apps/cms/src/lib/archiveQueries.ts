/**
 * Archive and restore RPC wrappers for M8.5.
 *
 * Both operations call owner-only Postgres RPCs that require an authenticated
 * allowlisted portfolio admin session. They never physically delete content,
 * revisions, or relationships.
 *
 * archive_content_item:
 *   - Sets archived_at and published_is_enabled = false (removes from public snapshot).
 *   - Preserves published_revision_id, published_slug, published_at for restoration.
 *   - Preserves draft_revision_id and all draft state unchanged.
 *   - Writes content_archived audit event with full prior publication state.
 *
 * restore_content_item:
 *   - Clears archived_at only; all draft and published pointers preserved exactly.
 *   - Item remains unpublished (published_is_enabled = false) until owner explicitly re-enables.
 *   - Writes content_restored audit event.
 */

import type { CmsSupabaseClient } from './supabaseClient';

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export interface ArchiveContentItemSuccessRow {
  readonly content_item_id: string;
  readonly archived_at: string;
}

export interface RestoreContentItemSuccessRow {
  readonly content_item_id: string;
  readonly restored_at: string;
  readonly slug_cleared: boolean;
}

export type ArchiveRestoreErrorKind =
  | 'already_archived'
  | 'not_archived'
  | 'not_found'
  | 'auth_invalid'
  | 'restore_conflict'
  | 'query_error'
  | 'network_error';

export interface ArchiveRestoreError {
  readonly kind: ArchiveRestoreErrorKind;
  readonly message: string;
}

export type ArchiveContentItemResult =
  | { readonly ok: true; readonly data: ArchiveContentItemSuccessRow }
  | { readonly ok: false; readonly error: ArchiveRestoreError };

export type RestoreContentItemResult =
  | { readonly ok: true; readonly data: RestoreContentItemSuccessRow }
  | { readonly ok: false; readonly error: ArchiveRestoreError };

// ---------------------------------------------------------------------------
// Error classification
// ---------------------------------------------------------------------------

function classifyArchiveRestoreRpcError(error: unknown): ArchiveRestoreError {
  if (error instanceof Error) {
    const msg = error.message;
    if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
      return { kind: 'network_error', message: msg };
    }
    return { kind: 'query_error', message: msg };
  }

  if (typeof error === 'object' && error !== null) {
    const record = error as { code?: unknown; message?: unknown; status?: unknown };
    const code = typeof record.code === 'string' ? record.code : '';
    const message =
      typeof record.message === 'string' && record.message.trim().length > 0
        ? record.message
        : 'Archive/restore operation failed.';
    const status = typeof record.status === 'number' ? record.status : undefined;

    if (status === 401 || status === 403 || code === '42501') {
      return { kind: 'auth_invalid', message };
    }
    if (code === 'P0002' || message.toLowerCase().includes('not found')) {
      return { kind: 'not_found', message };
    }
    if (code === '23505' || message.toLowerCase().includes('cannot restore content item')) {
      return { kind: 'restore_conflict', message };
    }
    if (code === '23514') {
      // Distinguish the specific constraint violations the RPCs raise.
      const lc = message.toLowerCase();
      if (lc.includes('already archived')) {
        return { kind: 'already_archived', message };
      }
      if (lc.includes('not archived')) {
        return { kind: 'not_archived', message };
      }
      return { kind: 'query_error', message };
    }
    return { kind: 'query_error', message };
  }

  return { kind: 'query_error', message: 'Archive/restore operation failed.' };
}

// ---------------------------------------------------------------------------
// archive_content_item
// ---------------------------------------------------------------------------

export async function archiveContentItem(
  client: CmsSupabaseClient,
  contentItemId: string,
): Promise<ArchiveContentItemResult> {
  try {
    const { data, error } = await client.rpc('archive_content_item', {
      p_content_item_id: contentItemId,
    });

    if (error) {
      return { ok: false, error: classifyArchiveRestoreRpcError(error) };
    }

    const row = Array.isArray(data)
      ? (data[0] as ArchiveContentItemSuccessRow | undefined)
      : (data as ArchiveContentItemSuccessRow | null);

    if (!row || typeof row.content_item_id !== 'string' || typeof row.archived_at !== 'string') {
      return {
        ok: false,
        error: {
          kind: 'query_error',
          message: 'Archive RPC returned an unexpected empty response.',
        },
      };
    }

    return { ok: true, data: row };
  } catch (err) {
    return { ok: false, error: classifyArchiveRestoreRpcError(err) };
  }
}

// ---------------------------------------------------------------------------
// restore_content_item
// ---------------------------------------------------------------------------

export async function restoreContentItem(
  client: CmsSupabaseClient,
  contentItemId: string,
): Promise<RestoreContentItemResult> {
  try {
    const { data, error } = await client.rpc('restore_content_item', {
      p_content_item_id: contentItemId,
    });

    if (error) {
      return { ok: false, error: classifyArchiveRestoreRpcError(error) };
    }

    const row = Array.isArray(data)
      ? (data[0] as RestoreContentItemSuccessRow | undefined)
      : (data as RestoreContentItemSuccessRow | null);

    if (!row || typeof row.content_item_id !== 'string' || typeof row.restored_at !== 'string') {
      return {
        ok: false,
        error: {
          kind: 'query_error',
          message: 'Restore RPC returned an unexpected empty response.',
        },
      };
    }

    return { ok: true, data: row };
  } catch (err) {
    return { ok: false, error: classifyArchiveRestoreRpcError(err) };
  }
}
