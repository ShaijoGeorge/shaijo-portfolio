import {
  classifyDashboardQueryError,
  type CmsDashboardQueryError,
} from './cmsQueries';
import {
  fetchContentItemRevisionsHistory,
  fetchContentItemsWithActiveRevisions,
  fetchSingleContentItemWithRevisions,
  saveContentDraftChecked,
  type CmsContentItemRow,
  type CmsContentRevisionRow,
  type SaveContentDraftResult,
} from './contentQueries';
import {
  parseCertificationRevisionPayload,
  sortCertificationEntries,
  type CertificationRevisionMediaLink,
  type CmsCertificationListEntry,
  type ReadOnlyCertificateMediaSummary,
} from './certificationManagement';
import { classifyContentItem } from './statusSummary';
import type { CmsSupabaseClient } from './supabaseClient';

const MEDIA_BATCH_SIZE = 100;

interface RawRevisionMediaRow {
  readonly revision_id: string;
  readonly media_asset_id: string;
  readonly usage_role: string;
  readonly sort_order: number;
  readonly alt_text_override: string | null;
}

interface RawMediaAssetMetaRow {
  readonly id: string;
  readonly status: string;
  readonly original_filename: string;
  readonly mime_type: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly staging_object_path: string | null;
  readonly public_object_path: string | null;
  readonly default_alt_text: string | null;
  readonly caption: string | null;
}

export type CmsCertificationsListResult =
  | {
      readonly ok: true;
      readonly entries: readonly CmsCertificationListEntry[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export type FetchCertificationRevisionsWithMediaResult =
  | {
      readonly ok: true;
      readonly revisions: readonly CmsContentRevisionRow[];
      readonly mediaByRevisionId: ReadonlyMap<string, readonly ReadOnlyCertificateMediaSummary[]>;
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export interface CertificationEditorBundle {
  readonly certificationItem: CmsContentItemRow | null;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftRevisionMediaLinks: readonly CertificationRevisionMediaLink[];
  readonly draftReadOnlyMedia: readonly ReadOnlyCertificateMediaSummary[];
  readonly loadedAt: string;
}

export type FetchCertificationEditorBundleResult =
  | { readonly ok: true; readonly data: CertificationEditorBundle }
  | {
      readonly ok: false;
      readonly error: CmsDashboardQueryError;
      readonly notFound?: boolean;
    };

export interface SaveCertificationDraftInput {
  readonly contentItemId: string | null;
  readonly expectedDraftRevisionId: string | null;
  readonly payload: Record<string, unknown>;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
  readonly preservedMediaLinks: readonly CertificationRevisionMediaLink[];
}

function buildCertificationListEntry(
  item: CmsContentItemRow,
  revisionsById: ReadonlyMap<string, CmsContentRevisionRow>,
): CmsCertificationListEntry {
  const draftRevision = item.draft_revision_id
    ? revisionsById.get(item.draft_revision_id) ?? null
    : null;
  const publishedRevision = item.published_revision_id
    ? revisionsById.get(item.published_revision_id) ?? null
    : null;

  const draftInspection = draftRevision
    ? parseCertificationRevisionPayload(draftRevision, {
        itemId: item.id,
        sortOrder: item.draft_sort_order ?? item.published_sort_order,
      })
    : null;
  const publishedInspection = publishedRevision
    ? parseCertificationRevisionPayload(publishedRevision, {
        itemId: item.id,
        sortOrder: item.published_sort_order ?? item.draft_sort_order,
      })
    : null;

  return {
    item,
    status: classifyContentItem(item),
    draftRevision,
    publishedRevision,
    draftInspection,
    publishedInspection,
    displayTitle:
      draftInspection?.title ??
      publishedInspection?.title ??
      `Untitled Certification (${item.id.slice(0, 8)}…)`,
    displayIssuer: draftInspection?.issuer ?? publishedInspection?.issuer ?? null,
    displayDateLabel:
      draftInspection?.displayDate ?? publishedInspection?.displayDate ?? null,
    displayFocus: draftInspection?.focus ?? publishedInspection?.focus ?? null,
    hasCredentialUrl: Boolean(
      draftInspection?.credentialUrl ?? publishedInspection?.credentialUrl,
    ),
    hasInlineMedia: Boolean(draftInspection?.inlineMedia ?? publishedInspection?.inlineMedia),
    effectiveSortOrder: item.draft_sort_order ?? item.published_sort_order ?? 0,
    lastModifiedAt: item.updated_at,
  };
}

async function fetchRevisionMediaWithAssetSummaries(
  client: CmsSupabaseClient,
  revisionIds: readonly string[],
): Promise<
  | {
      readonly ok: true;
      readonly linksByRevisionId: Map<string, CertificationRevisionMediaLink[]>;
      readonly summariesByRevisionId: Map<string, ReadOnlyCertificateMediaSummary[]>;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError }
> {
  const linksByRevisionId = new Map<string, CertificationRevisionMediaLink[]>();
  const summariesByRevisionId = new Map<string, ReadOnlyCertificateMediaSummary[]>();
  const uniqueRevIds = [...new Set(revisionIds.filter(Boolean))];

  if (uniqueRevIds.length === 0) {
    return { ok: true, linksByRevisionId, summariesByRevisionId };
  }

  try {
    const rawLinks: RawRevisionMediaRow[] = [];
    for (let i = 0; i < uniqueRevIds.length; i += MEDIA_BATCH_SIZE) {
      const batch = uniqueRevIds.slice(i, i + MEDIA_BATCH_SIZE);
      const res = await client
        .from('content_revision_media')
        .select('revision_id, media_asset_id, usage_role, sort_order, alt_text_override')
        .in('revision_id', batch)
        .order('sort_order', { ascending: true })
        .limit(batch.length * 20);

      if (res.error) {
        return { ok: false, error: classifyDashboardQueryError(res.error) };
      }
      if (Array.isArray(res.data)) {
        rawLinks.push(...(res.data as RawRevisionMediaRow[]));
      }
    }

    const assetIds = [...new Set(rawLinks.map((row) => row.media_asset_id))];
    const assetById = new Map<string, RawMediaAssetMetaRow>();

    for (let i = 0; i < assetIds.length; i += MEDIA_BATCH_SIZE) {
      const batch = assetIds.slice(i, i + MEDIA_BATCH_SIZE);
      const assetRes = await client
        .from('media_assets')
        .select(
          'id, status, original_filename, mime_type, width, height, staging_object_path, public_object_path, default_alt_text, caption',
        )
        .in('id', batch)
        .limit(batch.length);

      if (assetRes.error) {
        return { ok: false, error: classifyDashboardQueryError(assetRes.error) };
      }
      for (const row of (assetRes.data ?? []) as RawMediaAssetMetaRow[]) {
        assetById.set(row.id, row);
      }
    }

    for (const link of rawLinks) {
      const existingLinks = linksByRevisionId.get(link.revision_id) ?? [];
      existingLinks.push({
        media_asset_id: link.media_asset_id,
        usage_role: link.usage_role,
        sort_order: link.sort_order,
        alt_text_override: link.alt_text_override,
      });
      linksByRevisionId.set(link.revision_id, existingLinks);

      const asset = assetById.get(link.media_asset_id);
      const existingSummaries = summariesByRevisionId.get(link.revision_id) ?? [];
      existingSummaries.push({
        mediaAssetId: link.media_asset_id,
        usageRole: link.usage_role,
        sortOrder: link.sort_order,
        altTextOverride: link.alt_text_override,
        originalFilename: asset?.original_filename ?? null,
        mimeType: asset?.mime_type ?? null,
        status: asset?.status ?? null,
        publicObjectPath: asset?.public_object_path ?? null,
        stagingPresent: Boolean(asset?.staging_object_path),
        width: asset?.width ?? null,
        height: asset?.height ?? null,
        defaultAltText: asset?.default_alt_text ?? null,
        caption: asset?.caption ?? null,
      });
      summariesByRevisionId.set(link.revision_id, existingSummaries);
    }

    for (const list of linksByRevisionId.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order);
    }
    for (const list of summariesByRevisionId.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    }

    return { ok: true, linksByRevisionId, summariesByRevisionId };
  } catch (err) {
    return { ok: false, error: classifyDashboardQueryError(err) };
  }
}

export async function fetchCmsCertificationsList(
  client: CmsSupabaseClient,
): Promise<CmsCertificationsListResult> {
  const result = await fetchContentItemsWithActiveRevisions(
    client,
    'certification',
    'Certification items',
  );
  if (!result.ok) {
    return result;
  }

  const entries = sortCertificationEntries(
    result.items.map((item) => buildCertificationListEntry(item, result.revisionsById)),
    'display_order',
  );

  return {
    ok: true,
    entries,
    loadedAt: result.loadedAt,
  };
}

export async function fetchCmsCertificationRevisionsWithMedia(
  client: CmsSupabaseClient,
  certificationItemId: string,
): Promise<FetchCertificationRevisionsWithMediaResult> {
  const revRes = await fetchContentItemRevisionsHistory(
    client,
    certificationItemId,
    'Certification revisions',
  );
  if (!revRes.ok) {
    return revRes;
  }

  const mediaRes = await fetchRevisionMediaWithAssetSummaries(
    client,
    revRes.revisions.map((r) => r.id),
  );
  if (!mediaRes.ok) {
    return mediaRes;
  }

  return {
    ok: true,
    revisions: revRes.revisions,
    mediaByRevisionId: mediaRes.summariesByRevisionId,
    loadedAt: revRes.loadedAt,
  };
}

export async function fetchCertificationEditorBundle(
  client: CmsSupabaseClient,
  certificationId: string | null,
): Promise<FetchCertificationEditorBundleResult> {
  if (!certificationId) {
    return {
      ok: true,
      data: {
        certificationItem: null,
        draftRevision: null,
        publishedRevision: null,
        draftRevisionMediaLinks: [],
        draftReadOnlyMedia: [],
        loadedAt: new Date().toISOString(),
      },
    };
  }

  const res = await fetchSingleContentItemWithRevisions(
    client,
    certificationId,
    'certification',
  );
  if (!res.ok) {
    return res;
  }

  const draftRevIds = res.draftRevision ? [res.draftRevision.id] : [];
  const mediaRes = await fetchRevisionMediaWithAssetSummaries(client, draftRevIds);
  if (!mediaRes.ok) {
    return mediaRes;
  }

  return {
    ok: true,
    data: {
      certificationItem: res.item,
      draftRevision: res.draftRevision,
      publishedRevision: res.publishedRevision,
      draftRevisionMediaLinks: res.draftRevision
        ? mediaRes.linksByRevisionId.get(res.draftRevision.id) ?? []
        : [],
      draftReadOnlyMedia: res.draftRevision
        ? mediaRes.summariesByRevisionId.get(res.draftRevision.id) ?? []
        : [],
      loadedAt: res.loadedAt,
    },
  };
}

export async function saveCertificationDraft(
  client: CmsSupabaseClient,
  input: SaveCertificationDraftInput,
): Promise<SaveContentDraftResult> {
  return await saveContentDraftChecked(client, {
    contentItemId: input.contentItemId,
    expectedDraftRevisionId: input.expectedDraftRevisionId,
    contentType: 'certification',
    payload: input.payload,
    draftSlug: null,
    draftSortOrder: input.draftSortOrder,
    draftIsEnabled: input.draftIsEnabled,
    mediaLinks:
      input.preservedMediaLinks.length > 0 ? [...input.preservedMediaLinks] : null,
  });
}
