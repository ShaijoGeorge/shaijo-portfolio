import { MEDIA_STATUS_LABELS, MEDIA_STATUSES, type CmsMediaStatus } from './statusSummary';

export const STAGING_BUCKET_ID = 'portfolio-staging';
export const MAX_STAGED_FILE_BYTES = 10 * 1024 * 1024;
// Mirrors the 10-minute cleanup lease enforced by claim_media_cleanup.
export const MEDIA_CLEANUP_LEASE_MS = 10 * 60 * 1000;
export const MEDIA_DELETION_STATUSES = ['staged', 'public', 'archived'] as const;
export const STAGED_MEDIA_MIME_TYPES = [
  'image/webp',
  'image/png',
  'image/jpeg',
  'application/pdf',
] as const;

export type StagedMediaMimeType = (typeof STAGED_MEDIA_MIME_TYPES)[number];
export type MediaStatusFilter = 'all' | CmsMediaStatus;

export interface CmsMediaAsset {
  readonly id: string;
  readonly status: string;
  readonly original_filename: string;
  readonly mime_type: string;
  readonly byte_size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly default_alt_text: string | null;
  readonly caption: string | null;
  readonly created_at: string;
  readonly promoted_at: string | null;
  readonly archived_at: string | null;
  readonly deletion_requested_at: string | null;
  readonly cleanup_started_at: string | null;
  readonly deleted_at: string | null;
  readonly verified_at?: string | null;
}

export interface MediaLibraryFilterState {
  readonly search: string;
  readonly status: MediaStatusFilter;
}

export const DEFAULT_MEDIA_LIBRARY_FILTERS: MediaLibraryFilterState = {
  search: '',
  status: 'all',
};

const MIME_EXTENSION: Readonly<Record<StagedMediaMimeType, string>> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/pdf': 'pdf',
};

function isSupportedMimeType(value: string): value is StagedMediaMimeType {
  return (STAGED_MEDIA_MIME_TYPES as readonly string[]).includes(value);
}

export function isSafeMediaFilename(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && !trimmed.includes('/') && !trimmed.includes('\\') && !trimmed.includes('..');
}

export function validateStagedFile(file: Pick<File, 'name' | 'type' | 'size'>):
  | { readonly ok: true; readonly mimeType: StagedMediaMimeType }
  | { readonly ok: false; readonly message: string } {
  if (!isSafeMediaFilename(file.name)) {
    return { ok: false, message: 'Choose a file with a non-empty filename that does not contain path characters.' };
  }
  if (!isSupportedMimeType(file.type)) {
    return { ok: false, message: 'Choose a WebP, PNG, JPEG, or PDF file.' };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, message: 'Choose a non-empty file.' };
  }
  if (file.size > MAX_STAGED_FILE_BYTES) {
    return { ok: false, message: 'Choose a file no larger than 10 MiB.' };
  }
  return { ok: true, mimeType: file.type };
}

export function createStagingObjectPath(mimeType: StagedMediaMimeType, uuid: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uuid)) {
    throw new Error('A valid UUID is required for the private staging object key.');
  }
  return `uploads/${uuid}.${MIME_EXTENSION[mimeType]}`;
}

export function filterMediaAssets(
  assets: readonly CmsMediaAsset[],
  filters: MediaLibraryFilterState,
): CmsMediaAsset[] {
  const query = filters.search.trim().toLocaleLowerCase();
  return assets.filter((asset) => {
    if (filters.status !== 'all' && asset.status !== filters.status) {
      return false;
    }
    if (!query) {
      return true;
    }
    return [
      asset.id,
      asset.original_filename,
      asset.mime_type,
      asset.default_alt_text ?? '',
      asset.caption ?? '',
    ]
      .join(' ')
      .toLocaleLowerCase()
      .includes(query);
  });
}

export function normalizeOptionalMediaText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isKnownMediaStatus(value: string): value is CmsMediaStatus {
  return (MEDIA_STATUSES as readonly string[]).includes(value);
}

export type MediaDeletionBlockReason = 'status' | 'referenced';

/**
 * Client-side eligibility is advisory: the service-role RPC re-checks references
 * under a row lock before accepting a deletion request. Never treat "not shown in
 * published content" as proof that an asset is unused.
 */
export function getMediaDeletionBlockReason(
  asset: Pick<CmsMediaAsset, 'status'>,
  referenced: boolean,
): MediaDeletionBlockReason | null {
  if (!(MEDIA_DELETION_STATUSES as readonly string[]).includes(asset.status)) {
    return 'status';
  }
  return referenced ? 'referenced' : null;
}

export function isMediaCleanupInProgress(
  asset: Pick<CmsMediaAsset, 'status' | 'cleanup_started_at'>,
  nowMs = Date.now(),
): boolean {
  if (asset.status !== 'pending_deletion' || !asset.cleanup_started_at) {
    return false;
  }
  const startedMs = Date.parse(asset.cleanup_started_at);
  return Number.isFinite(startedMs) && nowMs - startedMs < MEDIA_CLEANUP_LEASE_MS;
}

export function canCompleteMediaCleanup(
  asset: Pick<CmsMediaAsset, 'status' | 'cleanup_started_at'>,
  referenced: boolean,
  nowMs = Date.now(),
): boolean {
  return asset.status === 'pending_deletion' && !referenced && !isMediaCleanupInProgress(asset, nowMs);
}

export function getMediaLifecycleLabel(
  asset: Pick<CmsMediaAsset, 'status' | 'cleanup_started_at'>,
  nowMs = Date.now(),
): string {
  if (isMediaCleanupInProgress(asset, nowMs)) {
    return 'Cleanup in progress';
  }
  return isKnownMediaStatus(asset.status) ? MEDIA_STATUS_LABELS[asset.status] : 'Unknown status';
}

export function getMediaMetadataTrustLabel(asset: Pick<CmsMediaAsset, 'verified_at'>): 'Verified' | 'Reported' {
  return asset.verified_at ? 'Verified' : 'Reported';
}
