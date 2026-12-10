import type { SkillItem } from '@shaijo-portfolio/content-schema';
import {
  classifyDashboardQueryError,
  type CmsDashboardQueryError,
} from './cmsQueries';
import {
  CONTENT_REVISIONS_DETAIL_COLUMNS,
  classifyContentSaveRpcError,
  fetchContentItemRevisionsHistory,
  fetchContentItemsWithActiveRevisions,
  saveContentDraftChecked,
  type CmsContentItemRow,
  type CmsContentRevisionRow,
  type SaveContentDraftResult,
} from './contentQueries';
import {
  parseSkillCategoryRevisionPayload,
  parseSkillRevisionPayload,
  sortSkillCategoryEntries,
  sortSkillEntries,
  type CmsSkillCategoryListEntry,
  type CmsSkillCategoryMemberSummary,
  type CmsSkillListEntry,
  type SkillCategoryMembershipRow,
  type SkillCategoryRevisionSkillRow,
} from './skillsManagement';
import { classifyContentItem } from './statusSummary';
import type { CmsSupabaseClient } from './supabaseClient';

const MEMBERSHIP_BATCH_SIZE = 100;

export interface CmsSkillsWorkspaceData {
  readonly skills: readonly CmsSkillListEntry[];
  readonly categories: readonly CmsSkillCategoryListEntry[];
  readonly publishedMemberships: readonly SkillCategoryMembershipRow[];
  readonly revisionMembershipsByRevId: ReadonlyMap<string, readonly SkillCategoryRevisionSkillRow[]>;
  readonly loadedAt: string;
}

export type CmsSkillsWorkspaceResult =
  | { readonly ok: true; readonly data: CmsSkillsWorkspaceData }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export interface CmsSkillRevisionsResult {
  readonly ok: true;
  readonly revisions: readonly CmsContentRevisionRow[];
  readonly loadedAt: string;
}

export type FetchSkillRevisionsResult =
  | CmsSkillRevisionsResult
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export type FetchCategoryRevisionsWithMembersResult =
  | {
      readonly ok: true;
      readonly revisions: readonly CmsContentRevisionRow[];
      readonly revisionMembershipsByRevId: ReadonlyMap<
        string,
        readonly CmsSkillCategoryMemberSummary[]
      >;
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

export interface SkillEditorBundle {
  readonly skillItem: CmsContentItemRow | null;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly associatedCategories: readonly {
    readonly id: string;
    readonly name: string;
    readonly isPublished: boolean;
  }[];
  readonly loadedAt: string;
}

export type FetchSkillEditorBundleResult =
  | { readonly ok: true; readonly data: SkillEditorBundle }
  | {
      readonly ok: false;
      readonly error: CmsDashboardQueryError;
      readonly notFound?: boolean;
    };

export interface SkillCategoryEditorBundle {
  readonly categoryItem: CmsContentItemRow | null;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftMemberSkillIds: readonly string[];
  readonly publishedMemberSkillIds: readonly string[];
  readonly allSkills: readonly CmsSkillListEntry[];
  readonly allCategories: readonly CmsSkillCategoryListEntry[];
  readonly loadedAt: string;
}

export type FetchSkillCategoryEditorBundleResult =
  | { readonly ok: true; readonly data: SkillCategoryEditorBundle }
  | {
      readonly ok: false;
      readonly error: CmsDashboardQueryError;
      readonly notFound?: boolean;
    };

export interface SaveSkillDraftInput {
  readonly contentItemId: string | null;
  readonly expectedDraftRevisionId: string | null;
  readonly payload: Record<string, unknown>;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
}

export interface SaveSkillCategoryDraftInput {
  readonly contentItemId: string | null;
  readonly expectedDraftRevisionId: string | null;
  readonly payload: Record<string, unknown>;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
  readonly skillItemIds: readonly string[];
}

async function fetchRevisionSkillRowsByRevisionIds(
  client: CmsSupabaseClient,
  revisionIds: readonly string[],
): Promise<
  | {
      readonly ok: true;
      readonly byRevisionId: Map<string, SkillCategoryRevisionSkillRow[]>;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError }
> {
  const byRevisionId = new Map<string, SkillCategoryRevisionSkillRow[]>();
  const uniqueIds = [...new Set(revisionIds.filter(Boolean))];

  for (let offset = 0; offset < uniqueIds.length; offset += MEMBERSHIP_BATCH_SIZE) {
    const batch = uniqueIds.slice(offset, offset + MEMBERSHIP_BATCH_SIZE);
    const res = await client
      .from('skill_category_revision_skills')
      .select('category_revision_id, skill_item_id, sort_order')
      .in('category_revision_id', batch)
      .order('sort_order', { ascending: true })
      .order('skill_item_id', { ascending: true })
      .limit(batch.length * 100);

    if (res.error) {
      return { ok: false, error: classifyDashboardQueryError(res.error) };
    }

    const rows = (Array.isArray(res.data) ? res.data : []) as SkillCategoryRevisionSkillRow[];
    for (const row of rows) {
      const existing = byRevisionId.get(row.category_revision_id) ?? [];
      existing.push(row);
      byRevisionId.set(row.category_revision_id, existing);
    }
  }

  for (const list of byRevisionId.values()) {
    list.sort(
      (a, b) => a.sort_order - b.sort_order || a.skill_item_id.localeCompare(b.skill_item_id),
    );
  }

  return { ok: true, byRevisionId };
}

async function fetchPublishedSkillCategoryMemberships(
  client: CmsSupabaseClient,
): Promise<
  | { readonly ok: true; readonly rows: SkillCategoryMembershipRow[] }
  | { readonly ok: false; readonly error: CmsDashboardQueryError }
> {
  const res = await client
    .from('skill_category_memberships')
    .select('skill_item_id, category_item_id, sort_order')
    .order('sort_order', { ascending: true })
    .order('skill_item_id', { ascending: true })
    .limit(5000);

  if (res.error) {
    return { ok: false, error: classifyDashboardQueryError(res.error) };
  }

  const rows = (Array.isArray(res.data) ? res.data : []) as SkillCategoryMembershipRow[];
  rows.sort(
    (a, b) => a.sort_order - b.sort_order || a.skill_item_id.localeCompare(b.skill_item_id),
  );
  return { ok: true, rows };
}

function summarizeMemberIds(
  orderedLinks: readonly { readonly skill_item_id: string; readonly sort_order: number }[],
  skillEntryById: ReadonlyMap<string, CmsSkillListEntry>,
): {
  readonly summaries: CmsSkillCategoryMemberSummary[];
  readonly validResolvedSkills: SkillItem[];
} {
  const summaries: CmsSkillCategoryMemberSummary[] = [];
  const validResolvedSkills: SkillItem[] = [];

  for (let idx = 0; idx < orderedLinks.length; idx++) {
    const link = orderedLinks[idx];
    const skillEntry = skillEntryById.get(link.skill_item_id);
    if (!skillEntry) {
      summaries.push({
        skillId: link.skill_item_id,
        skillName: `Unknown skill (${link.skill_item_id.slice(0, 8)}…)`,
        proficiencyLabel: null,
        sortOrder: idx,
        isPublishedAndEnabled: false,
        isArchived: false,
        missing: true,
      });
      continue;
    }

    summaries.push({
      skillId: skillEntry.item.id,
      skillName: skillEntry.displayName,
      proficiencyLabel: skillEntry.displayProficiency,
      sortOrder: idx,
      isPublishedAndEnabled:
        skillEntry.item.published_revision_id !== null &&
        skillEntry.item.published_is_enabled === true &&
        skillEntry.item.archived_at === null,
      isArchived: skillEntry.item.archived_at !== null,
      missing: false,
    });

    validResolvedSkills.push({
      id: skillEntry.item.id,
      name: skillEntry.displayName,
      ...(skillEntry.displayProficiency
        ? { proficiencyLabel: skillEntry.displayProficiency }
        : {}),
      sortOrder: idx,
    });
  }

  return { summaries, validResolvedSkills };
}

export async function fetchCmsSkillsWorkspace(
  client: CmsSupabaseClient,
): Promise<CmsSkillsWorkspaceResult> {
  try {
    const [skillsRes, categoriesRes, publishedMembershipsRes] = await Promise.all([
      fetchContentItemsWithActiveRevisions(client, 'skill', 'Skills'),
      fetchContentItemsWithActiveRevisions(client, 'skill_category', 'Skill categories'),
      fetchPublishedSkillCategoryMemberships(client),
    ]);

    if (!skillsRes.ok) {
      return skillsRes;
    }
    if (!categoriesRes.ok) {
      return categoriesRes;
    }
    if (!publishedMembershipsRes.ok) {
      return publishedMembershipsRes;
    }

    const activeCategoryRevIds: string[] = [];
    for (const catItem of categoriesRes.items) {
      if (catItem.draft_revision_id) {
        activeCategoryRevIds.push(catItem.draft_revision_id);
      }
      if (catItem.published_revision_id) {
        activeCategoryRevIds.push(catItem.published_revision_id);
      }
    }

    const revSkillsRes = await fetchRevisionSkillRowsByRevisionIds(client, activeCategoryRevIds);
    if (!revSkillsRes.ok) {
      return revSkillsRes;
    }

    // Build initial skill entries before cross-linking associated category names
    const preliminarySkills: CmsSkillListEntry[] = skillsRes.items.map((item) => {
      const draftRev = item.draft_revision_id
        ? skillsRes.revisionsById.get(item.draft_revision_id) ?? null
        : null;
      const pubRev = item.published_revision_id
        ? skillsRes.revisionsById.get(item.published_revision_id) ?? null
        : null;

      const draftInspection = draftRev
        ? parseSkillRevisionPayload(draftRev, {
            itemId: item.id,
            sortOrder: item.draft_sort_order ?? item.published_sort_order,
          })
        : null;
      const publishedInspection = pubRev
        ? parseSkillRevisionPayload(pubRev, {
            itemId: item.id,
            sortOrder: item.published_sort_order ?? item.draft_sort_order,
          })
        : null;

      return {
        item,
        status: classifyContentItem(item),
        draftRevision: draftRev,
        publishedRevision: pubRev,
        draftInspection,
        publishedInspection,
        displayName:
          draftInspection?.name ??
          publishedInspection?.name ??
          `Untitled Skill (${item.id.slice(0, 8)}…)`,
        displayProficiency:
          draftInspection?.proficiencyLabel ?? publishedInspection?.proficiencyLabel ?? null,
        associatedCategoryIds: [],
        associatedCategoryNames: [],
        publishedCategoryNames: [],
        effectiveSortOrder: item.draft_sort_order ?? item.published_sort_order ?? 0,
        lastModifiedAt: item.updated_at,
      };
    });

    const skillEntryById = new Map(preliminarySkills.map((s) => [s.item.id, s]));

    // Index published skill_category_memberships per category & per skill
    const publishedLinksByCategoryId = new Map<string, SkillCategoryMembershipRow[]>();
    const publishedCategoryIdsBySkillId = new Map<string, string[]>();
    for (const row of publishedMembershipsRes.rows) {
      const catList = publishedLinksByCategoryId.get(row.category_item_id) ?? [];
      catList.push(row);
      publishedLinksByCategoryId.set(row.category_item_id, catList);

      const skCats = publishedCategoryIdsBySkillId.get(row.skill_item_id) ?? [];
      if (!skCats.includes(row.category_item_id)) {
        skCats.push(row.category_item_id);
        publishedCategoryIdsBySkillId.set(row.skill_item_id, skCats);
      }
    }

    const categories: CmsSkillCategoryListEntry[] = categoriesRes.items.map((item) => {
      const draftRev = item.draft_revision_id
        ? categoriesRes.revisionsById.get(item.draft_revision_id) ?? null
        : null;
      const pubRev = item.published_revision_id
        ? categoriesRes.revisionsById.get(item.published_revision_id) ?? null
        : null;

      const publishedRawLinks =
        (item.published_revision_id
          ? revSkillsRes.byRevisionId.get(item.published_revision_id)
          : undefined) ?? publishedLinksByCategoryId.get(item.id) ?? [];

      const draftRawLinks =
        (item.draft_revision_id
          ? revSkillsRes.byRevisionId.get(item.draft_revision_id)
          : undefined) ??
        (item.draft_revision_id === item.published_revision_id ? publishedRawLinks : []);

      const draftSummary = summarizeMemberIds(draftRawLinks, skillEntryById);
      const publishedSummary = summarizeMemberIds(publishedRawLinks, skillEntryById);

      const draftInspection = draftRev
        ? parseSkillCategoryRevisionPayload(draftRev, {
            itemId: item.id,
            sortOrder: item.draft_sort_order ?? item.published_sort_order,
            resolvedSkills: draftSummary.validResolvedSkills,
          })
        : null;
      const publishedInspection = pubRev
        ? parseSkillCategoryRevisionPayload(pubRev, {
            itemId: item.id,
            sortOrder: item.published_sort_order ?? item.draft_sort_order,
            resolvedSkills: publishedSummary.validResolvedSkills,
          })
        : null;

      return {
        item,
        status: classifyContentItem(item),
        draftRevision: draftRev,
        publishedRevision: pubRev,
        draftInspection,
        publishedInspection,
        displayName:
          draftInspection?.name ??
          publishedInspection?.name ??
          `Untitled Category (${item.id.slice(0, 8)}…)`,
        displayDescription:
          draftInspection?.description ?? publishedInspection?.description ?? null,
        draftMembers: draftSummary.summaries,
        publishedMembers: publishedSummary.summaries,
        effectiveSortOrder: item.draft_sort_order ?? item.published_sort_order ?? 0,
        lastModifiedAt: item.updated_at,
      };
    });

    const sortedCategories = sortSkillCategoryEntries(categories, 'display_order');
    const categoryNameById = new Map(sortedCategories.map((c) => [c.item.id, c.displayName]));

    const draftCategoryIdsBySkillId = new Map<string, string[]>();
    for (const cat of sortedCategories) {
      for (const member of cat.draftMembers) {
        const list = draftCategoryIdsBySkillId.get(member.skillId) ?? [];
        if (!list.includes(cat.item.id)) {
          list.push(cat.item.id);
          draftCategoryIdsBySkillId.set(member.skillId, list);
        }
      }
    }

    const enrichedSkills = sortSkillEntries(
      preliminarySkills.map((sk) => {
        const draftCatIds = draftCategoryIdsBySkillId.get(sk.item.id) ?? [];
        const pubCatIds = publishedCategoryIdsBySkillId.get(sk.item.id) ?? [];
        const allCatIds = [...new Set([...draftCatIds, ...pubCatIds])];

        return {
          ...sk,
          associatedCategoryIds: allCatIds,
          associatedCategoryNames: allCatIds.map(
            (cid) => categoryNameById.get(cid) ?? `Category (${cid.slice(0, 8)}…)`,
          ),
          publishedCategoryNames: pubCatIds.map(
            (cid) => categoryNameById.get(cid) ?? `Category (${cid.slice(0, 8)}…)`,
          ),
        };
      }),
      'display_order',
    );

    return {
      ok: true,
      data: {
        skills: enrichedSkills,
        categories: sortedCategories,
        publishedMemberships: publishedMembershipsRes.rows,
        revisionMembershipsByRevId: revSkillsRes.byRevisionId,
        loadedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return { ok: false, error: classifyDashboardQueryError(err) };
  }
}

export async function fetchCmsSkillRevisions(
  client: CmsSupabaseClient,
  skillItemId: string,
): Promise<FetchSkillRevisionsResult> {
  return await fetchContentItemRevisionsHistory(client, skillItemId, 'Skill revisions');
}

export async function fetchCmsSkillCategoryRevisionsWithMemberships(
  client: CmsSupabaseClient,
  categoryEntry: CmsSkillCategoryListEntry,
  allSkills: readonly CmsSkillListEntry[],
): Promise<FetchCategoryRevisionsWithMembersResult> {
  const revRes = await fetchContentItemRevisionsHistory(
    client,
    categoryEntry.item.id,
    'Skill category revisions',
  );
  if (!revRes.ok) {
    return revRes;
  }

  try {
    const revIds = revRes.revisions.map((r) => r.id);
    const linksRes = await fetchRevisionSkillRowsByRevisionIds(client, revIds);
    if (!linksRes.ok) {
      return linksRes;
    }

    const skillEntryById = new Map(allSkills.map((s) => [s.item.id, s]));
    const byRevId = new Map<string, CmsSkillCategoryMemberSummary[]>();

    for (const rev of revRes.revisions) {
      const explicitLinks = linksRes.byRevisionId.get(rev.id);
      if (explicitLinks && explicitLinks.length > 0) {
        byRevId.set(rev.id, summarizeMemberIds(explicitLinks, skillEntryById).summaries);
      } else if (rev.id === categoryEntry.item.published_revision_id) {
        // Fallback only for pre-M8.2 legacy published revision without backfilled rows
        byRevId.set(rev.id, [...categoryEntry.publishedMembers]);
      } else {
        byRevId.set(rev.id, []);
      }
    }

    return {
      ok: true,
      revisions: revRes.revisions,
      revisionMembershipsByRevId: byRevId,
      loadedAt: revRes.loadedAt,
    };
  } catch (err) {
    return { ok: false, error: classifyDashboardQueryError(err) };
  }
}

export async function fetchSkillEditorBundle(
  client: CmsSupabaseClient,
  skillId: string | null,
): Promise<FetchSkillEditorBundleResult> {
  const workspaceRes = await fetchCmsSkillsWorkspace(client);
  if (!workspaceRes.ok) {
    return workspaceRes;
  }

  if (!skillId) {
    return {
      ok: true,
      data: {
        skillItem: null,
        draftRevision: null,
        publishedRevision: null,
        associatedCategories: [],
        loadedAt: workspaceRes.data.loadedAt,
      },
    };
  }

  const found = workspaceRes.data.skills.find((s) => s.item.id === skillId);
  if (!found) {
    return {
      ok: false,
      notFound: true,
      error: {
        kind: 'query_error',
        message: 'Requested skill record was not found.',
      },
    };
  }

  const publishedCategoryIds = new Set(
    workspaceRes.data.publishedMemberships
      .filter((m) => m.skill_item_id === found.item.id)
      .map((m) => m.category_item_id),
  );

  const associatedCategories = workspaceRes.data.categories
    .filter((cat) => found.associatedCategoryIds.includes(cat.item.id))
    .map((cat) => ({
      id: cat.item.id,
      name: cat.displayName,
      isPublished: publishedCategoryIds.has(cat.item.id),
    }));

  return {
    ok: true,
    data: {
      skillItem: found.item,
      draftRevision: found.draftRevision,
      publishedRevision: found.publishedRevision,
      associatedCategories,
      loadedAt: workspaceRes.data.loadedAt,
    },
  };
}

export async function fetchSkillCategoryEditorBundle(
  client: CmsSupabaseClient,
  categoryId: string | null,
): Promise<FetchSkillCategoryEditorBundleResult> {
  const workspaceRes = await fetchCmsSkillsWorkspace(client);
  if (!workspaceRes.ok) {
    return workspaceRes;
  }

  if (!categoryId) {
    return {
      ok: true,
      data: {
        categoryItem: null,
        draftRevision: null,
        publishedRevision: null,
        draftMemberSkillIds: [],
        publishedMemberSkillIds: [],
        allSkills: workspaceRes.data.skills,
        allCategories: workspaceRes.data.categories,
        loadedAt: workspaceRes.data.loadedAt,
      },
    };
  }

  const found = workspaceRes.data.categories.find((c) => c.item.id === categoryId);
  if (!found) {
    return {
      ok: false,
      notFound: true,
      error: {
        kind: 'query_error',
        message: 'Requested skill category record was not found.',
      },
    };
  }

  return {
    ok: true,
    data: {
      categoryItem: found.item,
      draftRevision: found.draftRevision,
      publishedRevision: found.publishedRevision,
      draftMemberSkillIds: found.draftMembers.map((m) => m.skillId),
      publishedMemberSkillIds: found.publishedMembers.map((m) => m.skillId),
      allSkills: workspaceRes.data.skills,
      allCategories: workspaceRes.data.categories,
      loadedAt: workspaceRes.data.loadedAt,
    },
  };
}

export async function saveSkillDraft(
  client: CmsSupabaseClient,
  input: SaveSkillDraftInput,
): Promise<SaveContentDraftResult> {
  return await saveContentDraftChecked(client, {
    contentItemId: input.contentItemId,
    expectedDraftRevisionId: input.expectedDraftRevisionId,
    contentType: 'skill',
    payload: input.payload,
    draftSlug: null,
    draftSortOrder: input.draftSortOrder,
    draftIsEnabled: input.draftIsEnabled,
  });
}

export async function saveSkillCategoryDraft(
  client: CmsSupabaseClient,
  input: SaveSkillCategoryDraftInput,
): Promise<SaveContentDraftResult> {
  try {
    const rpcRes = await client.rpc('save_skill_category_draft_checked', {
      p_content_item_id: input.contentItemId,
      p_expected_draft_revision_id: input.expectedDraftRevisionId,
      p_payload: input.payload,
      p_schema_version: 1,
      p_draft_sort_order: input.draftSortOrder,
      p_draft_is_enabled: input.draftIsEnabled,
      p_skill_item_ids: [...input.skillItemIds],
    });

    if (rpcRes.error) {
      return { ok: false, error: classifyContentSaveRpcError(rpcRes.error) };
    }

    const rows = Array.isArray(rpcRes.data)
      ? rpcRes.data
      : rpcRes.data
        ? [rpcRes.data]
        : [];
    const saved = rows[0] as
      | {
          readonly content_item_id: string;
          readonly revision_id: string;
          readonly revision_number: number;
          readonly content_type: string;
          readonly draft_slug: string | null;
          readonly draft_sort_order: number;
          readonly draft_is_enabled: boolean;
          readonly updated_at: string;
        }
      | undefined;

    if (!saved || typeof saved.revision_id !== 'string') {
      return {
        ok: false,
        error: {
          kind: 'query_error',
          message: 'save_skill_category_draft_checked succeeded without returning revision details.',
        },
      };
    }

    return { ok: true, data: saved };
  } catch (err) {
    return { ok: false, error: classifyContentSaveRpcError(err) };
  }
}

export { CONTENT_REVISIONS_DETAIL_COLUMNS };
