import {
  PORTFOLIO_SCHEMA_VERSION,
  PROJECT_CATEGORIES,
  PortfolioValidationError,
  validateProjectItem,
  type CaseStudyMechanism,
  type ProjectCategory,
  type ProjectItem,
} from '@shaijo-portfolio/content-schema';
import {
  classifyContentItem,
  type ClassifiedContentItem,
  type ContentItemOverviewRow,
} from './statusSummary';

export interface CmsProjectItemRow extends ContentItemOverviewRow {
  readonly created_at: string;
}

export interface CmsProjectRevisionRow {
  readonly id: string;
  readonly content_item_id: string;
  readonly revision_number: number;
  readonly schema_version: number;
  readonly payload: unknown;
  readonly created_at: string;
  readonly created_by: string | null;
}

export interface ParsedRevisionInspection {
  readonly validProject: ProjectItem | null;
  readonly validationIssues: readonly string[];
  readonly isMalformedJson: boolean;
  readonly title: string | null;
  readonly subtitle: string | null;
  readonly category: string | null;
  readonly projectType: string | null;
  readonly role: string | null;
  readonly periodLabel: string | null;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly featured: boolean | null;
  readonly summary: string | null;
  readonly architectureHighlights: readonly string[];
  readonly stack: readonly string[];
  readonly repositoryUrl: string | null;
  readonly liveUrl: string | null;
  readonly diagramKey: string | null;
  readonly coverMediaUrl: string | null;
  readonly coverMediaAlt: string | null;
  readonly caseStudyProblem: string | null;
  readonly caseStudySolution: string | null;
  readonly caseStudyMechanisms: readonly CaseStudyMechanism[];
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly rawPayloadJson: string;
}

export interface CmsProjectListEntry {
  readonly item: CmsProjectItemRow;
  readonly status: ClassifiedContentItem;
  readonly draftRevision: CmsProjectRevisionRow | null;
  readonly publishedRevision: CmsProjectRevisionRow | null;
  readonly draftInspection: ParsedRevisionInspection | null;
  readonly publishedInspection: ParsedRevisionInspection | null;
  readonly displayTitle: string;
  readonly publishedTitle: string | null;
  readonly displaySubtitle: string | null;
  readonly category: string | null;
  readonly featured: boolean | null;
  readonly publishedFeatured: boolean | null;
  readonly displaySlug: string;
  readonly effectiveSortOrder: number;
  readonly lastModifiedAt: string;
}

export type CmsProjectPublicationFilter =
  | 'all'
  | 'published_enabled'
  | 'pending_draft'
  | 'draft_only'
  | 'published_disabled'
  | 'archived';

export type CmsProjectCategoryFilter = 'all' | ProjectCategory;

export type CmsProjectFeaturedFilter = 'all' | 'featured' | 'non_featured';

export type CmsProjectSortKey = 'display_order' | 'recent' | 'title_asc';

export interface CmsProjectFilterState {
  readonly search: string;
  readonly publicationStatus: CmsProjectPublicationFilter;
  readonly category: CmsProjectCategoryFilter;
  readonly featured: CmsProjectFeaturedFilter;
}

export const DEFAULT_PROJECT_FILTERS: CmsProjectFilterState = {
  search: '',
  publicationStatus: 'all',
  category: 'all',
  featured: 'all',
};

export interface DraftVsPublishedDiffField {
  readonly label: string;
  readonly publishedValue: string;
  readonly draftValue: string;
  readonly isDifferent: boolean;
}

const PROJECT_CATEGORY_SET = new Set<string>(PROJECT_CATEGORIES);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function readOptionalStringArray(
  record: Record<string, unknown>,
  key: string,
): readonly string[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? 'null';
  } catch {
    return '[Unserializable payload]';
  }
}

function sanitizeOptionalNulls(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeOptionalNulls(entry));
  }
  if (isPlainRecord(value)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined || entry === null) {
        continue;
      }
      cleaned[key] = sanitizeOptionalNulls(entry);
    }
    return cleaned;
  }
  return value;
}

export function isKnownProjectCategory(value: string | null): value is ProjectCategory {
  return value !== null && PROJECT_CATEGORY_SET.has(value);
}

/**
 * Parses and validates a historical project revision payload strictly using its own JSONB data.
 * Never mixes another revision's payload or throws on malformed records.
 */
export function parseProjectRevisionPayload(
  revision: CmsProjectRevisionRow,
  context: {
    readonly itemId: string;
    readonly slug: string | null;
    readonly sortOrder: number | null;
  },
): ParsedRevisionInspection {
  const rawPayload = revision.payload;
  const rawPayloadJson = safeJsonStringify(rawPayload);

  if (!isPlainRecord(rawPayload)) {
    return {
      validProject: null,
      validationIssues: ['Revision payload is missing or not a JSON object.'],
      isMalformedJson: true,
      title: null,
      subtitle: null,
      category: null,
      projectType: null,
      role: null,
      periodLabel: null,
      startDate: null,
      endDate: null,
      featured: null,
      summary: null,
      architectureHighlights: [],
      stack: [],
      repositoryUrl: null,
      liveUrl: null,
      diagramKey: null,
      coverMediaUrl: null,
      coverMediaAlt: null,
      caseStudyProblem: null,
      caseStudySolution: null,
      caseStudyMechanisms: [],
      seoTitle: null,
      seoDescription: null,
      rawPayloadJson,
    };
  }

  const candidateSlug =
    typeof rawPayload.slug === 'string' && rawPayload.slug.trim().length > 0
      ? rawPayload.slug.trim()
      : context.slug ?? '';
  const candidateSortOrder =
    typeof rawPayload.sortOrder === 'number' && Number.isInteger(rawPayload.sortOrder)
      ? rawPayload.sortOrder
      : context.sortOrder ?? 0;

  const cleanedPayload = sanitizeOptionalNulls(rawPayload) as Record<string, unknown>;
  const validationCandidate: Record<string, unknown> = {
    ...cleanedPayload,
    id: context.itemId,
    slug: candidateSlug,
    sortOrder: candidateSortOrder,
  };

  let validProject: ProjectItem | null = null;
  const validationIssues: string[] = [];

  if (revision.schema_version !== PORTFOLIO_SCHEMA_VERSION) {
    validationIssues.push(
      `Unsupported revision schema_version ${String(revision.schema_version)} (expected ${PORTFOLIO_SCHEMA_VERSION}).`,
    );
  }

  try {
    const validated = validateProjectItem(validationCandidate);
    if (validationIssues.length === 0) {
      validProject = validated;
    }
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      validationIssues.push(...err.issues);
    } else {
      validationIssues.push('Unexpected project revision validation failure.');
    }
  }

  const caseStudy = isPlainRecord(rawPayload.caseStudy) ? rawPayload.caseStudy : null;
  const coverMedia = isPlainRecord(rawPayload.coverMedia) ? rawPayload.coverMedia : null;
  const seo = isPlainRecord(rawPayload.seo) ? rawPayload.seo : null;
  const mechanisms: CaseStudyMechanism[] = [];
  if (caseStudy && Array.isArray(caseStudy.keyMechanisms)) {
    for (const item of caseStudy.keyMechanisms) {
      if (
        isPlainRecord(item) &&
        typeof item.label === 'string' &&
        item.label.trim().length > 0 &&
        typeof item.detail === 'string' &&
        item.detail.trim().length > 0
      ) {
        mechanisms.push({
          label: item.label.trim(),
          detail: item.detail.trim(),
        });
      }
    }
  }

  return {
    validProject,
    validationIssues,
    isMalformedJson: false,
    title: readOptionalString(rawPayload, 'title'),
    subtitle: readOptionalString(rawPayload, 'subtitle'),
    category: readOptionalString(rawPayload, 'category'),
    projectType: readOptionalString(rawPayload, 'projectType'),
    role: readOptionalString(rawPayload, 'role'),
    periodLabel: readOptionalString(rawPayload, 'periodLabel'),
    startDate: readOptionalString(rawPayload, 'startDate'),
    endDate: readOptionalString(rawPayload, 'endDate'),
    featured: typeof rawPayload.featured === 'boolean' ? rawPayload.featured : null,
    summary: readOptionalString(rawPayload, 'summary'),
    architectureHighlights: readOptionalStringArray(rawPayload, 'architectureHighlights'),
    stack: readOptionalStringArray(rawPayload, 'stack'),
    repositoryUrl: readOptionalString(rawPayload, 'repositoryUrl'),
    liveUrl: readOptionalString(rawPayload, 'liveUrl'),
    diagramKey: readOptionalString(rawPayload, 'diagramKey'),
    coverMediaUrl: coverMedia ? readOptionalString(coverMedia, 'url') : null,
    coverMediaAlt: coverMedia ? readOptionalString(coverMedia, 'altText') : null,
    caseStudyProblem: caseStudy ? readOptionalString(caseStudy, 'problem') : null,
    caseStudySolution: caseStudy ? readOptionalString(caseStudy, 'solution') : null,
    caseStudyMechanisms: mechanisms,
    seoTitle: seo ? readOptionalString(seo, 'title') : null,
    seoDescription: seo ? readOptionalString(seo, 'description') : null,
    rawPayloadJson,
  };
}

function maxTimestampIso(primary: string, secondary: string | null): string {
  if (!secondary) {
    return primary;
  }
  const primaryMs = Date.parse(primary);
  const secondaryMs = Date.parse(secondary);
  if (Number.isNaN(primaryMs)) {
    return secondary;
  }
  if (Number.isNaN(secondaryMs)) {
    return primary;
  }
  return secondaryMs > primaryMs ? secondary : primary;
}

export function buildProjectListEntry(
  item: CmsProjectItemRow,
  revisionsById: ReadonlyMap<string, CmsProjectRevisionRow>,
): CmsProjectListEntry {
  const status = classifyContentItem(item);
  const draftRevision = item.draft_revision_id
    ? revisionsById.get(item.draft_revision_id) ?? null
    : null;
  const publishedRevision = item.published_revision_id
    ? revisionsById.get(item.published_revision_id) ?? null
    : null;

  const draftInspection = draftRevision
    ? parseProjectRevisionPayload(draftRevision, {
        itemId: item.id,
        slug: item.draft_slug ?? item.published_slug,
        sortOrder: item.draft_sort_order ?? item.published_sort_order,
      })
    : null;

  const publishedInspection = publishedRevision
    ? parseProjectRevisionPayload(publishedRevision, {
        itemId: item.id,
        slug: item.published_slug ?? item.draft_slug,
        sortOrder: item.published_sort_order ?? item.draft_sort_order,
      })
    : null;

  const displaySlug = item.draft_slug?.trim() || item.published_slug?.trim() || '';
  const displayTitle =
    draftInspection?.title ??
    publishedInspection?.title ??
    (displaySlug || `Project (${item.id.slice(0, 8)})`);
  const publishedTitle = publishedInspection?.title ?? null;
  const displaySubtitle =
    draftInspection?.subtitle ?? publishedInspection?.subtitle ?? null;
  const category = draftInspection?.category ?? publishedInspection?.category ?? null;
  const featured = draftInspection?.featured ?? publishedInspection?.featured ?? null;
  const publishedFeatured = publishedInspection?.featured ?? null;

  const effectiveSortOrder =
    item.draft_sort_order ?? item.published_sort_order ?? Number.MAX_SAFE_INTEGER;
  const lastModifiedAt = maxTimestampIso(item.updated_at, draftRevision?.created_at ?? null);

  return {
    item,
    status,
    draftRevision,
    publishedRevision,
    draftInspection,
    publishedInspection,
    displayTitle,
    publishedTitle,
    displaySubtitle,
    category,
    featured,
    publishedFeatured,
    displaySlug,
    effectiveSortOrder,
    lastModifiedAt,
  };
}

export function hasActiveProjectFilters(filters: CmsProjectFilterState): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.publicationStatus !== 'all' ||
    filters.category !== 'all' ||
    filters.featured !== 'all'
  );
}

export function filterProjectEntries(
  entries: readonly CmsProjectListEntry[],
  filters: CmsProjectFilterState,
): CmsProjectListEntry[] {
  const query = filters.search.trim().toLowerCase();

  return entries.filter((entry) => {
    if (query.length > 0) {
      const haystacks = [
        entry.displayTitle,
        entry.publishedTitle ?? '',
        entry.item.draft_slug ?? '',
        entry.item.published_slug ?? '',
        entry.category ?? '',
      ];
      const matchesQuery = haystacks.some((value) =>
        value.toLowerCase().includes(query),
      );
      if (!matchesQuery) {
        return false;
      }
    }

    if (filters.publicationStatus !== 'all') {
      if (filters.publicationStatus === 'pending_draft') {
        if (!entry.status.hasPendingDraftChanges) {
          return false;
        }
      } else if (entry.status.primaryStatus !== filters.publicationStatus) {
        return false;
      }
    }

    if (filters.category !== 'all' && entry.category !== filters.category) {
      return false;
    }

    if (filters.featured === 'featured' && entry.featured !== true) {
      return false;
    }
    if (filters.featured === 'non_featured' && entry.featured !== false) {
      return false;
    }

    return true;
  });
}

export function sortProjectEntries(
  entries: readonly CmsProjectListEntry[],
  sortKey: CmsProjectSortKey,
): CmsProjectListEntry[] {
  return [...entries].sort((a, b) => {
    if (sortKey === 'title_asc') {
      return (
        a.displayTitle.localeCompare(b.displayTitle, undefined, { sensitivity: 'base' }) ||
        a.displaySlug.localeCompare(b.displaySlug) ||
        a.item.id.localeCompare(b.item.id)
      );
    }

    if (sortKey === 'recent') {
      const aMs = Date.parse(a.lastModifiedAt);
      const bMs = Date.parse(b.lastModifiedAt);
      const safeAMs = Number.isNaN(aMs) ? 0 : aMs;
      const safeBMs = Number.isNaN(bMs) ? 0 : bMs;
      return (
        safeBMs - safeAMs ||
        a.effectiveSortOrder - b.effectiveSortOrder ||
        a.item.id.localeCompare(b.item.id)
      );
    }

    // Default: 'display_order'
    return (
      a.effectiveSortOrder - b.effectiveSortOrder ||
      a.displayTitle.localeCompare(b.displayTitle, undefined, { sensitivity: 'base' }) ||
      a.displaySlug.localeCompare(b.displaySlug) ||
      a.item.id.localeCompare(b.item.id)
    );
  });
}

export function buildDraftVsPublishedComparison(
  item: CmsProjectItemRow,
  draftRevision: CmsProjectRevisionRow | null,
  publishedRevision: CmsProjectRevisionRow | null,
): DraftVsPublishedDiffField[] {
  const draftParsed = draftRevision
    ? parseProjectRevisionPayload(draftRevision, {
        itemId: item.id,
        slug: item.draft_slug,
        sortOrder: item.draft_sort_order,
      })
    : null;
  const publishedParsed = publishedRevision
    ? parseProjectRevisionPayload(publishedRevision, {
        itemId: item.id,
        slug: item.published_slug,
        sortOrder: item.published_sort_order,
      })
    : null;

  const formatList = (values: readonly string[] | undefined): string =>
    values && values.length > 0 ? values.join(', ') : '—';
  const formatFlag = (value: boolean | null | undefined): string =>
    value === true ? 'Yes' : value === false ? 'No' : '—';

  const rows: Array<{ label: string; pub: string; drf: string }> = [
    {
      label: 'Revision Pointer',
      pub: publishedRevision ? `Revision #${publishedRevision.revision_number}` : 'Not published',
      drf: draftRevision ? `Revision #${draftRevision.revision_number}` : 'None',
    },
    {
      label: 'Slug',
      pub: item.published_slug ?? '—',
      drf: item.draft_slug ?? '—',
    },
    {
      label: 'Sort Order',
      pub: item.published_sort_order !== null ? String(item.published_sort_order) : '—',
      drf: item.draft_sort_order !== null ? String(item.draft_sort_order) : '—',
    },
    {
      label: 'Enabled Visibility',
      pub: formatFlag(item.published_is_enabled),
      drf: formatFlag(item.draft_is_enabled),
    },
    {
      label: 'Title',
      pub: publishedParsed?.title ?? '—',
      drf: draftParsed?.title ?? '—',
    },
    {
      label: 'Category',
      pub: publishedParsed?.category ?? '—',
      drf: draftParsed?.category ?? '—',
    },
    {
      label: 'Featured',
      pub: formatFlag(publishedParsed?.featured),
      drf: formatFlag(draftParsed?.featured),
    },
    {
      label: 'Summary',
      pub: publishedParsed?.summary ?? '—',
      drf: draftParsed?.summary ?? '—',
    },
    {
      label: 'Stack',
      pub: formatList(publishedParsed?.stack),
      drf: formatList(draftParsed?.stack),
    },
  ];

  return rows.map((row) => ({
    label: row.label,
    publishedValue: row.pub,
    draftValue: row.drf,
    isDifferent: row.pub !== row.drf,
  }));
}

export function formatRevisionAuthor(
  createdBy: string | null,
  currentUser: { readonly id: string; readonly email?: string | null } | null,
): string {
  if (!createdBy) {
    return 'System / unrecorded';
  }
  if (currentUser && createdBy === currentUser.id) {
    return currentUser.email ? `Owner (${currentUser.email})` : `Owner (${createdBy})`;
  }
  return `User ${createdBy}`;
}
