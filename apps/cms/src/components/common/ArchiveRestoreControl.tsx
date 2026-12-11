/**
 * ArchiveRestoreControl — M8.5
 *
 * A self-contained archive / restore toggle that:
 *  - Shows an "Archive" button for active (non-archived) items.
 *  - Shows a "Restore" button for archived items.
 *  - Requires an explicit two-step confirmation before executing.
 *  - Surfaces success and error feedback inline.
 *  - Calls `onMutated` after a successful operation so the parent can reload.
 *
 * Archive removes an item from the public portfolio (sets published_is_enabled = false,
 * archived_at = now) but preserves all revision history and published metadata for
 * potential restoration.
 *
 * Restore clears archived_at but does NOT automatically re-enable publication — the
 * owner must explicitly re-publish via the normal workflow.
 *
 * Authorization and business-rule enforcement live entirely in the database
 * RPCs (archive_content_item / restore_content_item). This component only
 * handles the UI interaction layer.
 */

import { Archive, AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { archiveContentItem, restoreContentItem } from '../../lib/archiveQueries';
import type { CmsSupabaseClient } from '../../lib/supabaseClient';

export interface ArchiveRestoreControlProps {
  readonly contentItemId: string;
  readonly isArchived: boolean;
  /** Short human-readable description shown in confirmation copy, e.g. "this project". */
  readonly itemDescription: string;
  readonly client: CmsSupabaseClient;
  /** Called after a successful archive or restore so the parent can refresh its list. */
  readonly onMutated: () => void;
  /** Called when the RPC returns an auth error so the parent can re-verify the session. */
  readonly onAuthInvalid?: () => void;
}

type ConfirmState = 'idle' | 'confirming' | 'pending' | 'success' | 'error';

export function ArchiveRestoreControl({
  contentItemId,
  isArchived,
  itemDescription,
  client,
  onMutated,
  onAuthInvalid,
}: ArchiveRestoreControlProps) {
  const [confirmState, setConfirmState] = useState<ConfirmState>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const handleInitiate = () => {
    setConfirmState('confirming');
    setErrorMessage('');
  };

  const handleCancel = () => {
    setConfirmState('idle');
    setErrorMessage('');
  };

  const handleConfirm = async () => {
    setConfirmState('pending');
    setErrorMessage('');

    const result = isArchived
      ? await restoreContentItem(client, contentItemId)
      : await archiveContentItem(client, contentItemId);

    if (!result.ok) {
      if (result.error.kind === 'auth_invalid') {
        onAuthInvalid?.();
      }
      setErrorMessage(result.error.message);
      setConfirmState('error');
      return;
    }

    setConfirmState('success');
    onMutated();
  };

  if (confirmState === 'success') {
    return (
      <p
        role="status"
        className="text-xs font-medium text-viridian"
      >
        {isArchived ? 'Restored successfully.' : 'Archived successfully.'}
      </p>
    );
  }

  if (confirmState === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
        <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
        {isArchived ? 'Restoring…' : 'Archiving…'}
      </span>
    );
  }

  if (confirmState === 'confirming') {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
        <p className="flex items-start gap-1.5 font-medium">
          <AlertTriangle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0 text-amber-600" />
          {isArchived
            ? `Restore ${itemDescription}? Its draft and published metadata will be preserved. You must explicitly re-publish to make it public again.`
            : `Archive ${itemDescription}? It will be removed from your public portfolio immediately. All revision history and published metadata are preserved for restoration.`}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className="rounded bg-amber-700 px-3 py-1 font-semibold text-white hover:bg-amber-800"
          >
            {isArchived ? 'Confirm restore' : 'Confirm archive'}
          </button>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded border border-amber-400 bg-white px-3 py-1 font-semibold text-amber-800 hover:bg-amber-50"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (confirmState === 'error') {
    return (
      <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 space-y-2">
        <p className="flex items-start gap-1.5">
          <AlertTriangle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0 text-red-600" />
          {errorMessage || 'The operation failed. Please try again.'}
        </p>
        <button
          type="button"
          onClick={handleCancel}
          className="inline-flex items-center gap-1 rounded border border-red-400 bg-white px-2.5 py-1 font-semibold text-red-800 hover:bg-red-50"
        >
          <RotateCcw aria-hidden="true" className="h-3 w-3" />
          Dismiss
        </button>
      </div>
    );
  }

  // idle
  return isArchived ? (
    <button
      type="button"
      onClick={handleInitiate}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-stone"
    >
      <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
      Restore
    </button>
  ) : (
    <button
      type="button"
      onClick={handleInitiate}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:bg-stone"
    >
      <Archive aria-hidden="true" className="h-3.5 w-3.5" />
      Archive
    </button>
  );
}
