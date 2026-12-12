import { describe, expect, it } from 'vitest';
import {
  canCompleteMediaCleanup,
  createStagingObjectPath,
  filterMediaAssets,
  getMediaDeletionBlockReason,
  getMediaLifecycleLabel,
  getMediaMetadataTrustLabel,
  isMediaCleanupInProgress,
  isSafeMediaFilename,
  validateStagedFile,
  type CmsMediaAsset,
} from '../mediaLibrary';

const asset: CmsMediaAsset = {
  id: 'asset-1', status: 'staged', original_filename: 'Telemetry Screen.PNG', mime_type: 'image/png', byte_size: 1024,
  width: null, height: null, default_alt_text: 'Telemetry dashboard', caption: 'Internal review',
  created_at: '2026-12-11T10:00:00Z', promoted_at: null, archived_at: null, deletion_requested_at: null,
  cleanup_started_at: null, deleted_at: null,
};

const now = Date.parse('2026-12-11T12:00:00Z');

describe('mediaLibrary', () => {
  it('filters known lifecycle states and searches useful safe metadata case-insensitively', () => {
    expect(filterMediaAssets([asset, { ...asset, id: 'asset-2', status: 'archived', original_filename: 'resume.pdf' }], { status: 'staged', search: 'DASHBOARD' })).toEqual([asset]);
    expect(filterMediaAssets([asset], { status: 'all', search: 'asset-1' })).toEqual([asset]);
    expect(filterMediaAssets([asset], { status: 'all', search: 'missing' })).toEqual([]);
  });

  it('validates browser intake hints but does not create trusted dimensions or checksums', () => {
    expect(validateStagedFile({ name: 'cover.webp', type: 'image/webp', size: 10 })).toEqual({ ok: true, mimeType: 'image/webp' });
    expect(validateStagedFile({ name: '../cover.webp', type: 'image/webp', size: 10 }).ok).toBe(false);
    expect(validateStagedFile({ name: 'cover.gif', type: 'image/gif', size: 10 }).ok).toBe(false);
    expect(validateStagedFile({ name: 'cover.webp', type: 'image/webp', size: 10 * 1024 * 1024 + 1 }).ok).toBe(false);
  });

  it('uses an opaque UUID key instead of the browser filename', () => {
    expect(createStagingObjectPath('image/png', '123e4567-e89b-42d3-a456-426614174000')).toBe('uploads/123e4567-e89b-42d3-a456-426614174000.png');
    expect(() => createStagingObjectPath('image/png', 'not-a-uuid')).toThrow(/valid UUID/i);
    expect(isSafeMediaFilename('nested/file.png')).toBe(false);
  });

  it('allows deletion requests only for eligible statuses and unreferenced assets', () => {
    expect(getMediaDeletionBlockReason({ status: 'staged' }, false)).toBeNull();
    expect(getMediaDeletionBlockReason({ status: 'public' }, false)).toBeNull();
    expect(getMediaDeletionBlockReason({ status: 'archived' }, false)).toBeNull();
    expect(getMediaDeletionBlockReason({ status: 'staged' }, true)).toBe('referenced');
    expect(getMediaDeletionBlockReason({ status: 'promoting' }, false)).toBe('status');
    expect(getMediaDeletionBlockReason({ status: 'pending_deletion' }, false)).toBe('status');
    expect(getMediaDeletionBlockReason({ status: 'deleted' }, false)).toBe('status');
    expect(getMediaDeletionBlockReason({ status: 'unexpected' }, false)).toBe('status');
  });

  it('treats the cleanup lease as authoritative for in-progress and retry presentation', () => {
    const pending: CmsMediaAsset = {
      ...asset,
      status: 'pending_deletion',
      deletion_requested_at: '2026-12-11T11:00:00Z',
      cleanup_started_at: '2026-12-11T11:55:00Z',
    };

    expect(isMediaCleanupInProgress(pending, now)).toBe(true);
    expect(getMediaLifecycleLabel(pending, now)).toBe('Cleanup in progress');
    expect(canCompleteMediaCleanup(pending, false, now)).toBe(false);

    expect(isMediaCleanupInProgress({ ...pending, cleanup_started_at: '2026-12-11T11:40:00Z' }, now)).toBe(false);
    expect(canCompleteMediaCleanup({ ...pending, cleanup_started_at: null }, false, now)).toBe(true);
    expect(canCompleteMediaCleanup({ ...pending, cleanup_started_at: null }, true, now)).toBe(false);
    expect(getMediaLifecycleLabel({ ...pending, cleanup_started_at: null }, now)).toBe('Pending Deletion');
  });

  it('distinguishes deletion requested from completed cleanup tombstones', () => {
    expect(getMediaLifecycleLabel({ status: 'deleted', cleanup_started_at: null }, now)).toBe('Deleted');
    expect(getMediaLifecycleLabel({ status: 'pending_deletion', cleanup_started_at: null }, now)).toBe('Pending Deletion');
    expect(getMediaMetadataTrustLabel({ verified_at: '2026-12-11T10:00:00Z' })).toBe('Verified');
    expect(getMediaMetadataTrustLabel({ verified_at: null })).toBe('Reported');
  });
});
