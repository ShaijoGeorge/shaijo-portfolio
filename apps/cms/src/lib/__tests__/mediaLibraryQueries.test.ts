import { describe, expect, it } from 'vitest';
import { createMockSupabaseHarness } from '../../test/mockSupabaseClient';
import {
  fetchMediaLibrary,
  MEDIA_LIBRARY_SELECT_COLUMNS,
  MEDIA_REFERENCE_SELECT_COLUMNS,
  registerStagedMedia,
  updateStagedMediaMetadata,
} from '../mediaLibraryQueries';

describe('mediaLibraryQueries', () => {
  it('selects only safe media columns and never selects private paths, checksums, or wildcards', async () => {
    expect(MEDIA_LIBRARY_SELECT_COLUMNS).not.toMatch(/\*|staging_object_path|public_object_path|checksum_sha256/);
    const harness = createMockSupabaseHarness({ onTableQuery: () => ({ data: [], error: null, count: 0 }) });
    const result = await fetchMediaLibrary(harness.client);
    expect(result.ok).toBe(true);
    expect(harness.spies.select).toHaveBeenCalledWith(MEDIA_LIBRARY_SELECT_COLUMNS, { count: 'exact' });
  });

  it('uses the exact staged registration RPC arguments and leaves dimensions/checksum untrusted', async () => {
    const harness = createMockSupabaseHarness({
      onRpc: (name) => name === 'register_staged_media'
        ? { data: [{ id: 'm1', status: 'staged', original_filename: 'cover.png', mime_type: 'image/png', byte_size: 12, width: null, height: null, default_alt_text: null, caption: null, created_at: '2026-12-11T00:00:00Z' }], error: null }
        : { data: [{ id: 'm1', status: 'staged', original_filename: 'renamed.png', default_alt_text: 'Alt', caption: null }], error: null },
    });
    await registerStagedMedia(harness.client, { originalFilename: 'cover.png', mimeType: 'image/png', byteSize: 12, stagingObjectPath: 'uploads/123e4567-e89b-42d3-a456-426614174000.png', defaultAltText: null, caption: null });
    expect(harness.spies.rpc).toHaveBeenCalledWith('register_staged_media', expect.objectContaining({ p_width: null, p_height: null, p_checksum_sha256: null }));
    await updateStagedMediaMetadata(harness.client, { mediaAssetId: 'm1', originalFilename: 'renamed.png', defaultAltText: 'Alt', caption: null });
    expect(harness.spies.rpc).toHaveBeenLastCalledWith('update_staged_media_metadata', { p_media_asset_id: 'm1', p_default_alt_text: 'Alt', p_caption: null, p_original_filename: 'renamed.png' });
  });

  it('returns classified query failures instead of an empty successful library', async () => {
    const harness = createMockSupabaseHarness({
      onTableQuery: () => ({ data: null, error: { message: 'Failed to fetch' }, count: null }),
    });
    const result = await fetchMediaLibrary(harness.client);
    expect(result).toMatchObject({ ok: false, error: { kind: 'network_error' } });
  });

  it('derives reference eligibility from content_revision_media across every revision', async () => {
    const requests: Array<{ table: string; columns: string }> = [];
    const harness = createMockSupabaseHarness({
      onTableQuery: (request) => {
        requests.push({ table: request.table, columns: request.columns });
        if (request.table === 'media_assets') {
          return {
            data: [
              { id: 'asset-1', status: 'public' },
              { id: 'asset-2', status: 'staged' },
            ],
            error: null,
            count: 2,
          };
        }
        if (request.table === 'content_revision_media') {
          return { data: [{ media_asset_id: 'asset-1' }, { media_asset_id: 'asset-1' }], error: null, count: 2 };
        }
        return { data: [], error: null, count: 0 };
      },
    });

    const result = await fetchMediaLibrary(harness.client);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect([...result.referencedAssetIds]).toEqual(['asset-1']);
    expect(requests).toEqual([
      { table: 'media_assets', columns: MEDIA_LIBRARY_SELECT_COLUMNS },
      { table: 'content_revision_media', columns: MEDIA_REFERENCE_SELECT_COLUMNS },
    ]);
  });

  it('withholds deletion eligibility when the reference query fails', async () => {
    const harness = createMockSupabaseHarness({
      onTableQuery: (request) =>
        request.table === 'media_assets'
          ? { data: [{ id: 'asset-1', status: 'public' }], error: null, count: 1 }
          : { data: null, error: { message: 'permission denied' }, count: null },
    });

    const result = await fetchMediaLibrary(harness.client);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toMatch(/reference eligibility could not be verified/i);
  });
});
