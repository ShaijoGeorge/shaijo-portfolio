import { classifyDashboardQueryError, fetchAllPaginatedRows, type CmsDashboardQueryError } from './cmsQueries';
import {
  PROJECT_MEDIA_USAGE_ROLES,
  PROJECT_DRAFT_SCHEMA_VERSION,
  isEligibleProjectImageAsset,
  type CmsMediaAssetOption,
  type CmsSkillOption,
  type DraftMediaLinkEntry,
  type ProjectMediaUsageRole,
} from './projectEditor';
import type { CmsProjectItemRow, CmsProjectRevisionRow } from './projectManagement';
import { PROJECT_ITEMS_SELECT_COLUMNS, PROJECT_REVISIONS_SELECT_COLUMNS } from './projectsQueries';
import type { CmsSupabaseClient } from './supabaseClient';

export const MEDIA_ASSETS_EDITOR_SELECT_COLUMNS =
  'id, status, original_filename, mime_type, byte_size, width, height, staging_object_path, public_object_path, default_alt_text, caption, created_at';

export interface ProjectRevisionSkillRow {
  readonly skill_item_id: string;
  readonly sort_order: number;
}

export interface ContentRevisionMediaRow {
  readonly media_asset_id: string;
  readonly usage_role: string;
  readonly sort_order: number;
  readonly alt_text_override: string | null;
}

export interface ProjectEditorBundle {
  readonly projectItem: CmsProjectItemRow | null;
  readonly draftRevision: CmsProjectRevisionRow | null;
  readonly publishedRevision: CmsProjectRevisionRow | null;
  readonly linkedSkillIds: readonly string[];
  readonly linkedMedia: readonly DraftMediaLinkEntry[];
  readonly availableSkills: readonly CmsSkillOption[];
  readonly mediaAssets: readonly CmsMediaAssetOption[];
  readonly loadedAt: string;
}

export type FetchProjectEditorBundleResult =
  | { readonly ok: true; readonly data: ProjectEditorBundle }
  | {
      readonly ok: false;
      readonly error: CmsDashboardQueryError;
      readonly notFound?: boolean;
    };

export interface SaveProjectDraftInput {
  readonly contentItemId: string | null;
  readonly expectedDraftRevisionId: string | null;
  readonly payload: Record<string, unknown>;
  readonly draftSlug: string;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
  readonly skillItemIds: readonly string[];
  readonly mediaLinks: readonly DraftMediaLinkEntry[];
}

export interface SaveProjectDraftSuccessRow {
  readonly content_item_id: string;
  readonly revision_id: string;
  readonly revision_number: number;
  readonly content_type: string;
  readonly draft_slug: string | null;
  readonly draft_sort_order: number;
  readonly draft_is_enabled: boolean;
  readonly updated_at: string;
}

export type SaveProjectDraftErrorKind =
  | 'stale_conflict'
  | 'slug_conflict'
  | 'auth_invalid'
  | 'validation_error'
  | 'network_error'
  | 'query_error';

export interface SaveProjectDraftError {
  readonly kind: SaveProjectDraftErrorKind;
  readonly message: string;
}

export type SaveProjectDraftResult =
  | { readonly ok: true; readonly data: SaveProjectDraftSuccessRow }
  | { readonly ok: false; readonly error: SaveProjectDraftError };

const MEDIA_ROLE_SET = new Set<string>(PROJECT_MEDIA_USAGE_ROLES);

interface RawMediaAssetRow {
  readonly id: string;
  readonly status: string;
  readonly original_filename: string;
  readonly mime_type: string;
  readonly byte_size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly staging_object_path: string | null;
  readonly public_object_path: string | null;
  readonly default_alt_text: string | null;
  readonly caption: string | null;
  readonly created_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function classifySaveDraftRpcError(err: unknown): SaveProjectDraftError {
  const base = classifyDashboardQueryError(err);
  if (base.kind === 'auth_invalid') {
    return { kind: 'auth_invalid', message: base.message };
  }
  if (base.kind === 'network_error') {
    return { kind: 'network_error', message: base.message };
  }

  const candidate = isRecord(err) ? err : {};
  const rawMessage = typeof candidate.message === 'string' ? candidate.message : '';
  const lower = rawMessage.toLowerCase();
  const code = typeof candidate.code === 'string' ? candidate.code.toUpperCase() : '';

  if (code === '40001' || lower.includes('stale draft conflict')) {
    return {
      kind: 'stale_conflict',
      message:
        'Another session or tab saved a newer draft revision since you opened this editor. Reload the latest draft before saving to avoid overwriting newer work.',
    };
  }

  if (
    code === '23505' ||
    lower.includes('uq_content_items_draft_slug') ||
    lower.includes('retired by an existing redirect')
  ) {
    return {
      kind: 'slug_conflict',
      message: lower.includes('retired by an existing redirect')
        ? 'This draft slug is retired by an active redirect and cannot be reused.'
        : 'Another active project already uses this draft slug. Choose a unique slug.',
    };
  }

  if (code === '23514') {
    return {
      kind: 'validation_error',
      message: rawMessage || 'Database validation rejected the draft or relationship links.',
    };
  }

  if (code === '42501' || lower.includes('permission denied')) {
    return {
      kind: 'query_error',
      message: base.message,
    };
  }

  return {
    kind: 'query_error',
    message: rawMessage || 'Unable to save draft revision right now. Please retry.',
  };
}

export async function fetchProjectEditorBundle(
  client: CmsSupabaseClient,
  projectItemId: string | null,
): Promise<FetchProjectEditorBundleResult> {
  try {
    // 1. Fetch skill items and media assets available to owner
    const [skillsResult, mediaResult] = await Promise.all([
      fetchAllPaginatedRows<CmsProjectItemRow>(
        async (from, to) =>
          await client
            .from('content_items')
            .select(PROJECT_ITEMS_SELECT_COLUMNS, { count: 'exact' })
            .eq('content_type', 'skill')
            .order('draft_sort_order', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to),
        'Skill items',
      ),
      fetchAllPaginatedRows<RawMediaAssetRow>(
        async (from, to) =>
          await client
            .from('media_assets')
            .select(MEDIA_ASSETS_EDITOR_SELECT_COLUMNS, { count: 'exact' })
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        'Media assets',
      ),
    ]);

    if (!skillsResult.ok) {
      return { ok: false, error: skillsResult.error };
    }
    if (!mediaResult.ok) {
      return { ok: false, error: mediaResult.error };
    }

    const activeSkillItems = skillsResult.rows.filter((row) => row.archived_at === null);
    const skillRevIds = activeSkillItems
      .map((s) => s.draft_revision_id ?? s.published_revision_id)
      .filter((id): id is string => Boolean(id));

    const skillNameByRevId = new Map<string, string>();
    if (skillRevIds.length > 0) {
      const skillRevRes = await client
        .from('content_revisions')
        .select('id, payload')
        .in('id', skillRevIds)
        .limit(skillRevIds.length);
      if (skillRevRes.error) {
        return { ok: false, error: classifyDashboardQueryError(skillRevRes.error) };
      }
      const rows = (Array.isArray(skillRevRes.data) ? skillRevRes.data : []) as Array<{
        id: string;
        payload: unknown;
      }>;
      for (const row of rows) {
        if (isRecord(row.payload) && typeof row.payload.name === 'string') {
          skillNameByRevId.set(row.id, row.payload.name);
        }
      }
    }

    const availableSkills: CmsSkillOption[] = activeSkillItems
      .map((s) => {
        const revId = s.draft_revision_id ?? s.published_revision_id;
        const name = (revId ? skillNameByRevId.get(revId) : undefined) ?? `Skill (${s.id.slice(0, 8)})`;
        return {
          id: s.id,
          name,
          isPublished: Boolean(s.published_revision_id && s.published_is_enabled),
          isEnabled: s.draft_is_enabled !== false,
          sortOrder: s.draft_sort_order ?? s.published_sort_order ?? 0,
        };
      })
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
          a.id.localeCompare(b.id),
      );

    const mediaAssets: CmsMediaAssetOption[] = mediaResult.rows.map((asset) => {
      const eligibility = isEligibleProjectImageAsset(asset);
      return {
        ...asset,
        isEligibleForProjectImage: eligibility.eligible,
        unavailabilityReason: eligibility.reason,
      };
    });

    if (!projectItemId) {
      return {
        ok: true,
        data: {
          projectItem: null,
          draftRevision: null,
          publishedRevision: null,
          linkedSkillIds: [],
          linkedMedia: [],
          availableSkills,
          mediaAssets,
          loadedAt: new Date().toISOString(),
        },
      };
    }

    // 2. Fetch requested project item by ID and content_type = 'project'
    const projectItemRes = await client
      .from('content_items')
      .select(PROJECT_ITEMS_SELECT_COLUMNS)
      .eq('id', projectItemId)
      .eq('content_type', 'project')
      .limit(1);

    if (projectItemRes.error) {
      return { ok: false, error: classifyDashboardQueryError(projectItemRes.error) };
    }

    const foundItems = (Array.isArray(projectItemRes.data)
      ? projectItemRes.data
      : []) as CmsProjectItemRow[];
    const projectItem = foundItems[0] ?? null;

    if (!projectItem) {
      return {
        ok: false,
        notFound: true,
        error: {
          kind: 'query_error',
          message: 'Project record was not found.',
        },
      };
    }

    const pointerRevIds = [
      projectItem.draft_revision_id,
      projectItem.published_revision_id,
    ].filter((id): id is string => Boolean(id));
    const uniquePointerRevIds = [...new Set(pointerRevIds)];

    const revisionsById = new Map<string, CmsProjectRevisionRow>();
    if (uniquePointerRevIds.length > 0) {
      const revRes = await client
        .from('content_revisions')
        .select(PROJECT_REVISIONS_SELECT_COLUMNS)
        .in('id', uniquePointerRevIds)
        .limit(uniquePointerRevIds.length);
      if (revRes.error) {
        return { ok: false, error: classifyDashboardQueryError(revRes.error) };
      }
      const rows = (Array.isArray(revRes.data) ? revRes.data : []) as CmsProjectRevisionRow[];
      for (const row of rows) {
        revisionsById.set(row.id, row);
      }
    }

    const draftRevision = projectItem.draft_revision_id
      ? revisionsById.get(projectItem.draft_revision_id) ?? null
      : null;
    const publishedRevision = projectItem.published_revision_id
      ? revisionsById.get(projectItem.published_revision_id) ?? null
      : null;

    // 3. Fetch relationships belonging strictly to draftRevision
    let linkedSkillIds: string[] = [];
    let linkedMedia: DraftMediaLinkEntry[] = [];

    if (draftRevision) {
      const [revSkillsRes, revMediaRes] = await Promise.all([
        client
          .from('project_revision_skills')
          .select('skill_item_id, sort_order')
          .eq('project_revision_id', draftRevision.id)
          .order('sort_order', { ascending: true })
          .limit(200),
        client
          .from('content_revision_media')
          .select('media_asset_id, usage_role, sort_order, alt_text_override')
          .eq('revision_id', draftRevision.id)
          .order('sort_order', { ascending: true })
          .limit(100),
      ]);

      if (revSkillsRes.error) {
        return { ok: false, error: classifyDashboardQueryError(revSkillsRes.error) };
      }
      if (revMediaRes.error) {
        return { ok: false, error: classifyDashboardQueryError(revMediaRes.error) };
      }

      const skillRows = (Array.isArray(revSkillsRes.data)
        ? revSkillsRes.data
        : []) as ProjectRevisionSkillRow[];
      linkedSkillIds = [...skillRows]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((r) => r.skill_item_id);

      const mediaRows = (Array.isArray(revMediaRes.data)
        ? revMediaRes.data
        : []) as ContentRevisionMediaRow[];
      linkedMedia = [...mediaRows]
        .filter((r) => MEDIA_ROLE_SET.has(r.usage_role))
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((r) => ({
          mediaAssetId: r.media_asset_id,
          usageRole: r.usage_role as ProjectMediaUsageRole,
          sortOrder: r.sort_order,
          altTextOverride: r.alt_text_override ?? '',
        }));
    }

    return {
      ok: true,
      data: {
        projectItem,
        draftRevision,
        publishedRevision,
        linkedSkillIds,
        linkedMedia,
        availableSkills,
        mediaAssets,
        loadedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyDashboardQueryError(err),
    };
  }
}

export async function saveProjectDraft(
  client: CmsSupabaseClient,
  input: SaveProjectDraftInput,
): Promise<SaveProjectDraftResult> {
  try {
    const mediaPayload = input.mediaLinks.map((entry, idx) => ({
      media_asset_id: entry.mediaAssetId,
      usage_role: entry.usageRole,
      sort_order: idx,
      alt_text_override: entry.altTextOverride.trim() || null,
    }));

    const { data, error } = await client.rpc('save_content_draft_checked', {
      p_content_item_id: input.contentItemId,
      p_expected_draft_revision_id: input.expectedDraftRevisionId,
      p_content_type: 'project',
      p_payload: input.payload,
      p_schema_version: PROJECT_DRAFT_SCHEMA_VERSION,
      p_draft_slug: input.draftSlug,
      p_draft_sort_order: input.draftSortOrder,
      p_draft_is_enabled: input.draftIsEnabled,
      p_skill_item_ids: [...input.skillItemIds],
      p_media_links: mediaPayload,
    });

    if (error) {
      return { ok: false, error: classifySaveDraftRpcError(error) };
    }

    const row = Array.isArray(data)
      ? (data[0] as SaveProjectDraftSuccessRow | undefined)
      : (data as SaveProjectDraftSuccessRow | null);

    if (!row || typeof row.revision_id !== 'string' || typeof row.content_item_id !== 'string') {
      return {
        ok: false,
        error: {
          kind: 'query_error',
          message: 'Draft save returned an unexpected empty response from the database.',
        },
      };
    }

    return { ok: true, data: row };
  } catch (err) {
    return {
      ok: false,
      error: classifySaveDraftRpcError(err),
    };
  }
}
