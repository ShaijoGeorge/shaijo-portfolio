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
  buildExperienceListEntry,
  sortExperienceEntries,
  type CmsExperienceListEntry,
} from './experienceManagement';
import type { CmsSupabaseClient } from './supabaseClient';

export type CmsExperienceListResult =
  | {
      readonly ok: true;
      readonly entries: readonly CmsExperienceListEntry[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export type CmsExperienceRevisionsResult =
  | {
      readonly ok: true;
      readonly revisions: readonly CmsContentRevisionRow[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export interface ExperienceEditorBundle {
  readonly experienceItem: CmsContentItemRow | null;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly loadedAt: string;
}

export type FetchExperienceEditorBundleResult =
  | { readonly ok: true; readonly data: ExperienceEditorBundle }
  | {
      readonly ok: false;
      readonly error: CmsDashboardQueryError;
      readonly notFound?: boolean;
    };

export interface SaveExperienceDraftInput {
  readonly contentItemId: string | null;
  readonly expectedDraftRevisionId: string | null;
  readonly payload: Record<string, unknown>;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
}

export async function fetchCmsExperienceList(
  client: CmsSupabaseClient,
): Promise<CmsExperienceListResult> {
  const result = await fetchContentItemsWithActiveRevisions(
    client,
    'experience',
    'Experience items',
  );
  if (!result.ok) {
    return result;
  }

  const entries = sortExperienceEntries(
    result.items.map((item) => buildExperienceListEntry(item, result.revisionsById)),
    'display_order',
  );

  return {
    ok: true,
    entries,
    loadedAt: result.loadedAt,
  };
}

export async function fetchCmsExperienceRevisions(
  client: CmsSupabaseClient,
  experienceItemId: string,
): Promise<CmsExperienceRevisionsResult> {
  return await fetchContentItemRevisionsHistory(
    client,
    experienceItemId,
    'Experience revisions',
  );
}

export async function fetchExperienceEditorBundle(
  client: CmsSupabaseClient,
  experienceItemId: string | null,
): Promise<FetchExperienceEditorBundleResult> {
  if (!experienceItemId) {
    return {
      ok: true,
      data: {
        experienceItem: null,
        draftRevision: null,
        publishedRevision: null,
        loadedAt: new Date().toISOString(),
      },
    };
  }

  const res = await fetchSingleContentItemWithRevisions(
    client,
    experienceItemId,
    'experience',
  );

  if (!res.ok) {
    return res;
  }

  return {
    ok: true,
    data: {
      experienceItem: res.item,
      draftRevision: res.draftRevision,
      publishedRevision: res.publishedRevision,
      loadedAt: res.loadedAt,
    },
  };
}

export async function saveExperienceDraft(
  client: CmsSupabaseClient,
  input: SaveExperienceDraftInput,
): Promise<SaveContentDraftResult> {
  return await saveContentDraftChecked(client, {
    contentItemId: input.contentItemId,
    expectedDraftRevisionId: input.expectedDraftRevisionId,
    contentType: 'experience',
    payload: input.payload,
    draftSlug: null,
    draftSortOrder: input.draftSortOrder,
    draftIsEnabled: input.draftIsEnabled,
    skillItemIds: null,
    mediaLinks: null,
  });
}
