import type { CmsSupabaseClient } from './supabaseClient';
import {
  buildRecentActivityFeed,
  summarizeContentStatuses,
  summarizeMediaStatuses,
  type AuditEventOverviewRow,
  type ContentItemOverviewRow,
  type ContentRevisionOverviewRow,
  type ContentStatusSummary,
  type MediaAssetOverviewRow,
  type MediaStatusSummary,
  type RecentActivityEntry,
} from './statusSummary';

export const CONTENT_ITEMS_SELECT_COLUMNS =
  'id, content_type, draft_slug, published_slug, draft_revision_id, published_revision_id, draft_sort_order, published_sort_order, draft_is_enabled, published_is_enabled, archived_at, updated_at, published_at';

export const MEDIA_ASSETS_SELECT_COLUMNS =
  'id, status, mime_type, byte_size, created_at';

export const AUDIT_EVENTS_SELECT_COLUMNS =
  'id, content_item_id, media_asset_id, event_type, created_at';

export const CONTENT_REVISIONS_SELECT_COLUMNS =
  'id, content_item_id, revision_number, created_at';

export const DASHBOARD_PAGE_SIZE = 1000;
export const DASHBOARD_MAX_PAGES = 20;
export const DASHBOARD_RECENT_ACTIVITY_LIMIT = 10;

export type CmsDashboardErrorKind = 'auth_invalid' | 'network_error' | 'query_error';

export interface CmsDashboardQueryError {
  readonly kind: CmsDashboardErrorKind;
  readonly message: string;
}

export interface CmsDashboardData {
  readonly contentSummary: ContentStatusSummary;
  readonly mediaSummary: MediaStatusSummary;
  readonly recentActivity: readonly RecentActivityEntry[];
  readonly loadedAt: string;
  readonly isEmpty: boolean;
}

export type CmsDashboardResult =
  | { readonly ok: true; readonly data: CmsDashboardData }
  | { readonly ok: false; readonly error: CmsDashboardQueryError };

interface SupabaseLikeError {
  readonly message?: unknown;
  readonly code?: unknown;
  readonly status?: unknown;
}

export interface PaginatedResponse<Row> {
  readonly data: Row[] | null;
  readonly error: SupabaseLikeError | null;
  readonly count: number | null;
}

export function classifyDashboardQueryError(err: unknown): CmsDashboardQueryError {
  if (!err || typeof err !== 'object') {
    return {
      kind: 'query_error',
      message: 'Unable to load dashboard data from the database. Please retry.',
    };
  }

  const candidate = err as SupabaseLikeError;
  const rawMessage = typeof candidate.message === 'string' ? candidate.message : '';
  const lowerMessage = rawMessage.toLowerCase();
  const code = typeof candidate.code === 'string' ? candidate.code.toUpperCase() : '';
  const status = typeof candidate.status === 'number' ? candidate.status : 0;

  if (
    status === 401 ||
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    lowerMessage.includes('jwt expired') ||
    lowerMessage.includes('invalid jwt') ||
    lowerMessage.includes('not authenticated')
  ) {
    return {
      kind: 'auth_invalid',
      message: 'Your CMS session is no longer valid. Re-verifying access…',
    };
  }

  if (
    lowerMessage.includes('failed to fetch') ||
    lowerMessage.includes('networkerror') ||
    lowerMessage.includes('network request failed') ||
    lowerMessage.includes('fetch failed') ||
    lowerMessage.includes('econnrefused') ||
    lowerMessage.includes('timed out')
  ) {
    return {
      kind: 'network_error',
      message:
        'Could not reach the CMS database. Check your connection or local Supabase service and retry.',
    };
  }

  if (code === '42501' || status === 403 || lowerMessage.includes('permission denied')) {
    return {
      kind: 'query_error',
      message:
        'Database access was rejected by Row Level Security. Confirm your owner allowlist session.',
    };
  }

  return {
    kind: 'query_error',
    message: 'Unable to load CMS dashboard data right now. Please retry.',
  };
}

export async function fetchAllPaginatedRows<Row>(
  fetchPage: (from: number, to: number) => Promise<PaginatedResponse<Row>>,
  label: string,
): Promise<{ readonly ok: true; readonly rows: Row[] } | { readonly ok: false; readonly error: CmsDashboardQueryError }> {
  const rows: Row[] = [];
  let expectedCount: number | null = null;

  for (let pageIndex = 0; pageIndex < DASHBOARD_MAX_PAGES; pageIndex += 1) {
    const from = pageIndex * DASHBOARD_PAGE_SIZE;
    const to = from + DASHBOARD_PAGE_SIZE - 1;

    const response = await fetchPage(from, to);
    if (response.error) {
      return { ok: false, error: classifyDashboardQueryError(response.error) };
    }

    const pageRows = Array.isArray(response.data) ? response.data : [];
    rows.push(...pageRows);

    if (expectedCount === null && typeof response.count === 'number') {
      expectedCount = response.count;
    }

    if (pageRows.length === 0) {
      break;
    }

    if (expectedCount !== null && rows.length >= expectedCount) {
      break;
    }

    if (expectedCount === null && pageRows.length < DASHBOARD_PAGE_SIZE) {
      break;
    }
  }

  if (expectedCount !== null && rows.length < expectedCount) {
    return {
      ok: false,
      error: {
        kind: 'query_error',
        message: `${label} exceeded the safe overview pagination cap (${DASHBOARD_MAX_PAGES * DASHBOARD_PAGE_SIZE} rows).`,
      },
    };
  }

  return { ok: true, rows };
}

export async function fetchCmsDashboardData(
  client: CmsSupabaseClient,
): Promise<CmsDashboardResult> {
  try {
    const [contentResult, mediaResult, auditResult, revisionsResult] = await Promise.all([
      fetchAllPaginatedRows<ContentItemOverviewRow>(
        async (from, to) =>
          await client
            .from('content_items')
            .select(CONTENT_ITEMS_SELECT_COLUMNS, { count: 'exact' })
            .order('updated_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        'Content items',
      ),
      fetchAllPaginatedRows<MediaAssetOverviewRow>(
        async (from, to) =>
          await client
            .from('media_assets')
            .select(MEDIA_ASSETS_SELECT_COLUMNS, { count: 'exact' })
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        'Media assets',
      ),
      client
        .from('content_audit_events')
        .select(AUDIT_EVENTS_SELECT_COLUMNS)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(DASHBOARD_RECENT_ACTIVITY_LIMIT),
      client
        .from('content_revisions')
        .select(CONTENT_REVISIONS_SELECT_COLUMNS)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(DASHBOARD_RECENT_ACTIVITY_LIMIT),
    ]);

    if (!contentResult.ok) {
      return contentResult;
    }
    if (!mediaResult.ok) {
      return mediaResult;
    }
    if (auditResult.error) {
      return { ok: false, error: classifyDashboardQueryError(auditResult.error) };
    }
    if (revisionsResult.error) {
      return { ok: false, error: classifyDashboardQueryError(revisionsResult.error) };
    }

    const contentRows = contentResult.rows;
    const mediaRows = mediaResult.rows;
    const auditRows = (Array.isArray(auditResult.data) ? auditResult.data : []) as AuditEventOverviewRow[];
    const revisionRows = (Array.isArray(revisionsResult.data)
      ? revisionsResult.data
      : []) as ContentRevisionOverviewRow[];

    const contentSummary = summarizeContentStatuses(contentRows);
    const mediaSummary = summarizeMediaStatuses(mediaRows);
    const recentActivity = buildRecentActivityFeed(
      auditRows,
      revisionRows,
      contentRows,
      DASHBOARD_RECENT_ACTIVITY_LIMIT,
    );

    const isEmpty =
      contentSummary.totalItems === 0 &&
      mediaSummary.totalAssets === 0 &&
      recentActivity.length === 0;

    return {
      ok: true,
      data: {
        contentSummary,
        mediaSummary,
        recentActivity,
        loadedAt: new Date().toISOString(),
        isEmpty,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: classifyDashboardQueryError(err),
    };
  }
}
