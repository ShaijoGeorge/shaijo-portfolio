import {
  PORTFOLIO_SCHEMA_VERSION,
  PortfolioValidationError,
  validateEducationItem,
  type EducationItem,
  type PublishedPortfolioData,
} from '@shaijo-portfolio/content-schema';
import {
  createBasePreviewPortfolio,
  type CmsContentItemRow,
  type CmsContentRevisionRow,
} from './contentQueries';
import type { ClassifiedContentItem } from './statusSummary';

export const EDUCATION_SCHEMA_VERSION = PORTFOLIO_SCHEMA_VERSION;

export const KNOWN_EDUCATION_PAYLOAD_KEYS = new Set<string>([
  'degree',
  'institution',
  'fieldOfStudy',
  'location',
  'startDate',
  'endDate',
  'periodLabel',
  'details',
]);

export interface ParsedEducationRevisionInspection {
  readonly validEducation: EducationItem | null;
  readonly validationIssues: readonly string[];
  readonly isMalformedJson: boolean;
  readonly degree: string | null;
  readonly institution: string | null;
  readonly fieldOfStudy: string | null;
  readonly location: string | null;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly periodLabel: string | null;
  readonly details: string | null;
  readonly extraLegacyKeys: readonly string[];
  readonly rawPayloadJson: string;
}

export interface CmsEducationListEntry {
  readonly item: CmsContentItemRow;
  readonly status: ClassifiedContentItem;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftInspection: ParsedEducationRevisionInspection | null;
  readonly publishedInspection: ParsedEducationRevisionInspection | null;
  readonly displayDegree: string;
  readonly displayInstitution: string | null;
  readonly displayPeriodLabel: string | null;
  readonly displayLocation: string | null;
  readonly effectiveSortOrder: number;
  readonly lastModifiedAt: string;
}

export type CmsEducationPublicationFilter =
  | 'all'
  | 'published_enabled'
  | 'pending_draft'
  | 'draft_only'
  | 'published_disabled'
  | 'archived';

export type CmsEducationVisibilityFilter = 'all' | 'enabled' | 'hidden';
export type CmsEducationSortKey = 'display_order' | 'degree_asc' | 'recent';

export interface CmsEducationFilterState {
  readonly search: string;
  readonly status: CmsEducationPublicationFilter;
  readonly visibility: CmsEducationVisibilityFilter;
}

export const DEFAULT_EDUCATION_FILTERS: CmsEducationFilterState = {
  search: '',
  status: 'all',
  visibility: 'all',
};

export interface EducationDraftFormValues {
  readonly degree: string;
  readonly institution: string;
  readonly fieldOfStudy: string;
  readonly location: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly periodLabel: string;
  readonly details: string;
  readonly draftSortOrder: string;
  readonly draftIsEnabled: boolean;
}

export interface LegacyEducationNotice {
  readonly hasLegacyIssues: boolean;
  readonly extraLegacyKeys: readonly string[];
  readonly validationIssues: readonly string[];
  readonly malformedPayload: boolean;
}

export interface EducationDiffField {
  readonly label: string;
  readonly publishedValue: string;
  readonly draftValue: string;
  readonly differs: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function stringifyPayload(payload: unknown): string {
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
}

export function parseEducationRevisionPayload(
  revision: CmsContentRevisionRow,
  options: { readonly itemId: string; readonly sortOrder: number | null },
): ParsedEducationRevisionInspection {
  const rawPayload = revision.payload;
  const rawPayloadJson = stringifyPayload(rawPayload);

  if (!isPlainRecord(rawPayload)) {
    return {
      validEducation: null,
      validationIssues: ['Revision payload is not a JSON object.'],
      isMalformedJson: true,
      degree: null,
      institution: null,
      fieldOfStudy: null,
      location: null,
      startDate: null,
      endDate: null,
      periodLabel: null,
      details: null,
      extraLegacyKeys: [],
      rawPayloadJson,
    };
  }

  const extraLegacyKeys = Object.keys(rawPayload).filter(
    (key) => !KNOWN_EDUCATION_PAYLOAD_KEYS.has(key),
  );

  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawPayload)) {
    if (v !== null && v !== undefined) {
      sanitized[k] = v;
    }
  }

  const candidate: Record<string, unknown> = {
    ...sanitized,
    id: options.itemId,
    sortOrder: typeof options.sortOrder === 'number' ? options.sortOrder : -1,
  };

  let validEducation: EducationItem | null = null;
  const validationIssues: string[] = [];

  try {
    validEducation = validateEducationItem(candidate);
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      validationIssues.push(...err.issues);
    } else {
      validationIssues.push('Revision payload failed EducationItem validation.');
    }
  }

  return {
    validEducation,
    validationIssues,
    isMalformedJson: false,
    degree: cleanString(rawPayload.degree),
    institution: cleanString(rawPayload.institution),
    fieldOfStudy: cleanString(rawPayload.fieldOfStudy),
    location: cleanString(rawPayload.location),
    startDate: cleanString(rawPayload.startDate),
    endDate: cleanString(rawPayload.endDate),
    periodLabel: cleanString(rawPayload.periodLabel),
    details: cleanString(rawPayload.details),
    extraLegacyKeys,
    rawPayloadJson,
  };
}

export function filterEducationEntries(
  entries: readonly CmsEducationListEntry[],
  filters: CmsEducationFilterState,
): CmsEducationListEntry[] {
  const query = filters.search.trim().toLowerCase();

  return entries.filter((entry) => {
    if (filters.status === 'pending_draft') {
      if (!entry.status.hasPendingDraftChanges) {
        return false;
      }
    } else if (filters.status !== 'all' && entry.status.primaryStatus !== filters.status) {
      return false;
    }

    const isEnabled = entry.item.draft_is_enabled === true;
    if (filters.visibility === 'enabled' && !isEnabled) {
      return false;
    }
    if (filters.visibility === 'hidden' && isEnabled) {
      return false;
    }

    if (query.length > 0) {
      const haystack = [
        entry.displayDegree,
        entry.displayInstitution ?? '',
        entry.displayLocation ?? '',
        entry.displayPeriodLabel ?? '',
        entry.draftInspection?.fieldOfStudy ?? '',
        entry.draftInspection?.details ?? '',
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

export function sortEducationEntries(
  entries: readonly CmsEducationListEntry[],
  sortBy: CmsEducationSortKey,
): CmsEducationListEntry[] {
  const copy = [...entries];
  copy.sort((a, b) => {
    if (sortBy === 'degree_asc') {
      return (
        a.displayDegree.localeCompare(b.displayDegree) ||
        a.item.id.localeCompare(b.item.id)
      );
    }
    if (sortBy === 'recent') {
      return (
        b.lastModifiedAt.localeCompare(a.lastModifiedAt) ||
        a.item.id.localeCompare(b.item.id)
      );
    }
    return (
      a.effectiveSortOrder - b.effectiveSortOrder ||
      a.displayDegree.localeCompare(b.displayDegree) ||
      a.item.id.localeCompare(b.item.id)
    );
  });
  return copy;
}

export function hasActiveEducationFilters(filters: CmsEducationFilterState): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.status !== 'all' ||
    filters.visibility !== 'all'
  );
}

export function createEmptyEducationDraftForm(): EducationDraftFormValues {
  return {
    degree: '',
    institution: '',
    fieldOfStudy: '',
    location: '',
    startDate: '',
    endDate: '',
    periodLabel: '',
    details: '',
    draftSortOrder: '0',
    draftIsEnabled: true,
  };
}

export function initializeFormFromEducationDraft(params: {
  readonly item: CmsContentItemRow;
  readonly draftRevision: CmsContentRevisionRow | null;
}): {
  readonly values: EducationDraftFormValues;
  readonly legacyNotice: LegacyEducationNotice;
} {
  const { item, draftRevision } = params;
  const payload = draftRevision?.payload;

  if (!draftRevision || !isPlainRecord(payload)) {
    return {
      values: {
        ...createEmptyEducationDraftForm(),
        draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
        draftIsEnabled: item.draft_is_enabled ?? true,
      },
      legacyNotice: {
        hasLegacyIssues: true,
        extraLegacyKeys: [],
        validationIssues: [
          draftRevision
            ? 'Stored draft revision payload is missing or not a JSON object.'
            : 'Education item has no draft revision payload yet.',
        ],
        malformedPayload: true,
      },
    };
  }

  const inspection = parseEducationRevisionPayload(draftRevision, {
    itemId: item.id,
    sortOrder: item.draft_sort_order ?? item.published_sort_order,
  });

  return {
    values: {
      degree: typeof payload.degree === 'string' ? payload.degree : '',
      institution: typeof payload.institution === 'string' ? payload.institution : '',
      fieldOfStudy: typeof payload.fieldOfStudy === 'string' ? payload.fieldOfStudy : '',
      location: typeof payload.location === 'string' ? payload.location : '',
      startDate: typeof payload.startDate === 'string' ? payload.startDate : '',
      endDate: typeof payload.endDate === 'string' ? payload.endDate : '',
      periodLabel: typeof payload.periodLabel === 'string' ? payload.periodLabel : '',
      details: typeof payload.details === 'string' ? payload.details : '',
      draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
      draftIsEnabled: item.draft_is_enabled ?? true,
    },
    legacyNotice: {
      hasLegacyIssues:
        inspection.extraLegacyKeys.length > 0 || inspection.validationIssues.length > 0,
      extraLegacyKeys: inspection.extraLegacyKeys,
      validationIssues: inspection.validationIssues,
      malformedPayload: inspection.isMalformedJson,
    },
  };
}

export function buildAndValidateEducationDraftPayload(
  values: EducationDraftFormValues,
  contentItemId: string | null,
):
  | {
      readonly ok: true;
      readonly payload: Record<string, unknown>;
      readonly draftSortOrder: number;
      readonly draftIsEnabled: boolean;
      readonly validatedEducation: EducationItem;
    }
  | {
      readonly ok: false;
      readonly issues: readonly string[];
    } {
  const issues: string[] = [];
  const trimmedSortOrder = values.draftSortOrder.trim();
  const parsedSortOrder = Number(trimmedSortOrder);

  if (trimmedSortOrder.length === 0 || !Number.isInteger(parsedSortOrder) || parsedSortOrder < 0) {
    issues.push('Display sort order must be a non-negative integer.');
  }

  const payload: Record<string, unknown> = {
    degree: values.degree.trim(),
    institution: values.institution.trim(),
    location: values.location.trim(),
    periodLabel: values.periodLabel.trim(),
  };

  if (values.fieldOfStudy.trim().length > 0) {
    payload.fieldOfStudy = values.fieldOfStudy.trim();
  }
  if (values.startDate.trim().length > 0) {
    payload.startDate = values.startDate.trim();
  }
  if (values.endDate.trim().length > 0) {
    payload.endDate = values.endDate.trim();
  }
  if (values.details.trim().length > 0) {
    payload.details = values.details.trim();
  }

  const candidate: Record<string, unknown> = {
    ...payload,
    id: contentItemId ?? '00000000-0000-4000-8000-000000000000',
    sortOrder: Number.isInteger(parsedSortOrder) && parsedSortOrder >= 0 ? parsedSortOrder : 0,
  };

  try {
    const validatedEducation = validateEducationItem(candidate);
    if (issues.length > 0) {
      return { ok: false, issues };
    }
    return {
      ok: true,
      payload,
      draftSortOrder: parsedSortOrder,
      draftIsEnabled: values.draftIsEnabled,
      validatedEducation,
    };
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      return { ok: false, issues: [...issues, ...err.issues] };
    }
    return {
      ok: false,
      issues: [...issues, 'Education draft payload failed validation.'],
    };
  }
}

export function buildEducationDraftVsPublishedComparison(
  item: CmsContentItemRow,
  draftRevision: CmsContentRevisionRow | null,
  publishedRevision: CmsContentRevisionRow | null,
): EducationDiffField[] {
  const draftParsed = draftRevision
    ? parseEducationRevisionPayload(draftRevision, {
        itemId: item.id,
        sortOrder: item.draft_sort_order,
      })
    : null;
  const publishedParsed = publishedRevision
    ? parseEducationRevisionPayload(publishedRevision, {
        itemId: item.id,
        sortOrder: item.published_sort_order,
      })
    : null;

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
      label: 'Degree',
      pub: publishedParsed?.degree ?? '—',
      drf: draftParsed?.degree ?? '—',
    },
    {
      label: 'Institution',
      pub: publishedParsed?.institution ?? '—',
      drf: draftParsed?.institution ?? '—',
    },
    {
      label: 'Field of Study',
      pub: publishedParsed?.fieldOfStudy ?? '—',
      drf: draftParsed?.fieldOfStudy ?? '—',
    },
    {
      label: 'Location',
      pub: publishedParsed?.location ?? '—',
      drf: draftParsed?.location ?? '—',
    },
    {
      label: 'Period Label',
      pub: publishedParsed?.periodLabel ?? '—',
      drf: draftParsed?.periodLabel ?? '—',
    },
  ];

  return rows.map((row) => ({
    label: row.label,
    publishedValue: row.pub,
    draftValue: row.drf,
    differs: row.pub !== row.drf,
  }));
}

export function buildEducationPreviewPortfolio(
  educationItems: readonly EducationItem[],
): PublishedPortfolioData {
  return createBasePreviewPortfolio({
    defaultSeoTitle: 'Education Preview',
    education: [...educationItems],
    sectionConfig: [
      {
        key: 'education',
        enabled: true,
        order: 0,
        layoutVariant: 'split-card',
      },
    ],
  });
}
