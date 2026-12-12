// Pure domain classification and formatting helpers matching the M5 PostgreSQL schema
// (migrations 0001_create_schemas_and_content_primitives.sql,
// 0002_create_relationships_redirects_and_audit.sql, and 0003_create_media_assets_and_links.sql).

export const CONTENT_TYPES = [
  'profile',
  'project',
  'experience',
  'skill_category',
  'skill',
  'education',
  'certification',
  'article',
  'navigation_item',
  'social_link',
  'contact_link',
  'site_settings',
  'section_configuration',
] as const;

export type CmsContentType = (typeof CONTENT_TYPES)[number];

export const CONTENT_TYPE_LABELS: Readonly<Record<CmsContentType, string>> = {
  profile: 'Profile',
  project: 'Projects',
  experience: 'Experience',
  skill_category: 'Skill Categories',
  skill: 'Skills',
  education: 'Education',
  certification: 'Certifications',
  article: 'Articles (Deferred)',
  navigation_item: 'Navigation Items',
  social_link: 'Social Links',
  contact_link: 'Contact Links',
  site_settings: 'Site Settings',
  section_configuration: 'Section Config',
};

export const MEDIA_STATUSES = [
  'public',
  'staged',
  'promoting',
  'archived',
  'pending_deletion',
  'deleted',
] as const;

export type CmsMediaStatus = (typeof MEDIA_STATUSES)[number];

export const MEDIA_STATUS_LABELS: Readonly<Record<CmsMediaStatus, string>> = {
  public: 'Promoted Public',
  staged: 'Private Staged',
  promoting: 'Promotion in progress',
  archived: 'Archived',
  pending_deletion: 'Pending Deletion',
  deleted: 'Deleted',
};

export const AUDIT_EVENT_TYPES = [
  'content_published',
  'content_unpublished',
  'media_promoted',
  'media_archived',
  'media_deletion_requested',
  'media_deleted',
] as const;

export type CmsAuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

export interface ContentItemOverviewRow {
  readonly id: string;
  readonly content_type: string;
  readonly draft_slug: string | null;
  readonly published_slug: string | null;
  readonly draft_revision_id: string | null;
  readonly published_revision_id: string | null;
  readonly draft_sort_order: number | null;
  readonly published_sort_order: number | null;
  readonly draft_is_enabled: boolean | null;
  readonly published_is_enabled: boolean | null;
  readonly archived_at: string | null;
  readonly updated_at: string;
  readonly published_at: string | null;
}

export interface MediaAssetOverviewRow {
  readonly id: string;
  readonly status: string;
  readonly mime_type: string;
  readonly byte_size: number;
  readonly created_at: string;
}

export interface AuditEventOverviewRow {
  readonly id: string;
  readonly content_item_id: string | null;
  readonly media_asset_id: string | null;
  readonly event_type: string;
  readonly created_at: string;
}

export interface ContentRevisionOverviewRow {
  readonly id: string;
  readonly content_item_id: string;
  readonly revision_number: number;
  readonly created_at: string;
}

export type PublicationPrimaryStatus =
  | 'archived'
  | 'draft_only'
  | 'published_enabled'
  | 'published_disabled'
  | 'unknown';

export type PendingDraftReason =
  | 'revision_differs'
  | 'slug_differs'
  | 'sort_order_differs'
  | 'visibility_differs';

export interface ClassifiedContentItem {
  readonly id: string;
  readonly contentType: CmsContentType | 'unknown';
  readonly rawContentType: string;
  readonly safeLabel: string;
  readonly primaryStatus: PublicationPrimaryStatus;
  readonly hasPendingDraftChanges: boolean;
  readonly pendingDraftReasons: readonly PendingDraftReason[];
  readonly statusLabel: string;
}

export interface ContentTypeBreakdownEntry {
  readonly contentType: CmsContentType;
  readonly label: string;
  readonly total: number;
  readonly publishedEnabled: number;
  readonly publishedWithPendingDraft: number;
  readonly draftOnly: number;
  readonly publishedDisabled: number;
  readonly archived: number;
}

export interface ContentStatusSummary {
  readonly totalItems: number;
  readonly publishedEnabledCount: number;
  readonly publishedInSyncCount: number;
  readonly publishedWithPendingDraftCount: number;
  readonly draftOnlyCount: number;
  readonly publishedDisabledCount: number;
  readonly archivedCount: number;
  readonly unknownCount: number;
  readonly unknownContentTypeCount: number;
  readonly byContentType: readonly ContentTypeBreakdownEntry[];
}

export interface MediaStatusCountEntry {
  readonly status: CmsMediaStatus;
  readonly label: string;
  readonly count: number;
  readonly totalBytes: number;
}

export interface MediaStatusSummary {
  readonly totalAssets: number;
  readonly totalBytes: number;
  readonly unknownCount: number;
  readonly byStatus: readonly MediaStatusCountEntry[];
}

export interface RecentActivityEntry {
  readonly id: string;
  readonly source: 'audit_event' | 'content_revision';
  readonly actionLabel: string;
  readonly targetLabel: string;
  readonly createdAt: string;
  readonly formattedTimestamp: string;
}

const CONTENT_TYPE_SET = new Set<string>(CONTENT_TYPES);
const MEDIA_STATUS_SET = new Set<string>(MEDIA_STATUSES);

export function isKnownContentType(value: string): value is CmsContentType {
  return CONTENT_TYPE_SET.has(value);
}

export function isKnownMediaStatus(value: string): value is CmsMediaStatus {
  return MEDIA_STATUS_SET.has(value);
}

export function formatSafeItemLabel(item: Pick<
  ContentItemOverviewRow,
  'content_type' | 'published_slug' | 'draft_slug' | 'published_sort_order' | 'draft_sort_order'
>): string {
  const typeLabel = isKnownContentType(item.content_type)
    ? CONTENT_TYPE_LABELS[item.content_type]
    : 'Content item';

  const slug = item.published_slug?.trim() || item.draft_slug?.trim();
  if (slug) {
    return `${typeLabel} · ${slug}`;
  }

  if (
    item.content_type === 'profile' ||
    item.content_type === 'site_settings' ||
    item.content_type === 'section_configuration'
  ) {
    return typeLabel;
  }

  const order = item.published_sort_order ?? item.draft_sort_order;
  if (typeof order === 'number' && Number.isFinite(order)) {
    return `${typeLabel} · #${order}`;
  }

  return typeLabel;
}

export function classifyContentItem(item: ContentItemOverviewRow): ClassifiedContentItem {
  const knownType = isKnownContentType(item.content_type) ? item.content_type : 'unknown';
  const safeLabel = formatSafeItemLabel(item);

  // Archived state takes precedence across the lifecycle and must not be public.
  if (item.archived_at !== null && item.archived_at !== '') {
    if (item.published_is_enabled === true) {
      return {
        id: item.id,
        contentType: knownType,
        rawContentType: item.content_type,
        safeLabel,
        primaryStatus: 'unknown',
        hasPendingDraftChanges: false,
        pendingDraftReasons: [],
        statusLabel: 'Inconsistent archived state',
      };
    }

    return {
      id: item.id,
      contentType: knownType,
      rawContentType: item.content_type,
      safeLabel,
      primaryStatus: 'archived',
      hasPendingDraftChanges: false,
      pendingDraftReasons: [],
      statusLabel: 'Archived',
    };
  }

  // Never published yet: no published revision pointer exists.
  if (!item.published_revision_id) {
    if (item.published_is_enabled === true) {
      return {
        id: item.id,
        contentType: knownType,
        rawContentType: item.content_type,
        safeLabel,
        primaryStatus: 'unknown',
        hasPendingDraftChanges: false,
        pendingDraftReasons: [],
        statusLabel: 'Unknown publication state',
      };
    }

    return {
      id: item.id,
      contentType: knownType,
      rawContentType: item.content_type,
      safeLabel,
      primaryStatus: 'draft_only',
      hasPendingDraftChanges: false,
      pendingDraftReasons: [],
      statusLabel: 'Draft only',
    };
  }

  if (typeof item.published_is_enabled !== 'boolean') {
    return {
      id: item.id,
      contentType: knownType,
      rawContentType: item.content_type,
      safeLabel,
      primaryStatus: 'unknown',
      hasPendingDraftChanges: false,
      pendingDraftReasons: [],
      statusLabel: 'Unknown visibility state',
    };
  }

  // Compare all draft vs published columns so metadata-only draft edits (slug, order, enabled)
  // are accurately flagged even when draft_revision_id equals published_revision_id.
  const pendingDraftReasons: PendingDraftReason[] = [];
  if (item.draft_revision_id !== null && item.draft_revision_id !== item.published_revision_id) {
    pendingDraftReasons.push('revision_differs');
  }
  if ((item.draft_slug ?? null) !== (item.published_slug ?? null)) {
    pendingDraftReasons.push('slug_differs');
  }
  if ((item.draft_sort_order ?? null) !== (item.published_sort_order ?? null)) {
    pendingDraftReasons.push('sort_order_differs');
  }
  if (
    item.draft_is_enabled !== null &&
    item.draft_is_enabled !== item.published_is_enabled
  ) {
    pendingDraftReasons.push('visibility_differs');
  }

  const hasPendingDraftChanges = pendingDraftReasons.length > 0;
  const primaryStatus: PublicationPrimaryStatus = item.published_is_enabled
    ? 'published_enabled'
    : 'published_disabled';

  let statusLabel: string;
  if (primaryStatus === 'published_enabled') {
    statusLabel = hasPendingDraftChanges
      ? 'Published · Draft changes pending'
      : 'Published & enabled';
  } else {
    statusLabel = hasPendingDraftChanges
      ? 'Published (disabled) · Draft pending'
      : 'Published (disabled)';
  }

  return {
    id: item.id,
    contentType: knownType,
    rawContentType: item.content_type,
    safeLabel,
    primaryStatus,
    hasPendingDraftChanges,
    pendingDraftReasons,
    statusLabel,
  };
}

export function summarizeContentStatuses(
  items: readonly ContentItemOverviewRow[],
): ContentStatusSummary {
  const perTypeMap = new Map<
    CmsContentType,
    {
      total: number;
      publishedEnabled: number;
      publishedWithPendingDraft: number;
      draftOnly: number;
      publishedDisabled: number;
      archived: number;
    }
  >();

  for (const contentType of CONTENT_TYPES) {
    perTypeMap.set(contentType, {
      total: 0,
      publishedEnabled: 0,
      publishedWithPendingDraft: 0,
      draftOnly: 0,
      publishedDisabled: 0,
      archived: 0,
    });
  }

  let publishedEnabledCount = 0;
  let publishedInSyncCount = 0;
  let publishedWithPendingDraftCount = 0;
  let draftOnlyCount = 0;
  let publishedDisabledCount = 0;
  let archivedCount = 0;
  let unknownCount = 0;
  let unknownContentTypeCount = 0;

  for (const item of items) {
    const classified = classifyContentItem(item);

    if (classified.primaryStatus === 'published_enabled') {
      publishedEnabledCount += 1;
      if (classified.hasPendingDraftChanges) {
        publishedWithPendingDraftCount += 1;
      } else {
        publishedInSyncCount += 1;
      }
    } else if (classified.primaryStatus === 'published_disabled') {
      publishedDisabledCount += 1;
      if (classified.hasPendingDraftChanges) {
        publishedWithPendingDraftCount += 1;
      }
    } else if (classified.primaryStatus === 'draft_only') {
      draftOnlyCount += 1;
    } else if (classified.primaryStatus === 'archived') {
      archivedCount += 1;
    } else {
      unknownCount += 1;
    }

    if (classified.contentType === 'unknown') {
      unknownContentTypeCount += 1;
      continue;
    }

    const bucket = perTypeMap.get(classified.contentType);
    if (!bucket) {
      continue;
    }

    bucket.total += 1;
    if (classified.primaryStatus === 'published_enabled') {
      bucket.publishedEnabled += 1;
    } else if (classified.primaryStatus === 'published_disabled') {
      bucket.publishedDisabled += 1;
    } else if (classified.primaryStatus === 'draft_only') {
      bucket.draftOnly += 1;
    } else if (classified.primaryStatus === 'archived') {
      bucket.archived += 1;
    }

    if (classified.hasPendingDraftChanges) {
      bucket.publishedWithPendingDraft += 1;
    }
  }

  const byContentType: ContentTypeBreakdownEntry[] = CONTENT_TYPES.map((contentType) => {
    const stats = perTypeMap.get(contentType)!;
    return {
      contentType,
      label: CONTENT_TYPE_LABELS[contentType],
      total: stats.total,
      publishedEnabled: stats.publishedEnabled,
      publishedWithPendingDraft: stats.publishedWithPendingDraft,
      draftOnly: stats.draftOnly,
      publishedDisabled: stats.publishedDisabled,
      archived: stats.archived,
    };
  });

  return {
    totalItems: items.length,
    publishedEnabledCount,
    publishedInSyncCount,
    publishedWithPendingDraftCount,
    draftOnlyCount,
    publishedDisabledCount,
    archivedCount,
    unknownCount,
    unknownContentTypeCount,
    byContentType,
  };
}

export function summarizeMediaStatuses(
  assets: readonly MediaAssetOverviewRow[],
): MediaStatusSummary {
  const counts = new Map<CmsMediaStatus, { count: number; totalBytes: number }>();
  for (const status of MEDIA_STATUSES) {
    counts.set(status, { count: 0, totalBytes: 0 });
  }

  let totalBytes = 0;
  let unknownCount = 0;

  for (const asset of assets) {
    const safeBytes =
      typeof asset.byte_size === 'number' && Number.isFinite(asset.byte_size) && asset.byte_size >= 0
        ? asset.byte_size
        : 0;
    totalBytes += safeBytes;

    if (!isKnownMediaStatus(asset.status)) {
      unknownCount += 1;
      continue;
    }

    const bucket = counts.get(asset.status);
    if (bucket) {
      bucket.count += 1;
      bucket.totalBytes += safeBytes;
    }
  }

  const byStatus: MediaStatusCountEntry[] = MEDIA_STATUSES.map((status) => {
    const bucket = counts.get(status)!;
    return {
      status,
      label: MEDIA_STATUS_LABELS[status],
      count: bucket.count,
      totalBytes: bucket.totalBytes,
    };
  });

  return {
    totalAssets: assets.length,
    totalBytes,
    unknownCount,
    byStatus,
  };
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatActivityTimestamp(isoTimestamp: string): string {
  if (!isoTimestamp || typeof isoTimestamp !== 'string') {
    return 'Timestamp unavailable';
  }

  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return 'Timestamp unavailable';
  }

  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(parsed) + ' UTC';
}

const AUDIT_EVENT_LABELS: Readonly<Record<CmsAuditEventType, string>> = {
  content_published: 'Content published',
  content_unpublished: 'Content unpublished',
  media_promoted: 'Media promoted to public',
  media_archived: 'Media archived',
  media_deletion_requested: 'Media deletion requested',
  media_deleted: 'Media deleted',
};

export function formatAuditEventLabel(eventType: string): string {
  if (eventType in AUDIT_EVENT_LABELS) {
    return AUDIT_EVENT_LABELS[eventType as CmsAuditEventType];
  }
  return 'System activity';
}

export function buildRecentActivityFeed(
  auditEvents: readonly AuditEventOverviewRow[],
  revisions: readonly ContentRevisionOverviewRow[],
  items: readonly ContentItemOverviewRow[],
  limit = 10,
): RecentActivityEntry[] {
  const itemById = new Map<string, ContentItemOverviewRow>();
  for (const item of items) {
    itemById.set(item.id, item);
  }

  const entries: Array<RecentActivityEntry & { readonly sortTimeMs: number }> = [];

  for (const event of auditEvents) {
    const matchedItem = event.content_item_id ? itemById.get(event.content_item_id) : undefined;
    let targetLabel = 'System record';
    if (matchedItem) {
      targetLabel = formatSafeItemLabel(matchedItem);
    } else if (event.media_asset_id) {
      targetLabel = 'Media asset';
    } else if (event.content_item_id) {
      targetLabel = 'Content item';
    }

    const parsedMs = Date.parse(event.created_at);
    entries.push({
      id: `audit-${event.id}`,
      source: 'audit_event',
      actionLabel: formatAuditEventLabel(event.event_type),
      targetLabel,
      createdAt: event.created_at,
      formattedTimestamp: formatActivityTimestamp(event.created_at),
      sortTimeMs: Number.isNaN(parsedMs) ? -1 : parsedMs,
    });
  }

  for (const revision of revisions) {
    const matchedItem = itemById.get(revision.content_item_id);
    const targetLabel = matchedItem ? formatSafeItemLabel(matchedItem) : 'Content item';
    const revNum =
      typeof revision.revision_number === 'number' && Number.isFinite(revision.revision_number)
        ? `Revision #${revision.revision_number} saved`
        : 'Revision saved';

    const parsedMs = Date.parse(revision.created_at);
    entries.push({
      id: `revision-${revision.id}`,
      source: 'content_revision',
      actionLabel: revNum,
      targetLabel,
      createdAt: revision.created_at,
      formattedTimestamp: formatActivityTimestamp(revision.created_at),
      sortTimeMs: Number.isNaN(parsedMs) ? -1 : parsedMs,
    });
  }

  entries.sort((a, b) => {
    if (b.sortTimeMs !== a.sortTimeMs) {
      return b.sortTimeMs - a.sortTimeMs;
    }
    if (a.source !== b.source) {
      return a.source === 'audit_event' ? -1 : 1;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const safeLimit = Math.max(0, limit);
  return entries.slice(0, safeLimit).map(({ sortTimeMs: _sortTimeMs, ...rest }) => rest);
}
