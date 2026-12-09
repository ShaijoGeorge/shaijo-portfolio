import { describe, expect, it } from 'vitest';
import { createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';
import {
  AUDIT_EVENTS_SELECT_COLUMNS,
  classifyDashboardQueryError,
  CONTENT_ITEMS_SELECT_COLUMNS,
  CONTENT_REVISIONS_SELECT_COLUMNS,
  DASHBOARD_PAGE_SIZE,
  DASHBOARD_RECENT_ACTIVITY_LIMIT,
  fetchCmsDashboardData,
  MEDIA_ASSETS_SELECT_COLUMNS,
} from '../cmsQueries';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';

describe('cmsQueries', () => {
  it('uses explicit safe column selections and never selects wildcards, private paths, or raw JSON payloads', async () => {
    for (const colList of [
      CONTENT_ITEMS_SELECT_COLUMNS,
      MEDIA_ASSETS_SELECT_COLUMNS,
      AUDIT_EVENTS_SELECT_COLUMNS,
      CONTENT_REVISIONS_SELECT_COLUMNS,
    ]) {
      expect(colList).not.toContain('*');
      expect(colList).not.toContain('staging_object_path');
      expect(colList).not.toContain('public_object_path');
      expect(colList).not.toContain('event_details');
      expect(colList).not.toContain('payload');
      expect(colList).not.toContain('actor_user_id');
      expect(colList).not.toContain('created_by');
    }

    const recordedQueries: Array<{ table: string; columns: string; limit?: number }> = [];
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onTableQuery: (req) => {
        recordedQueries.push({ table: req.table, columns: req.columns, limit: req.limit });
        return { data: [], error: null, count: 0 };
      },
    });

    const result = await fetchCmsDashboardData(harness.client);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error('Expected empty dashboard fetch to succeed');
    }
    expect(result.data.isEmpty).toBe(true);
    expect(recordedQueries.map((q) => q.table).sort()).toEqual([
      'content_audit_events',
      'content_items',
      'content_revisions',
      'media_assets',
    ]);
    expect(
      recordedQueries.find((q) => q.table === 'content_audit_events')?.limit,
    ).toBe(DASHBOARD_RECENT_ACTIVITY_LIMIT);
    expect(
      recordedQueries.find((q) => q.table === 'content_revisions')?.limit,
    ).toBe(DASHBOARD_RECENT_ACTIVITY_LIMIT);
  });

  it('paginates content_items when total count exceeds DASHBOARD_PAGE_SIZE so totals are never truncated', async () => {
    const firstPage = Array.from({ length: DASHBOARD_PAGE_SIZE }, (_, idx) => ({
      id: `item-${idx}`,
      content_type: 'project',
      draft_slug: `proj-${idx}`,
      published_slug: `proj-${idx}`,
      draft_revision_id: `rev-${idx}`,
      published_revision_id: `rev-${idx}`,
      draft_sort_order: idx,
      published_sort_order: idx,
      draft_is_enabled: true,
      published_is_enabled: true,
      archived_at: null,
      updated_at: '2026-12-09T12:00:00Z',
      published_at: '2026-12-09T12:00:00Z',
    }));
    const secondPage = [
      {
        id: 'item-1000',
        content_type: 'project',
        draft_slug: 'proj-1000',
        published_slug: null,
        draft_revision_id: 'rev-1000',
        published_revision_id: null,
        draft_sort_order: 1000,
        published_sort_order: 1000,
        draft_is_enabled: true,
        published_is_enabled: false,
        archived_at: null,
        updated_at: '2026-12-09T12:00:00Z',
        published_at: null,
      },
    ];

    const rangesRequested: Array<{ from: number; to: number }> = [];
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onTableQuery: (req) => {
        if (req.table === 'content_items' && req.range) {
          rangesRequested.push(req.range);
          return {
            data: req.range.from === 0 ? firstPage : secondPage,
            error: null,
            count: DASHBOARD_PAGE_SIZE + 1,
          };
        }
        return { data: [], error: null, count: 0 };
      },
    });

    const result = await fetchCmsDashboardData(harness.client);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error('Expected paginated dashboard fetch to succeed');
    }
    expect(rangesRequested).toEqual([
      { from: 0, to: DASHBOARD_PAGE_SIZE - 1 },
      { from: DASHBOARD_PAGE_SIZE, to: DASHBOARD_PAGE_SIZE * 2 - 1 },
    ]);
    expect(result.data.contentSummary.totalItems).toBe(DASHBOARD_PAGE_SIZE + 1);
    expect(result.data.contentSummary.publishedEnabledCount).toBe(DASHBOARD_PAGE_SIZE);
    expect(result.data.contentSummary.draftOnlyCount).toBe(1);
  });

  it('classifies auth expiry, network failure, and RLS errors accurately without returning false zeroes', async () => {
    expect(classifyDashboardQueryError({ status: 401, message: 'JWT expired' }).kind).toBe(
      'auth_invalid',
    );
    expect(classifyDashboardQueryError({ message: 'Failed to fetch' }).kind).toBe('network_error');
    expect(classifyDashboardQueryError({ code: '42501', message: 'permission denied' }).kind).toBe(
      'query_error',
    );

    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onTableQuery: (req) => {
        if (req.table === 'media_assets') {
          return { data: null, error: { message: 'Failed to fetch' } };
        }
        return { data: [], error: null, count: 0 };
      },
    });

    const result = await fetchCmsDashboardData(harness.client);
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('Expected query failure to propagate error');
    }
    expect(result.error.kind).toBe('network_error');
  });
});
