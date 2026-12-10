import {
  PORTFOLIO_SCHEMA_VERSION,
  type PublishedPortfolioData,
} from '@shaijo-portfolio/content-schema';
import {
  classifyDashboardQueryError,
  fetchAllPaginatedRows,
  type CmsDashboardQueryError,
} from './cmsQueries';
import type { ContentItemOverviewRow, CmsContentType } from './statusSummary';
import type { CmsSupabaseClient } from './supabaseClient';

export const CONTENT_ITEMS_DETAIL_COLUMNS =
  'id, content_type, draft_slug, published_slug, draft_revision_id, published_revision_id, draft_sort_order, published_sort_order, draft_is_enabled, published_is_enabled, archived_at, created_at, updated_at, published_at';

export const CONTENT_REVISIONS_DETAIL_COLUMNS =
  'id, content_item_id, revision_number, schema_version, payload, created_at, created_by';

const REVISION_LOOKUP_BATCH_SIZE = 100;

export interface CmsContentItemRow extends ContentItemOverviewRow {
  readonly created_at: string;
}

export interface CmsContentRevisionRow {
  readonly id: string;
  readonly content_item_id: string;
  readonly revision_number: number;
  readonly schema_version: number;
  readonly payload: unknown;
  readonly created_at: string;
  readonly created_by: string | null;
}

export interface SaveTypedContentDraftInput {
  readonly contentItemId: string | null;
  readonly expectedDraftRevisionId: string | null;
  readonly contentType: CmsContentType;
  readonly payload: Record<string, unknown>;
  readonly draftSlug: string | null;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
  readonly skillItemIds?: readonly string[] | null;
  readonly mediaLinks?: readonly {
    readonly media_asset_id: string;
    readonly usage_role: string;
    readonly sort_order: number;
    readonly alt_text_override: string | null;
  }[] | null;
}

export interface SaveContentDraftSuccessRow {
  readonly content_item_id: string;
  readonly revision_id: string;
  readonly revision_number: number;
  readonly content_type: string;
  readonly draft_slug: string | null;
  readonly draft_sort_order: number;
  readonly draft_is_enabled: boolean;
  readonly updated_at: string;
}

export type SaveContentDraftErrorKind =
  | 'stale_conflict'
  | 'slug_conflict'
  | 'auth_invalid'
  | 'validation_error'
  | 'network_error'
  | 'query_error';

export interface SaveContentDraftError {
  readonly kind: SaveContentDraftErrorKind;
  readonly message: string;
}

export type SaveContentDraftResult =
  | { readonly ok: true; readonly data: SaveContentDraftSuccessRow }
  | { readonly ok: false; readonly error: SaveContentDraftError };

export function classifyContentSaveRpcError(error: unknown): SaveContentDraftError {
  if (error instanceof Error) {
    if (error.message.toLowerCase().includes('fetch')) {
      return { kind: 'network_error', message: error.message };
    }
    return { kind: 'query_error', message: error.message };
  }

  if (typeof error === 'object' && error !== null) {
    const record = error as { code?: unknown; message?: unknown; status?: unknown };
    const code = typeof record.code === 'string' ? record.code : '';
    const message =
      typeof record.message === 'string' && record.message.trim().length > 0
        ? record.message
        : 'Unable to save draft revision.';
    const status = typeof record.status === 'number' ? record.status : undefined;

    if (status === 401 || status === 403 || code === '42501') {
      return { kind: 'auth_invalid', message };
    }
    if (code === '40001' || message.toLowerCase().includes('stale draft conflict')) {
      return {
        kind: 'stale_conflict',
        message:
          'Another session saved a newer draft revision after you loaded this editor. Reload the latest draft before saving again.',
      };
    }
    if (code === '23505') {
      return {
        kind: 'slug_conflict',
        message: 'Another item already uses this draft slug. Choose a distinct slug.',
      };
    }
    if (code === '23514' || code === 'P0002') {
      return { kind: 'validation_error', message };
    }
    return { kind: 'query_error', message };
  }

  return { kind: 'query_error', message: 'Unable to save draft revision.' };
}

export async function fetchContentItemsWithActiveRevisions(
  client: CmsSupabaseClient,
  contentType: CmsContentType,
  label = `${contentType} items`,
): Promise<
  | {
      readonly ok: true;
      readonly items: readonly CmsContentItemRow[];
      readonly revisionsById: ReadonlyMap<string, CmsContentRevisionRow>;
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError }
> {
  try {
    const itemsResult = await fetchAllPaginatedRows<CmsContentItemRow>(
      async (from, to) =>
        await client
          .from('content_items')
          .select(CONTENT_ITEMS_DETAIL_COLUMNS, { count: 'exact' })
          .eq('content_type', contentType)
          .order('draft_sort_order', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      label,
    );

    if (!itemsResult.ok) {
      return itemsResult;
    }

    const items = itemsResult.rows;
    const pointerIds = new Set<string>();
    for (const item of items) {
      if (item.draft_revision_id) {
        pointerIds.add(item.draft_revision_id);
      }
      if (item.published_revision_id) {
        pointerIds.add(item.published_revision_id);
      }
    }

    const revisionIdList = [...pointerIds];
    const revisionsById = new Map<string, CmsContentRevisionRow>();

    for (let offset = 0; offset < revisionIdList.length; offset += REVISION_LOOKUP_BATCH_SIZE) {
      const batch = revisionIdList.slice(offset, offset + REVISION_LOOKUP_BATCH_SIZE);
      const revResponse = await client
        .from('content_revisions')
        .select(CONTENT_REVISIONS_DETAIL_COLUMNS)
        .in('id', batch)
        .order('revision_number', { ascending: false })
        .order('id', { ascending: true })
        .limit(batch.length);

      if (revResponse.error) {
        return { ok: false, error: classifyDashboardQueryError(revResponse.error) };
      }

      const revRows = (Array.isArray(revResponse.data)
        ? revResponse.data
        : []) as CmsContentRevisionRow[];

      for (const rev of revRows) {
        revisionsById.set(rev.id, rev);
      }
    }

    return {
      ok: true,
      items,
      revisionsById,
      loadedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyDashboardQueryError(err),
    };
  }
}

export async function fetchSingleContentItemWithRevisions(
  client: CmsSupabaseClient,
  contentItemId: string,
  expectedContentType: CmsContentType,
): Promise<
  | {
      readonly ok: true;
      readonly item: CmsContentItemRow;
      readonly draftRevision: CmsContentRevisionRow | null;
      readonly publishedRevision: CmsContentRevisionRow | null;
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError; readonly notFound?: boolean }
> {
  try {
    const itemRes = await client
      .from('content_items')
      .select(CONTENT_ITEMS_DETAIL_COLUMNS)
      .eq('id', contentItemId)
      .eq('content_type', expectedContentType)
      .limit(1);

    if (itemRes.error) {
      return { ok: false, error: classifyDashboardQueryError(itemRes.error) };
    }

    const foundItems = (Array.isArray(itemRes.data) ? itemRes.data : []) as CmsContentItemRow[];
    const item = foundItems[0] ?? null;

    if (!item) {
      return {
        ok: false,
        notFound: true,
        error: {
          kind: 'query_error',
          message: `Requested ${expectedContentType} record was not found.`,
        },
      };
    }

    const pointerRevIds = [
      ...new Set(
        [item.draft_revision_id, item.published_revision_id].filter((id): id is string =>
          Boolean(id),
        ),
      ),
    ];

    const revisionsById = new Map<string, CmsContentRevisionRow>();
    if (pointerRevIds.length > 0) {
      const revRes = await client
        .from('content_revisions')
        .select(CONTENT_REVISIONS_DETAIL_COLUMNS)
        .in('id', pointerRevIds)
        .limit(pointerRevIds.length);

      if (revRes.error) {
        return { ok: false, error: classifyDashboardQueryError(revRes.error) };
      }

      const rows = (Array.isArray(revRes.data) ? revRes.data : []) as CmsContentRevisionRow[];
      for (const row of rows) {
        revisionsById.set(row.id, row);
      }
    }

    return {
      ok: true,
      item,
      draftRevision: item.draft_revision_id ? revisionsById.get(item.draft_revision_id) ?? null : null,
      publishedRevision: item.published_revision_id
        ? revisionsById.get(item.published_revision_id) ?? null
        : null,
      loadedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyDashboardQueryError(err),
    };
  }
}

export async function fetchContentItemRevisionsHistory(
  client: CmsSupabaseClient,
  contentItemId: string,
  label = 'Content revisions',
): Promise<
  | {
      readonly ok: true;
      readonly revisions: readonly CmsContentRevisionRow[];
      readonly loadedAt: string;
    }
  | { readonly ok: false; readonly error: CmsDashboardQueryError }
> {
  try {
    const revisionsResult = await fetchAllPaginatedRows<CmsContentRevisionRow>(
      async (from, to) =>
        await client
          .from('content_revisions')
          .select(CONTENT_REVISIONS_DETAIL_COLUMNS, { count: 'exact' })
          .eq('content_item_id', contentItemId)
          .order('revision_number', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      label,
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

export async function saveContentDraftChecked(
  client: CmsSupabaseClient,
  input: SaveTypedContentDraftInput,
): Promise<SaveContentDraftResult> {
  try {
    const { data, error } = await client.rpc('save_content_draft_checked', {
      p_content_item_id: input.contentItemId,
      p_expected_draft_revision_id: input.expectedDraftRevisionId,
      p_content_type: input.contentType,
      p_payload: input.payload,
      p_schema_version: PORTFOLIO_SCHEMA_VERSION,
      p_draft_slug: input.draftSlug,
      p_draft_sort_order: input.draftSortOrder,
      p_draft_is_enabled: input.draftIsEnabled,
      p_skill_item_ids: input.skillItemIds ? [...input.skillItemIds] : null,
      p_media_links: input.mediaLinks ? [...input.mediaLinks] : null,
    });

    if (error) {
      return { ok: false, error: classifyContentSaveRpcError(error) };
    }

    const row = Array.isArray(data)
      ? (data[0] as SaveContentDraftSuccessRow | undefined)
      : (data as SaveContentDraftSuccessRow | null);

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
      error: classifyContentSaveRpcError(err),
    };
  }
}

export function createBasePreviewPortfolio(options: {
  readonly defaultSeoTitle: string;
  readonly education?: PublishedPortfolioData['education'];
  readonly certifications?: PublishedPortfolioData['certifications'];
  readonly experience?: PublishedPortfolioData['experience'];
  readonly skillCategories?: PublishedPortfolioData['skillCategories'];
  readonly sectionConfig?: PublishedPortfolioData['sectionConfiguration']['sections'];
}): PublishedPortfolioData {
  return {
    schemaVersion: PORTFOLIO_SCHEMA_VERSION,
    siteSettings: {
      siteName: 'Portfolio Studio Preview',
      defaultSeoTitle: options.defaultSeoTitle,
      defaultSeoDescription: 'Private CMS draft preview',
      footerTagline: 'Private Draft Preview',
      copyrightOwner: 'Portfolio Studio',
    },
    navigation: [],
    profile: {
      displayName: 'Portfolio Owner',
      professionalTitle: 'Software Engineer',
      headline: 'Preview Headline',
      subheadline: 'Preview Subheadline',
      resumeSummary: 'Preview Summary',
      aboutHeading: 'About',
      aboutParagraphs: ['Preview environment'],
      focusAreas: [{ id: 'fa-preview', area: 'Preview', detail: 'Preview environment' }],
      locationLabel: 'Private Preview',
      cvAsset: { id: 'cv-preview', label: 'CV', generatedFallback: true },
      heroCtas: [],
    },
    projects: [],
    experience: options.experience ?? [],
    skillCategories: options.skillCategories ?? [],
    education: options.education ?? [],
    certifications: options.certifications ?? [],
    articles: [],
    socialLinks: [],
    contactLinks: [],
    sectionConfiguration: {
      sections: options.sectionConfig ?? [
        {
          key: 'hero',
          enabled: true,
          order: 0,
          layoutVariant: 'split',
        },
      ],
      theme: {
        preset: 'daylight-dossier',
        typography: 'dossier-sans',
        tokens: {
          accent: '#B45309',
          accentHover: '#92400E',
          paper: '#FBFBF9',
          stone: '#E5E7EB',
          surface: '#FFFFFF',
          prussian: '#0F172A',
          textPrimary: '#111827',
        },
      },
      projectPresentation: {
        cardVariant: 'alternating-plate',
        caseStudyVariant: 'full-page',
      },
    },
  };
}
