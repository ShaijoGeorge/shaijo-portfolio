import type { CmsDashboardQueryError } from './cmsQueries';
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
  parseEducationRevisionPayload,
  sortEducationEntries,
  type CmsEducationListEntry,
} from './educationManagement';
import { classifyContentItem } from './statusSummary';
import type { CmsSupabaseClient } from './supabaseClient';

export type CmsEducationListResult =
  | {
      readonly ok: true;
      readonly entries: readonly CmsEducationListEntry[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export type CmsEducationRevisionsResult =
  | {
      readonly ok: true;
      readonly revisions: readonly CmsContentRevisionRow[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export interface EducationEditorBundle {
  readonly educationItem: CmsContentItemRow | null;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly loadedAt: string;
}

export type FetchEducationEditorBundleResult =
  | { readonly ok: true; readonly data: EducationEditorBundle }
  | {
      readonly ok: false;
      readonly error: CmsDashboardQueryError;
      readonly notFound?: boolean;
    };

export interface SaveEducationDraftInput {
  readonly contentItemId: string | null;
  readonly expectedDraftRevisionId: string | null;
  readonly payload: Record<string, unknown>;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
}

function buildEducationListEntry(
  item: CmsContentItemRow,
  revisionsById: ReadonlyMap<string, CmsContentRevisionRow>,
): CmsEducationListEntry {
  const draftRevision = item.draft_revision_id
    ? revisionsById.get(item.draft_revision_id) ?? null
    : null;
  const publishedRevision = item.published_revision_id
    ? revisionsById.get(item.published_revision_id) ?? null
    : null;

  const draftInspection = draftRevision
    ? parseEducationRevisionPayload(draftRevision, {
        itemId: item.id,
        sortOrder: item.draft_sort_order ?? item.published_sort_order,
      })
    : null;
  const publishedInspection = publishedRevision
    ? parseEducationRevisionPayload(publishedRevision, {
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
    displayDegree:
      draftInspection?.degree ??
      publishedInspection?.degree ??
      `Untitled Education (${item.id.slice(0, 8)}…)`,
    displayInstitution:
      draftInspection?.institution ?? publishedInspection?.institution ?? null,
    displayPeriodLabel:
      draftInspection?.periodLabel ?? publishedInspection?.periodLabel ?? null,
    displayLocation: draftInspection?.location ?? publishedInspection?.location ?? null,
    effectiveSortOrder: item.draft_sort_order ?? item.published_sort_order ?? 0,
    lastModifiedAt: item.updated_at,
  };
}

export async function fetchCmsEducationList(
  client: CmsSupabaseClient,
): Promise<CmsEducationListResult> {
  const result = await fetchContentItemsWithActiveRevisions(
    client,
    'education',
    'Education items',
  );
  if (!result.ok) {
    return result;
  }

  const entries = sortEducationEntries(
    result.items.map((item) => buildEducationListEntry(item, result.revisionsById)),
    'display_order',
  );

  return {
    ok: true,
    entries,
    loadedAt: result.loadedAt,
  };
}

export async function fetchCmsEducationRevisions(
  client: CmsSupabaseClient,
  educationItemId: string,
): Promise<CmsEducationRevisionsResult> {
  return await fetchContentItemRevisionsHistory(
    client,
    educationItemId,
    'Education revisions',
  );
}

export async function fetchEducationEditorBundle(
  client: CmsSupabaseClient,
  educationId: string | null,
): Promise<FetchEducationEditorBundleResult> {
  if (!educationId) {
    return {
      ok: true,
      data: {
        educationItem: null,
        draftRevision: null,
        publishedRevision: null,
        loadedAt: new Date().toISOString(),
      },
    };
  }

  const res = await fetchSingleContentItemWithRevisions(
    client,
    educationId,
    'education',
  );
  if (!res.ok) {
    return res;
  }

  return {
    ok: true,
    data: {
      educationItem: res.item,
      draftRevision: res.draftRevision,
      publishedRevision: res.publishedRevision,
      loadedAt: res.loadedAt,
    },
  };
}

export async function saveEducationDraft(
  client: CmsSupabaseClient,
  input: SaveEducationDraftInput,
): Promise<SaveContentDraftResult> {
  return await saveContentDraftChecked(client, {
    contentItemId: input.contentItemId,
    expectedDraftRevisionId: input.expectedDraftRevisionId,
    contentType: 'education',
    payload: input.payload,
    draftSlug: null,
    draftSortOrder: input.draftSortOrder,
    draftIsEnabled: input.draftIsEnabled,
  });
}
