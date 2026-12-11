import {
  isSafeUrl,
  PORTFOLIO_SCHEMA_VERSION,
  PortfolioValidationError,
  validateCertificationItem,
  type CertificationItem,
  type PublicMediaRef,
  type PublishedPortfolioData,
} from '@shaijo-portfolio/content-schema';
import {
  createBasePreviewPortfolio,
  type CmsContentItemRow,
  type CmsContentRevisionRow,
} from './contentQueries';
import type { ClassifiedContentItem } from './statusSummary';

export const CERTIFICATION_SCHEMA_VERSION = PORTFOLIO_SCHEMA_VERSION;

export const KNOWN_CERTIFICATION_PAYLOAD_KEYS = new Set<string>([
  'title',
  'issuer',
  'issueDate',
  'displayDate',
  'focus',
  'credentialUrl',
  'media',
]);

export interface CertificationRevisionMediaLink {
  readonly media_asset_id: string;
  readonly usage_role: string;
  readonly sort_order: number;
  readonly alt_text_override: string | null;
}

export interface ReadOnlyCertificateMediaSummary {
  readonly mediaAssetId: string;
  readonly usageRole: string;
  readonly sortOrder: number;
  readonly altTextOverride: string | null;
  readonly originalFilename: string | null;
  readonly mimeType: string | null;
  readonly status: string | null;
  readonly publicObjectPath: string | null;
  readonly stagingPresent: boolean;
  readonly width: number | null;
  readonly height: number | null;
  readonly defaultAltText: string | null;
  readonly caption: string | null;
}

export interface ParsedCertificationRevisionInspection {
  readonly validCertification: CertificationItem | null;
  readonly validationIssues: readonly string[];
  readonly isMalformedJson: boolean;
  readonly title: string | null;
  readonly issuer: string | null;
  readonly issueDate: string | null;
  readonly displayDate: string | null;
  readonly focus: string | null;
  readonly credentialUrl: string | null;
  readonly inlineMedia: PublicMediaRef | null;
  readonly extraLegacyKeys: readonly string[];
  readonly rawPayloadJson: string;
}

export interface CmsCertificationListEntry {
  readonly item: CmsContentItemRow;
  readonly status: ClassifiedContentItem;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftInspection: ParsedCertificationRevisionInspection | null;
  readonly publishedInspection: ParsedCertificationRevisionInspection | null;
  readonly displayTitle: string;
  readonly displayIssuer: string | null;
  readonly displayDateLabel: string | null;
  readonly displayFocus: string | null;
  readonly hasCredentialUrl: boolean;
  readonly hasInlineMedia: boolean;
  readonly effectiveSortOrder: number;
  readonly lastModifiedAt: string;
}

export type CmsCertificationPublicationFilter =
  | 'all'
  | 'published_enabled'
  | 'pending_draft'
  | 'draft_only'
  | 'published_disabled'
  | 'archived';

export type CmsCertificationVisibilityFilter = 'all' | 'enabled' | 'hidden';
export type CmsCertificationSortKey = 'display_order' | 'title_asc' | 'recent';

export interface CmsCertificationFilterState {
  readonly search: string;
  readonly status: CmsCertificationPublicationFilter;
  readonly visibility: CmsCertificationVisibilityFilter;
}

export const DEFAULT_CERTIFICATION_FILTERS: CmsCertificationFilterState = {
  search: '',
  status: 'all',
  visibility: 'all',
};

export interface CertificationDraftFormValues {
  readonly title: string;
  readonly issuer: string;
  readonly issueDate: string;
  readonly displayDate: string;
  readonly focus: string;
  readonly credentialUrl: string;
  readonly draftSortOrder: string;
  readonly draftIsEnabled: boolean;
  readonly preservedInlineMedia: PublicMediaRef | null;
  readonly preservedRevisionMediaLinks: readonly CertificationRevisionMediaLink[];
}

export interface LegacyCertificationNotice {
  readonly hasLegacyIssues: boolean;
  readonly extraLegacyKeys: readonly string[];
  readonly validationIssues: readonly string[];
  readonly malformedPayload: boolean;
}

export interface CertificationDiffField {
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

function parseInlineMediaRef(raw: unknown): PublicMediaRef | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const id = cleanString(raw.id);
  const url = cleanString(raw.url);
  const altText = cleanString(raw.altText);
  if (!id || !url || !altText) {
    return null;
  }
  return {
    id,
    url,
    altText,
    ...(typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
      ? { width: raw.width }
      : {}),
    ...(typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 0
      ? { height: raw.height }
      : {}),
    ...(cleanString(raw.caption) ? { caption: cleanString(raw.caption)! } : {}),
  };
}

export function resolveSafePublicMediaUrl(
  mediaAsset: ReadOnlyCertificateMediaSummary,
): string | null {
  // M9 boundary: never expose staging paths or non-public media binaries in public preview rendering.
  if (
    mediaAsset.status !== 'public' ||
    !mediaAsset.publicObjectPath ||
    mediaAsset.publicObjectPath.startsWith('/') ||
    mediaAsset.publicObjectPath.includes('..') ||
    mediaAsset.publicObjectPath.includes('\\')
  ) {
    return null;
  }
  const candidateUrl = `/storage/v1/object/public/portfolio-public/${mediaAsset.publicObjectPath}`;
  return isSafeUrl(candidateUrl, { allowRelative: true }) ? candidateUrl : null;
}

export function parseCertificationRevisionPayload(
  revision: CmsContentRevisionRow,
  options: { readonly itemId: string; readonly sortOrder: number | null },
): ParsedCertificationRevisionInspection {
  const rawPayload = revision.payload;
  const rawPayloadJson = stringifyPayload(rawPayload);

  if (!isPlainRecord(rawPayload)) {
    return {
      validCertification: null,
      validationIssues: ['Revision payload is not a JSON object.'],
      isMalformedJson: true,
      title: null,
      issuer: null,
      issueDate: null,
      displayDate: null,
      focus: null,
      credentialUrl: null,
      inlineMedia: null,
      extraLegacyKeys: [],
      rawPayloadJson,
    };
  }

  const extraLegacyKeys = Object.keys(rawPayload).filter(
    (key) => !KNOWN_CERTIFICATION_PAYLOAD_KEYS.has(key),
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

  let validCertification: CertificationItem | null = null;
  const validationIssues: string[] = [];

  try {
    validCertification = validateCertificationItem(candidate);
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      validationIssues.push(...err.issues);
    } else {
      validationIssues.push('Revision payload failed CertificationItem validation.');
    }
  }

  return {
    validCertification,
    validationIssues,
    isMalformedJson: false,
    title: cleanString(rawPayload.title),
    issuer: cleanString(rawPayload.issuer),
    issueDate: cleanString(rawPayload.issueDate),
    displayDate: cleanString(rawPayload.displayDate),
    focus: cleanString(rawPayload.focus),
    credentialUrl: cleanString(rawPayload.credentialUrl),
    inlineMedia: parseInlineMediaRef(rawPayload.media),
    extraLegacyKeys,
    rawPayloadJson,
  };
}

export function filterCertificationEntries(
  entries: readonly CmsCertificationListEntry[],
  filters: CmsCertificationFilterState,
): CmsCertificationListEntry[] {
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
        entry.displayTitle,
        entry.displayIssuer ?? '',
        entry.displayFocus ?? '',
        entry.displayDateLabel ?? '',
        entry.draftInspection?.credentialUrl ?? '',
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

export function sortCertificationEntries(
  entries: readonly CmsCertificationListEntry[],
  sortBy: CmsCertificationSortKey,
): CmsCertificationListEntry[] {
  const copy = [...entries];
  copy.sort((a, b) => {
    if (sortBy === 'title_asc') {
      return (
        a.displayTitle.localeCompare(b.displayTitle) ||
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
      a.displayTitle.localeCompare(b.displayTitle) ||
      a.item.id.localeCompare(b.item.id)
    );
  });
  return copy;
}

export function hasActiveCertificationFilters(
  filters: CmsCertificationFilterState,
): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.status !== 'all' ||
    filters.visibility !== 'all'
  );
}

export function createEmptyCertificationDraftForm(): CertificationDraftFormValues {
  return {
    title: '',
    issuer: '',
    issueDate: '',
    displayDate: '',
    focus: '',
    credentialUrl: '',
    draftSortOrder: '0',
    draftIsEnabled: true,
    preservedInlineMedia: null,
    preservedRevisionMediaLinks: [],
  };
}

export function initializeFormFromCertificationDraft(params: {
  readonly item: CmsContentItemRow;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly revisionMediaLinks: readonly CertificationRevisionMediaLink[];
}): {
  readonly values: CertificationDraftFormValues;
  readonly legacyNotice: LegacyCertificationNotice;
} {
  const { item, draftRevision, revisionMediaLinks } = params;
  const payload = draftRevision?.payload;

  if (!draftRevision || !isPlainRecord(payload)) {
    return {
      values: {
        ...createEmptyCertificationDraftForm(),
        draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
        draftIsEnabled: item.draft_is_enabled ?? true,
        preservedRevisionMediaLinks: [...revisionMediaLinks],
      },
      legacyNotice: {
        hasLegacyIssues: true,
        extraLegacyKeys: [],
        validationIssues: [
          draftRevision
            ? 'Stored draft revision payload is missing or not a JSON object.'
            : 'Certification item has no draft revision payload yet.',
        ],
        malformedPayload: true,
      },
    };
  }

  const inspection = parseCertificationRevisionPayload(draftRevision, {
    itemId: item.id,
    sortOrder: item.draft_sort_order ?? item.published_sort_order,
  });

  return {
    values: {
      title: typeof payload.title === 'string' ? payload.title : '',
      issuer: typeof payload.issuer === 'string' ? payload.issuer : '',
      issueDate: typeof payload.issueDate === 'string' ? payload.issueDate : '',
      displayDate: typeof payload.displayDate === 'string' ? payload.displayDate : '',
      focus: typeof payload.focus === 'string' ? payload.focus : '',
      credentialUrl: typeof payload.credentialUrl === 'string' ? payload.credentialUrl : '',
      draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
      draftIsEnabled: item.draft_is_enabled ?? true,
      preservedInlineMedia: inspection.inlineMedia,
      preservedRevisionMediaLinks: [...revisionMediaLinks],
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

export function buildAndValidateCertificationDraftPayload(
  values: CertificationDraftFormValues,
  contentItemId: string | null,
):
  | {
      readonly ok: true;
      readonly payload: Record<string, unknown>;
      readonly draftSortOrder: number;
      readonly draftIsEnabled: boolean;
      readonly preservedMediaLinks: readonly CertificationRevisionMediaLink[];
      readonly validatedCertification: CertificationItem;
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
    title: values.title.trim(),
    issuer: values.issuer.trim(),
    displayDate: values.displayDate.trim(),
    focus: values.focus.trim(),
  };

  if (values.issueDate.trim().length > 0) {
    payload.issueDate = values.issueDate.trim();
  }
  if (values.credentialUrl.trim().length > 0) {
    payload.credentialUrl = values.credentialUrl.trim();
  }
  if (values.preservedInlineMedia) {
    payload.media = { ...values.preservedInlineMedia };
  }

  const candidate: Record<string, unknown> = {
    ...payload,
    id: contentItemId ?? '00000000-0000-4000-8000-000000000000',
    sortOrder: Number.isInteger(parsedSortOrder) && parsedSortOrder >= 0 ? parsedSortOrder : 0,
  };

  try {
    const validatedCertification = validateCertificationItem(candidate);
    if (issues.length > 0) {
      return { ok: false, issues };
    }
    return {
      ok: true,
      payload,
      draftSortOrder: parsedSortOrder,
      draftIsEnabled: values.draftIsEnabled,
      preservedMediaLinks: [...values.preservedRevisionMediaLinks],
      validatedCertification,
    };
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      return { ok: false, issues: [...issues, ...err.issues] };
    }
    return {
      ok: false,
      issues: [...issues, 'Certification draft payload failed validation.'],
    };
  }
}

export function buildCertificationDraftVsPublishedComparison(params: {
  readonly item: CmsContentItemRow;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftMediaCount: number;
  readonly publishedMediaCount: number;
}): CertificationDiffField[] {
  const { item, draftRevision, publishedRevision, draftMediaCount, publishedMediaCount } =
    params;

  const draftParsed = draftRevision
    ? parseCertificationRevisionPayload(draftRevision, {
        itemId: item.id,
        sortOrder: item.draft_sort_order,
      })
    : null;
  const publishedParsed = publishedRevision
    ? parseCertificationRevisionPayload(publishedRevision, {
        itemId: item.id,
        sortOrder: item.published_sort_order,
      })
    : null;

  const formatFlag = (value: boolean | null | undefined): string =>
    value === true ? 'Yes' : value === false ? 'No' : '—';

  const formatMediaSummary = (
    parsed: ParsedCertificationRevisionInspection | null,
    linkCount: number,
  ): string => {
    const parts: string[] = [];
    if (linkCount > 0) {
      parts.push(`${linkCount} linked asset(s)`);
    }
    if (parsed?.inlineMedia) {
      parts.push(`inline ref (${parsed.inlineMedia.altText})`);
    }
    return parts.length > 0 ? parts.join(' + ') : 'None';
  };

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
      label: 'Title',
      pub: publishedParsed?.title ?? '—',
      drf: draftParsed?.title ?? '—',
    },
    {
      label: 'Issuer',
      pub: publishedParsed?.issuer ?? '—',
      drf: draftParsed?.issuer ?? '—',
    },
    {
      label: 'Display Date',
      pub: publishedParsed?.displayDate ?? '—',
      drf: draftParsed?.displayDate ?? '—',
    },
    {
      label: 'Credential URL',
      pub: publishedParsed?.credentialUrl ?? 'None',
      drf: draftParsed?.credentialUrl ?? 'None',
    },
    {
      label: 'Certificate Media',
      pub: formatMediaSummary(publishedParsed, publishedMediaCount),
      drf: formatMediaSummary(draftParsed, draftMediaCount),
    },
  ];

  return rows.map((row) => ({
    label: row.label,
    publishedValue: row.pub,
    draftValue: row.drf,
    differs: row.pub !== row.drf,
  }));
}

export function buildCertificationsPreviewPortfolio(
  certifications: readonly CertificationItem[],
): PublishedPortfolioData {
  return createBasePreviewPortfolio({
    defaultSeoTitle: 'Certifications Preview',
    certifications: [...certifications],
    sectionConfig: [
      {
        key: 'certifications',
        enabled: true,
        order: 0,
        layoutVariant: 'two-column',
      },
    ],
  });
}
