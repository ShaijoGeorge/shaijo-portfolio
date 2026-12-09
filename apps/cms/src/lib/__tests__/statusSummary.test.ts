import { describe, expect, it } from 'vitest';
import {
  buildRecentActivityFeed,
  classifyContentItem,
  CONTENT_TYPES,
  formatActivityTimestamp,
  formatAuditEventLabel,
  formatByteSize,
  MEDIA_STATUSES,
  summarizeContentStatuses,
  summarizeMediaStatuses,
  type ContentItemOverviewRow,
  type MediaAssetOverviewRow,
} from '../statusSummary';

function makeItem(overrides: Partial<ContentItemOverviewRow> = {}): ContentItemOverviewRow {
  return {
    id: 'item-1',
    content_type: 'project',
    draft_slug: 'alpha-project',
    published_slug: 'alpha-project',
    draft_revision_id: 'rev-1',
    published_revision_id: 'rev-1',
    draft_sort_order: 1,
    published_sort_order: 1,
    draft_is_enabled: true,
    published_is_enabled: true,
    archived_at: null,
    updated_at: '2026-12-09T12:00:00Z',
    published_at: '2026-12-09T10:00:00Z',
    ...overrides,
  };
}

describe('statusSummary pure domain helpers', () => {
  it('classifies draft-only, published enabled, published disabled, pending draft revision, and archived items', () => {
    const draftOnly = classifyContentItem(
      makeItem({
        published_revision_id: null,
        published_slug: null,
        published_is_enabled: false,
        published_at: null,
      }),
    );
    expect(draftOnly.primaryStatus).toBe('draft_only');
    expect(draftOnly.hasPendingDraftChanges).toBe(false);
    expect(draftOnly.statusLabel).toBe('Draft only');

    const syncedLive = classifyContentItem(makeItem());
    expect(syncedLive.primaryStatus).toBe('published_enabled');
    expect(syncedLive.hasPendingDraftChanges).toBe(false);
    expect(syncedLive.statusLabel).toBe('Published & enabled');

    const pendingRev = classifyContentItem(
      makeItem({ draft_revision_id: 'rev-2', published_revision_id: 'rev-1' }),
    );
    expect(pendingRev.primaryStatus).toBe('published_enabled');
    expect(pendingRev.hasPendingDraftChanges).toBe(true);
    expect(pendingRev.pendingDraftReasons).toContain('revision_differs');
    expect(pendingRev.statusLabel).toBe('Published · Draft changes pending');

    const disabledPublished = classifyContentItem(
      makeItem({ draft_is_enabled: false, published_is_enabled: false }),
    );
    expect(disabledPublished.primaryStatus).toBe('published_disabled');
    expect(disabledPublished.hasPendingDraftChanges).toBe(false);
    expect(disabledPublished.statusLabel).toBe('Published (disabled)');

    const archived = classifyContentItem(
      makeItem({
        archived_at: '2026-12-09T11:00:00Z',
        published_is_enabled: false,
        published_revision_id: null,
      }),
    );
    expect(archived.primaryStatus).toBe('archived');
    expect(archived.statusLabel).toBe('Archived');
  });

  it('detects pending draft metadata changes even when revision pointer matches', () => {
    const slugChanged = classifyContentItem(
      makeItem({ draft_slug: 'alpha-v2', published_slug: 'alpha-project' }),
    );
    expect(slugChanged.primaryStatus).toBe('published_enabled');
    expect(slugChanged.hasPendingDraftChanges).toBe(true);
    expect(slugChanged.pendingDraftReasons).toEqual(['slug_differs']);

    const sortChanged = classifyContentItem(
      makeItem({ draft_sort_order: 5, published_sort_order: 1 }),
    );
    expect(sortChanged.hasPendingDraftChanges).toBe(true);
    expect(sortChanged.pendingDraftReasons).toEqual(['sort_order_differs']);

    const visibilityChanged = classifyContentItem(
      makeItem({ draft_is_enabled: false, published_is_enabled: true }),
    );
    expect(visibilityChanged.primaryStatus).toBe('published_enabled');
    expect(visibilityChanged.hasPendingDraftChanges).toBe(true);
    expect(visibilityChanged.pendingDraftReasons).toEqual(['visibility_differs']);
  });

  it('handles empty datasets, unknown statuses/types, and covers all 13 verified schema content types', () => {
    const empty = summarizeContentStatuses([]);
    expect(empty.totalItems).toBe(0);
    expect(empty.publishedEnabledCount).toBe(0);
    expect(empty.byContentType).toHaveLength(CONTENT_TYPES.length);
    expect(empty.byContentType.every((entry) => entry.total === 0)).toBe(true);

    const mixed = summarizeContentStatuses([
      makeItem({ id: '1', content_type: 'profile', draft_slug: null, published_slug: null, draft_revision_id: 'r2', published_revision_id: 'r1' }),
      makeItem({ id: '2', content_type: 'experience', draft_slug: null, published_slug: null, published_revision_id: null, published_is_enabled: false }),
      makeItem({ id: '3', content_type: 'unknown_future_type', published_is_enabled: null }),
    ]);

    expect(mixed.totalItems).toBe(3);
    expect(mixed.publishedEnabledCount).toBe(1);
    expect(mixed.publishedWithPendingDraftCount).toBe(1);
    expect(mixed.draftOnlyCount).toBe(1);
    expect(mixed.unknownCount).toBe(1);
    expect(mixed.unknownContentTypeCount).toBe(1);
  });

  it('summarizes media statuses across all 4 schema buckets and handles unknown statuses cleanly', () => {
    const assets: MediaAssetOverviewRow[] = [
      { id: 'm1', status: 'public', mime_type: 'image/webp', byte_size: 1024, created_at: '2026-12-09T10:00:00Z' },
      { id: 'm2', status: 'staged', mime_type: 'image/png', byte_size: 2048, created_at: '2026-12-09T11:00:00Z' },
      { id: 'm3', status: 'weird_status', mime_type: 'image/png', byte_size: 512, created_at: '2026-12-09T11:30:00Z' },
    ];

    const summary = summarizeMediaStatuses(assets);
    expect(summary.totalAssets).toBe(3);
    expect(summary.totalBytes).toBe(3584);
    expect(summary.unknownCount).toBe(1);
    expect(summary.byStatus).toHaveLength(MEDIA_STATUSES.length);
    expect(summary.byStatus.find((s) => s.status === 'public')?.count).toBe(1);
    expect(summary.byStatus.find((s) => s.status === 'staged')?.count).toBe(1);
    expect(summary.byStatus.find((s) => s.status === 'archived')?.count).toBe(0);
    expect(summary.byStatus.find((s) => s.status === 'pending_deletion')?.count).toBe(0);
    expect(formatByteSize(summary.totalBytes)).toBe('3.5 KB');
  });

  it('formats recent activity feed bounded cleanly with safe labels and neutral fallback for unknown events', () => {
    const items = [
      makeItem({
        id: 'item-proj',
        content_type: 'project',
        published_slug: 'telemetry-pipeline',
        draft_slug: 'telemetry-pipeline-draft',
      }),
    ];

    const audits = [
      {
        id: 'a1',
        content_item_id: 'item-proj',
        media_asset_id: null,
        event_type: 'content_published',
        created_at: '2026-12-09T12:00:00Z',
      },
      {
        id: 'a2',
        content_item_id: null,
        media_asset_id: 'm1',
        event_type: 'unrecognized_event_type',
        created_at: '2026-12-09T13:00:00Z',
      },
    ];

    const revisions = Array.from({ length: 12 }, (_, idx) => ({
      id: `rev-${idx}`,
      content_item_id: 'item-proj',
      revision_number: idx + 1,
      created_at: `2026-12-08T${String(idx).padStart(2, '0')}:00:00Z`,
    }));

    const feed = buildRecentActivityFeed(audits, revisions, items, 10);
    expect(feed).toHaveLength(10);
    expect(feed[0]).toMatchObject({
      actionLabel: 'System activity',
      targetLabel: 'Media asset',
    });
    expect(feed[1]).toMatchObject({
      actionLabel: 'Content published',
      targetLabel: 'Projects · telemetry-pipeline',
    });
    expect(formatAuditEventLabel('media_promoted')).toBe('Media promoted to public');
    expect(formatActivityTimestamp('not-a-date')).toBe('Timestamp unavailable');
  });
});
