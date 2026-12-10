import {
  PORTFOLIO_SCHEMA_VERSION,
  PortfolioValidationError,
  validateExperienceItem,
  type ExperienceItem,
  type PublishedPortfolioData,
} from '@shaijo-portfolio/content-schema';
import type { CmsContentItemRow, CmsContentRevisionRow } from './contentQueries';
import {
  classifyContentItem,
  type ClassifiedContentItem,
} from './statusSummary';

export const EXPERIENCE_SCHEMA_VERSION = PORTFOLIO_SCHEMA_VERSION;

export const KNOWN_EXPERIENCE_PAYLOAD_KEYS = new Set<string>([
  'roleTitle',
  'company',
  'employmentType',
  'location',
  'startDate',
  'endDate',
  'isCurrent',
  'periodLabel',
  'summary',
  'highlights',
  'stack',
]);

export interface ParsedExperienceRevisionInspection {
  readonly validExperience: ExperienceItem | null;
  readonly validationIssues: readonly string[];
  readonly isMalformedJson: boolean;
  readonly roleTitle: string | null;
  readonly company: string | null;
  readonly employmentType: string | null;
  readonly location: string | null;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly isCurrent: boolean | null;
  readonly periodLabel: string | null;
  readonly summary: string | null;
  readonly highlights: readonly string[];
  readonly stack: readonly string[];
  readonly extraLegacyKeys: readonly string[];
  readonly rawPayloadJson: string;
}

export interface CmsExperienceListEntry {
  readonly item: CmsContentItemRow;
  readonly status: ClassifiedContentItem;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftInspection: ParsedExperienceRevisionInspection | null;
  readonly publishedInspection: ParsedExperienceRevisionInspection | null;
  readonly displayRoleTitle: string;
  readonly displayCompany: string | null;
  readonly displayPeriodLabel: string | null;
  readonly displayLocation: string | null;
  readonly isCurrent: boolean | null;
  readonly effectiveSortOrder: number;
  readonly lastModifiedAt: string;
}

export type CmsExperiencePublicationFilter =
  | 'all'
  | 'published_enabled'
  | 'pending_draft'
  | 'draft_only'
  | 'published_disabled'
  | 'archived';

export type CmsExperienceCurrentFilter = 'all' | 'current' | 'past';

export type CmsExperienceSortKey = 'display_order' | 'recent' | 'role_asc';

export interface CmsExperienceFilterState {
  readonly search: string;
  readonly status: CmsExperiencePublicationFilter;
  readonly currentFilter: CmsExperienceCurrentFilter;
}

export const DEFAULT_EXPERIENCE_FILTERS: CmsExperienceFilterState = {
  search: '',
  status: 'all',
  currentFilter: 'all',
};

export interface ExperienceDraftFormValues {
  readonly roleTitle: string;
  readonly company: string;
  readonly employmentType: string;
  readonly location: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly isCurrent: boolean;
  readonly periodLabel: string;
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly stack: readonly string[];
  readonly draftSortOrder: string;
  readonly draftIsEnabled: boolean;
}

export interface LegacyExperienceNotice {
  readonly hasLegacyIssues: boolean;
  readonly extraLegacyKeys: readonly string[];
  readonly validationIssues: readonly string[];
  readonly malformedPayload: boolean;
}

export interface ExperienceDiffField {
  readonly label: string;
  readonly publishedValue: string;
  readonly draftValue: string;
  readonly differs: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .map((entry) => entry.trim());
}

function formatSafeRawJson(payload: unknown): string {
  try {
    return JSON.stringify(payload ?? null, null, 2) ?? 'null';
  } catch {
    return '[Unserializable payload]';
  }
}

export function createEmptyExperienceDraftForm(): ExperienceDraftFormValues {
  return {
    roleTitle: '',
    company: '',
    employmentType: '',
    location: '',
    startDate: '',
    endDate: '',
    isCurrent: false,
    periodLabel: '',
    summary: '',
    highlights: [''],
    stack: [''],
    draftSortOrder: '0',
    draftIsEnabled: true,
  };
}

export function parseExperienceRevisionPayload(
  revision: CmsContentRevisionRow,
  context: {
    readonly itemId: string;
    readonly sortOrder: number | null;
  },
): ParsedExperienceRevisionInspection {
  const rawPayloadJson = formatSafeRawJson(revision.payload);

  if (!isPlainRecord(revision.payload)) {
    return {
      validExperience: null,
      validationIssues: ['Revision payload is not a JSON object.'],
      isMalformedJson: true,
      roleTitle: null,
      company: null,
      employmentType: null,
      location: null,
      startDate: null,
      endDate: null,
      isCurrent: null,
      periodLabel: null,
      summary: null,
      highlights: [],
      stack: [],
      extraLegacyKeys: [],
      rawPayloadJson,
    };
  }

  const p = revision.payload;
  const extraLegacyKeys = Object.keys(p).filter(
    (key) => !KNOWN_EXPERIENCE_PAYLOAD_KEYS.has(key),
  );
  const candidate = {
    ...p,
    id: context.itemId,
    sortOrder: context.sortOrder ?? 0,
  };

  let validExperience: ExperienceItem | null = null;
  const validationIssues: string[] = [];

  try {
    validExperience = validateExperienceItem(candidate);
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      validationIssues.push(...err.issues);
    } else {
      validationIssues.push('Experience payload failed schema validation.');
    }
  }

  return {
    validExperience,
    validationIssues,
    isMalformedJson: false,
    roleTitle: asNonEmptyString(p.roleTitle),
    company: asNonEmptyString(p.company),
    employmentType: asNonEmptyString(p.employmentType),
    location: asNonEmptyString(p.location),
    startDate: asNonEmptyString(p.startDate),
    endDate: asNonEmptyString(p.endDate),
    isCurrent: typeof p.isCurrent === 'boolean' ? p.isCurrent : null,
    periodLabel: asNonEmptyString(p.periodLabel),
    summary: asNonEmptyString(p.summary),
    highlights: asStringArray(p.highlights),
    stack: asStringArray(p.stack),
    extraLegacyKeys,
    rawPayloadJson,
  };
}

export function buildExperienceListEntry(
  item: CmsContentItemRow,
  revisionsById: ReadonlyMap<string, CmsContentRevisionRow>,
): CmsExperienceListEntry {
  const status = classifyContentItem(item);
  const draftRevision = item.draft_revision_id
    ? revisionsById.get(item.draft_revision_id) ?? null
    : null;
  const publishedRevision = item.published_revision_id
    ? revisionsById.get(item.published_revision_id) ?? null
    : null;

  const draftInspection = draftRevision
    ? parseExperienceRevisionPayload(draftRevision, {
        itemId: item.id,
        sortOrder: item.draft_sort_order ?? item.published_sort_order,
      })
    : null;
  const publishedInspection = publishedRevision
    ? parseExperienceRevisionPayload(publishedRevision, {
        itemId: item.id,
        sortOrder: item.published_sort_order ?? item.draft_sort_order,
      })
    : null;

  const displayRoleTitle =
    draftInspection?.roleTitle ??
    publishedInspection?.roleTitle ??
    `Experience (${item.id.slice(0, 8)})`;

  const displayCompany = draftInspection?.company ?? publishedInspection?.company ?? null;
  const displayPeriodLabel =
    draftInspection?.periodLabel ?? publishedInspection?.periodLabel ?? null;
  const displayLocation =
    draftInspection?.location ?? publishedInspection?.location ?? null;
  const isCurrent = draftInspection?.isCurrent ?? publishedInspection?.isCurrent ?? null;

  return {
    item,
    status,
    draftRevision,
    publishedRevision,
    draftInspection,
    publishedInspection,
    displayRoleTitle,
    displayCompany,
    displayPeriodLabel,
    displayLocation,
    isCurrent,
    effectiveSortOrder:
      item.draft_sort_order ?? item.published_sort_order ?? Number.MAX_SAFE_INTEGER,
    lastModifiedAt: draftRevision?.created_at ?? item.updated_at,
  };
}

export function hasActiveExperienceFilters(filters: CmsExperienceFilterState): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.status !== 'all' ||
    filters.currentFilter !== 'all'
  );
}

export function filterExperienceEntries(
  entries: readonly CmsExperienceListEntry[],
  filters: CmsExperienceFilterState,
): CmsExperienceListEntry[] {
  const q = filters.search.trim().toLowerCase();

  return entries.filter((entry) => {
    if (q) {
      const searchable = [
        entry.displayRoleTitle,
        entry.displayCompany ?? '',
        entry.displayLocation ?? '',
        entry.displayPeriodLabel ?? '',
        entry.draftInspection?.summary ?? '',
        ...(entry.draftInspection?.stack ?? []),
      ]
        .join(' ')
        .toLowerCase();

      if (!searchable.includes(q)) {
        return false;
      }
    }

    if (filters.status === 'pending_draft') {
      if (!entry.status.hasPendingDraftChanges) {
        return false;
      }
    } else if (filters.status !== 'all' && entry.status.primaryStatus !== filters.status) {
      return false;
    }

    if (filters.currentFilter === 'current' && entry.isCurrent !== true) {
      return false;
    }
    if (filters.currentFilter === 'past' && entry.isCurrent !== false) {
      return false;
    }

    return true;
  });
}

export function sortExperienceEntries(
  entries: readonly CmsExperienceListEntry[],
  sortKey: CmsExperienceSortKey,
): CmsExperienceListEntry[] {
  return [...entries].sort((a, b) => {
    if (sortKey === 'role_asc') {
      return (
        a.displayRoleTitle.localeCompare(b.displayRoleTitle, undefined, {
          sensitivity: 'base',
        }) ||
        (a.displayCompany ?? '').localeCompare(b.displayCompany ?? '', undefined, {
          sensitivity: 'base',
        }) ||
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

    return (
      a.effectiveSortOrder - b.effectiveSortOrder ||
      a.displayRoleTitle.localeCompare(b.displayRoleTitle, undefined, {
        sensitivity: 'base',
      }) ||
      a.item.id.localeCompare(b.item.id)
    );
  });
}

export function initializeFormFromExperienceDraft(params: {
  readonly item: CmsContentItemRow;
  readonly draftRevision: CmsContentRevisionRow | null;
}): {
  readonly values: ExperienceDraftFormValues;
  readonly legacyNotice: LegacyExperienceNotice;
} {
  const { item, draftRevision } = params;
  const payload = draftRevision?.payload;

  if (!draftRevision || !isPlainRecord(payload)) {
    return {
      values: {
        ...createEmptyExperienceDraftForm(),
        draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
        draftIsEnabled: item.draft_is_enabled ?? true,
      },
      legacyNotice: {
        hasLegacyIssues: true,
        extraLegacyKeys: [],
        validationIssues: [
          draftRevision
            ? 'Stored draft revision payload is missing or not a JSON object.'
            : 'Experience item has no draft revision payload yet.',
        ],
        malformedPayload: true,
      },
    };
  }

  const inspection = parseExperienceRevisionPayload(draftRevision, {
    itemId: item.id,
    sortOrder: item.draft_sort_order ?? item.published_sort_order,
  });

  const values: ExperienceDraftFormValues = {
    roleTitle: asTrimmedString(payload.roleTitle),
    company: asTrimmedString(payload.company),
    employmentType: asTrimmedString(payload.employmentType),
    location: asTrimmedString(payload.location),
    startDate: asTrimmedString(payload.startDate),
    endDate: asTrimmedString(payload.endDate),
    isCurrent: payload.isCurrent === true,
    periodLabel: asTrimmedString(payload.periodLabel),
    summary: asTrimmedString(payload.summary),
    highlights: inspection.highlights.length > 0 ? [...inspection.highlights] : [''],
    stack: inspection.stack.length > 0 ? [...inspection.stack] : [''],
    draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
    draftIsEnabled: item.draft_is_enabled ?? true,
  };

  return {
    values,
    legacyNotice: {
      hasLegacyIssues:
        inspection.extraLegacyKeys.length > 0 || inspection.validationIssues.length > 0,
      extraLegacyKeys: inspection.extraLegacyKeys,
      validationIssues: inspection.validationIssues,
      malformedPayload: false,
    },
  };
}

export function buildAndValidateExperienceDraftPayload(
  values: ExperienceDraftFormValues,
  contentItemId: string | null,
):
  | {
      readonly ok: true;
      readonly payload: Record<string, unknown>;
      readonly draftSortOrder: number;
      readonly draftIsEnabled: boolean;
      readonly validatedExperience: ExperienceItem;
    }
  | {
      readonly ok: false;
      readonly issues: readonly string[];
    } {
  const issues: string[] = [];

  const trimmedSortOrder = values.draftSortOrder.trim();
  const parsedSortOrder =
    trimmedSortOrder === '' ? Number.NaN : Number(trimmedSortOrder);
  if (
    !Number.isInteger(parsedSortOrder) ||
    parsedSortOrder < 0 ||
    !/^\d+$/.test(trimmedSortOrder)
  ) {
    issues.push('Display sort order must be a non-negative integer (0, 1, 2, …).');
  }

  const cleanedHighlights = values.highlights
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const cleanedStack = values.stack
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  const trimmedEndDate = values.endDate.trim();
  if (values.isCurrent && trimmedEndDate.length > 0) {
    issues.push('End date must be cleared when Current Role is enabled.');
  }

  const payload: Record<string, unknown> = {
    roleTitle: values.roleTitle.trim(),
    company: values.company.trim(),
    location: values.location.trim(),
    isCurrent: values.isCurrent,
    periodLabel: values.periodLabel.trim(),
    summary: values.summary.trim(),
    highlights: cleanedHighlights,
    stack: cleanedStack,
  };

  if (values.employmentType.trim().length > 0) {
    payload.employmentType = values.employmentType.trim();
  }
  if (values.startDate.trim().length > 0) {
    payload.startDate = values.startDate.trim();
  }
  if (!values.isCurrent && trimmedEndDate.length > 0) {
    payload.endDate = trimmedEndDate;
  }

  const candidate: Record<string, unknown> = {
    ...payload,
    id: contentItemId ?? '00000000-0000-4000-8000-000000000000',
    sortOrder: Number.isInteger(parsedSortOrder) && parsedSortOrder >= 0 ? parsedSortOrder : 0,
  };

  try {
    const validatedExperience = validateExperienceItem(candidate);
    if (issues.length > 0) {
      return { ok: false, issues };
    }
    return {
      ok: true,
      payload,
      draftSortOrder: parsedSortOrder,
      draftIsEnabled: values.draftIsEnabled,
      validatedExperience,
    };
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      return { ok: false, issues: [...issues, ...err.issues] };
    }
    return {
      ok: false,
      issues: [...issues, 'Experience draft payload failed validation.'],
    };
  }
}

export function buildExperienceDraftVsPublishedComparison(
  item: CmsContentItemRow,
  draftRevision: CmsContentRevisionRow | null,
  publishedRevision: CmsContentRevisionRow | null,
): ExperienceDiffField[] {
  const draftParsed = draftRevision
    ? parseExperienceRevisionPayload(draftRevision, {
        itemId: item.id,
        sortOrder: item.draft_sort_order,
      })
    : null;
  const publishedParsed = publishedRevision
    ? parseExperienceRevisionPayload(publishedRevision, {
        itemId: item.id,
        sortOrder: item.published_sort_order,
      })
    : null;

  const formatList = (values: readonly string[] | undefined): string =>
    values && values.length > 0 ? values.join(' · ') : '—';
  const formatFlag = (value: boolean | null | undefined): string =>
    value === true ? 'Yes' : value === false ? 'No' : '—';

  const rows: Array<{ label: string; pub: string; drf: string }> = [
    {
      label: 'Revision Pointer',
      pub: publishedRevision ? `Revision #${publishedRevision.revision_number}` : 'Not published',
      drf: draftRevision ? `Revision #${draftRevision.revision_number}` : 'None',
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
      label: 'Role Title',
      pub: publishedParsed?.roleTitle ?? '—',
      drf: draftParsed?.roleTitle ?? '—',
    },
    {
      label: 'Company',
      pub: publishedParsed?.company ?? '—',
      drf: draftParsed?.company ?? '—',
    },
    {
      label: 'Period Label',
      pub: publishedParsed?.periodLabel ?? '—',
      drf: draftParsed?.periodLabel ?? '—',
    },
    {
      label: 'Current Role',
      pub: formatFlag(publishedParsed?.isCurrent),
      drf: formatFlag(draftParsed?.isCurrent),
    },
    {
      label: 'Highlights',
      pub: formatList(publishedParsed?.highlights),
      drf: formatList(draftParsed?.highlights),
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
    differs: row.pub !== row.drf,
  }));
}

export function buildExperiencePreviewPortfolio(
  experienceItem: ExperienceItem,
): PublishedPortfolioData {
  return {
    schemaVersion: PORTFOLIO_SCHEMA_VERSION,
    siteSettings: {
      siteName: 'Portfolio Studio Preview',
      defaultSeoTitle: 'Experience Preview',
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
    experience: [experienceItem],
    skillCategories: [],
    education: [],
    certifications: [],
    articles: [],
    socialLinks: [],
    contactLinks: [],
    sectionConfiguration: {
      sections: [
        {
          key: 'experience',
          enabled: true,
          order: 0,
          layoutVariant: 'timeline',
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
