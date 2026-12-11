import type { CmsDashboardQueryError } from './cmsQueries';
import { classifyDashboardQueryError, fetchAllPaginatedRows } from './cmsQueries';
import type { CmsMediaAsset, StagedMediaMimeType } from './mediaLibrary';
import type { CmsSupabaseClient } from './supabaseClient';

export const MEDIA_LIBRARY_SELECT_COLUMNS =
  'id, status, original_filename, mime_type, byte_size, width, height, default_alt_text, caption, created_at, promoted_at, archived_at, deletion_requested_at, verified_at';

export type MediaLibraryResult =
  | { readonly ok: true; readonly assets: readonly CmsMediaAsset[]; readonly loadedAt: string }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export interface RegisterStagedMediaInput {
  readonly originalFilename: string;
  readonly mimeType: StagedMediaMimeType;
  readonly byteSize: number;
  readonly stagingObjectPath: string;
  readonly defaultAltText: string | null;
  readonly caption: string | null;
}

export interface UpdateStagedMediaMetadataInput {
  readonly mediaAssetId: string;
  readonly originalFilename: string;
  readonly defaultAltText: string | null;
  readonly caption: string | null;
}

export async function fetchMediaLibrary(client: CmsSupabaseClient): Promise<MediaLibraryResult> {
  try {
    const result = await fetchAllPaginatedRows<CmsMediaAsset>(
      async (from, to) =>
        await client
          .from('media_assets')
          .select(MEDIA_LIBRARY_SELECT_COLUMNS, { count: 'exact' })
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      'Media assets',
    );
    if (!result.ok) {
      return result;
    }
    return { ok: true, assets: result.rows, loadedAt: new Date().toISOString() };
  } catch (error) {
    return { ok: false, error: classifyDashboardQueryError(error) };
  }
}

export async function registerStagedMedia(
  client: CmsSupabaseClient,
  input: RegisterStagedMediaInput,
): Promise<{ readonly ok: true; readonly asset: CmsMediaAsset } | { readonly ok: false; readonly error: CmsDashboardQueryError }> {
  try {
    const result = await client.rpc('register_staged_media', {
      p_original_filename: input.originalFilename,
      p_mime_type: input.mimeType,
      p_byte_size: input.byteSize,
      p_staging_object_path: input.stagingObjectPath,
      p_width: null,
      p_height: null,
      p_default_alt_text: input.defaultAltText,
      p_caption: input.caption,
      p_checksum_sha256: null,
    });
    if (result.error) {
      return { ok: false, error: classifyDashboardQueryError(result.error) };
    }
    const row = Array.isArray(result.data) ? result.data[0] : null;
    if (!row || typeof row !== 'object') {
      return { ok: false, error: classifyDashboardQueryError(null) };
    }
    const registered = row as Record<string, unknown>;
    return {
      ok: true,
      asset: {
        id: String(registered.id),
        status: String(registered.status),
        original_filename: String(registered.original_filename),
        mime_type: String(registered.mime_type),
        byte_size: Number(registered.byte_size),
        width: typeof registered.width === 'number' ? registered.width : null,
        height: typeof registered.height === 'number' ? registered.height : null,
        default_alt_text: typeof registered.default_alt_text === 'string' ? registered.default_alt_text : null,
        caption: typeof registered.caption === 'string' ? registered.caption : null,
        created_at: String(registered.created_at),
        promoted_at: null,
        archived_at: null,
        deletion_requested_at: null,
        verified_at: null,
      },
    };
  } catch (error) {
    return { ok: false, error: classifyDashboardQueryError(error) };
  }
}

export async function updateStagedMediaMetadata(
  client: CmsSupabaseClient,
  input: UpdateStagedMediaMetadataInput,
): Promise<{ readonly ok: true; readonly updated: Pick<CmsMediaAsset, 'id' | 'status' | 'original_filename' | 'default_alt_text' | 'caption'> } | { readonly ok: false; readonly error: CmsDashboardQueryError }> {
  try {
    const result = await client.rpc('update_staged_media_metadata', {
      p_media_asset_id: input.mediaAssetId,
      p_default_alt_text: input.defaultAltText,
      p_caption: input.caption,
      p_original_filename: input.originalFilename,
    });
    if (result.error) {
      return { ok: false, error: classifyDashboardQueryError(result.error) };
    }
    const row = Array.isArray(result.data) ? result.data[0] : null;
    if (!row || typeof row !== 'object') {
      return { ok: false, error: classifyDashboardQueryError(null) };
    }
    const updated = row as Record<string, unknown>;
    return {
      ok: true,
      updated: {
        id: String(updated.id),
        status: String(updated.status),
        original_filename: String(updated.original_filename),
        default_alt_text: typeof updated.default_alt_text === 'string' ? updated.default_alt_text : null,
        caption: typeof updated.caption === 'string' ? updated.caption : null,
      },
    };
  } catch (error) {
    return { ok: false, error: classifyDashboardQueryError(error) };
  }
}
