import {
  classifyDashboardQueryError,
  fetchAllPaginatedRows,
  type CmsDashboardQueryError,
} from './cmsQueries';
import {
  buildProjectListEntry,
  sortProjectEntries,
  type CmsProjectItemRow,
  type CmsProjectListEntry,
  type CmsProjectRevisionRow,
} from './projectManagement';
import type { CmsSupabaseClient } from './supabaseClient';

export const PROJECT_ITEMS_SELECT_COLUMNS =
  'id, content_type, draft_slug, published_slug, draft_revision_id, published_revision_id, draft_sort_order, published_sort_order, draft_is_enabled, published_is_enabled, archived_at, created_at, updated_at, published_at';

export const PROJECT_REVISIONS_SELECT_COLUMNS =
  'id, content_item_id, revision_number, schema_version, payload, created_at, created_by';

const REVISION_LOOKUP_BATCH_SIZE = 100;

export type CmsProjectsListResult =
  | {
      readonly ok: true;
      readonly entries: readonly CmsProjectListEntry[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export type CmsProjectRevisionsResult =
  | {
      readonly ok: true;
      readonly revisions: readonly CmsProjectRevisionRow[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export async function fetchCmsProjectsList(
  client: CmsSupabaseClient,
): Promise<CmsProjectsListResult> {
  try {
    const itemsResult = await fetchAllPaginatedRows<CmsProjectItemRow>(
      async (from, to) =>
        await client
          .from('content_items')
          .select(PROJECT_ITEMS_SELECT_COLUMNS, { count: 'exact' })
          .eq('content_type', 'project')
          .order('draft_sort_order', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      'Project items',
    );

    if (!itemsResult.ok) {
      return itemsResult;
    }

    const projectItems = itemsResult.rows;

    // Fetch only active draft and published revision payloads needed for listing metadata.
    const pointerIds = new Set<string>();
    for (const item of projectItems) {
      if (item.draft_revision_id) {
        pointerIds.add(item.draft_revision_id);
      }
      if (item.published_revision_id) {
        pointerIds.add(item.published_revision_id);
      }
    }

    const revisionIdList = [...pointerIds];
    const revisionsById = new Map<string, CmsProjectRevisionRow>();

    for (let offset = 0; offset < revisionIdList.length; offset += REVISION_LOOKUP_BATCH_SIZE) {
      const batch = revisionIdList.slice(offset, offset + REVISION_LOOKUP_BATCH_SIZE);
      const revResponse = await client
        .from('content_revisions')
        .select(PROJECT_REVISIONS_SELECT_COLUMNS)
        .in('id', batch)
        .order('revision_number', { ascending: false })
        .order('id', { ascending: true })
        .limit(batch.length);

      if (revResponse.error) {
        return { ok: false, error: classifyDashboardQueryError(revResponse.error) };
      }

      const revRows = (Array.isArray(revResponse.data)
        ? revResponse.data
        : []) as CmsProjectRevisionRow[];

      for (const rev of revRows) {
        revisionsById.set(rev.id, rev);
      }
    }

    const entries = sortProjectEntries(
      projectItems.map((item) => buildProjectListEntry(item, revisionsById)),
      'display_order',
    );

    return {
      ok: true,
      entries,
      loadedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyDashboardQueryError(err),
    };
  }
}

export async function fetchCmsProjectRevisions(
  client: CmsSupabaseClient,
  projectItemId: string,
): Promise<CmsProjectRevisionsResult> {
  try {
    const revisionsResult = await fetchAllPaginatedRows<CmsProjectRevisionRow>(
      async (from, to) =>
        await client
          .from('content_revisions')
          .select(PROJECT_REVISIONS_SELECT_COLUMNS, { count: 'exact' })
          .eq('content_item_id', projectItemId)
          .order('revision_number', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      'Project revisions',
    );

    if (!revisionsResult.ok) {
      return revisionsResult;
    }

    const ordered = [...revisionsResult.rows].sort(
      (a, b) => b.revision_number - a.revision_number || a.id.localeCompare(b.id),
    );

    return {
      ok: true,
      revisions: ordered,
      loadedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyDashboardQueryError(err),
    };
  }
}
