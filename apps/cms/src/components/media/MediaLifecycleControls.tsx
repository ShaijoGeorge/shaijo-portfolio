import { Loader2, Trash2 } from 'lucide-react';
import {
  canCompleteMediaCleanup,
  getMediaDeletionBlockReason,
  isMediaCleanupInProgress,
  type CmsMediaAsset,
} from '../../lib/mediaLibrary';
import { formatActivityTimestamp } from '../../lib/statusSummary';

interface MediaLifecycleControlsProps {
  readonly asset: CmsMediaAsset;
  readonly referenced: boolean;
  readonly busy: boolean;
  readonly onRequestDeletion: () => void;
  readonly onCompleteCleanup: () => void;
}

export function MediaLifecycleControls({
  asset,
  referenced,
  busy,
  onRequestDeletion,
  onCompleteCleanup,
}: MediaLifecycleControlsProps) {
  const referenceNoteId = `media-reference-note-${asset.id}`;
  const referenceNote = referenced
    ? 'Referenced by at least one content revision across draft, published, or historical content. The server rejects deletion requests while any reference exists.'
    : 'No content revision references this asset. Reference eligibility is checked across draft, published, and historical revisions, never by published display alone.';

  if (asset.status === 'deleted') {
    return (
      <div className="mt-4 rounded-lg border border-border-light bg-surface p-3 text-xs text-ink-secondary">
        <p className="font-semibold text-ink-primary">Physical cleanup completed</p>
        <p className="mt-1">
          Deletion requested: {formatActivityTimestamp(asset.deletion_requested_at ?? '')}
        </p>
        <p className="mt-0.5">
          Tombstone completed: {formatActivityTimestamp(asset.deleted_at ?? '')}. The database row and
          audit history are retained; only Storage objects were removed.
        </p>
      </div>
    );
  }

  if (asset.status === 'pending_deletion') {
    const cleanupInProgress = isMediaCleanupInProgress(asset);
    return (
      <div className="mt-4 rounded-lg border border-border-light bg-surface p-3 text-xs text-ink-secondary">
        <p id={referenceNoteId}>{referenceNote}</p>
        <p className="mt-1">
          Deletion requested: {formatActivityTimestamp(asset.deletion_requested_at ?? '')}. Physical
          cleanup is a separate step and is not yet confirmed.
        </p>
        {cleanupInProgress ? (
          <p role="status" className="mt-2 font-medium text-amber-800">
            Cleanup in progress since {formatActivityTimestamp(asset.cleanup_started_at ?? '')}.
            Retry after the cleanup lease expires if it does not complete.
          </p>
        ) : canCompleteMediaCleanup(asset, referenced) ? (
          <button
            type="button"
            onClick={onCompleteCleanup}
            disabled={busy}
            aria-busy={busy}
            aria-describedby={referenceNoteId}
            className="mt-3 inline-flex items-center rounded-lg bg-prussian px-3 py-2 text-xs font-semibold text-ink-on-dark disabled:opacity-60"
          >
            {busy ? (
              <Loader2 aria-hidden="true" className="mr-2 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 aria-hidden="true" className="mr-2 h-3.5 w-3.5" />
            )}
            Complete cleanup for {asset.original_filename}
          </button>
        ) : (
          <p className="mt-2 font-medium text-red-700">
            Cleanup is unavailable while this asset is referenced by content.
          </p>
        )}
      </div>
    );
  }

  if (asset.status === 'promoting') {
    return (
      <p className="mt-4 text-xs leading-relaxed text-ink-secondary">
        Promotion is in progress. Deletion controls are unavailable until promotion completes or
        fails safely.
      </p>
    );
  }

  const blockReason = getMediaDeletionBlockReason(asset, referenced);

  return (
    <div className="mt-4 rounded-lg border border-border-light bg-surface p-3 text-xs text-ink-secondary">
      <p id={referenceNoteId}>{referenceNote}</p>
      {blockReason === 'referenced' ? (
        <p className="mt-2 font-medium text-red-700">
          Deletion unavailable: this asset is referenced by content.
        </p>
      ) : blockReason === 'status' ? (
        <p className="mt-2 font-medium text-ink-secondary">
          Deletion is unavailable for this lifecycle status.
        </p>
      ) : (
        <button
          type="button"
          onClick={onRequestDeletion}
          disabled={busy}
          aria-busy={busy}
          aria-describedby={referenceNoteId}
          className="mt-3 inline-flex items-center rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 aria-hidden="true" className="mr-2 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 aria-hidden="true" className="mr-2 h-3.5 w-3.5" />
          )}
          Request deletion for {asset.original_filename}
        </button>
      )}
    </div>
  );
}
