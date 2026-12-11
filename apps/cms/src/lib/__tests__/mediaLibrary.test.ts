import { describe, expect, it } from 'vitest';
import {
  createStagingObjectPath,
  filterMediaAssets,
  isSafeMediaFilename,
  validateStagedFile,
  type CmsMediaAsset,
} from '../mediaLibrary';

const asset: CmsMediaAsset = {
  id: 'asset-1', status: 'staged', original_filename: 'Telemetry Screen.PNG', mime_type: 'image/png', byte_size: 1024,
  width: null, height: null, default_alt_text: 'Telemetry dashboard', caption: 'Internal review',
  created_at: '2026-12-11T10:00:00Z', promoted_at: null, archived_at: null, deletion_requested_at: null,
};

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
});
