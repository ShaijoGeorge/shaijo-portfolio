import {
  PORTFOLIO_SCHEMA_VERSION,
  PortfolioValidationError,
  validateSkillCategoryItem,
  validateSkillItem,
  type PublishedPortfolioData,
  type SkillCategoryItem,
  type SkillItem,
} from '@shaijo-portfolio/content-schema';
import type { CmsContentItemRow, CmsContentRevisionRow } from './contentQueries';
import type { ClassifiedContentItem } from './statusSummary';

export const SKILLS_SCHEMA_VERSION = PORTFOLIO_SCHEMA_VERSION;

export const KNOWN_SKILL_PAYLOAD_KEYS = new Set<string>(['name', 'proficiencyLabel']);
export const KNOWN_SKILL_CATEGORY_PAYLOAD_KEYS = new Set<string>(['name', 'description']);

export interface SkillCategoryMembershipRow {
  readonly skill_item_id: string;
  readonly category_item_id: string;
  readonly sort_order: number;
}

export interface SkillCategoryRevisionSkillRow {
  readonly category_revision_id: string;
  readonly skill_item_id: string;
  readonly sort_order: number;
}

export interface ParsedSkillRevisionInspection {
  readonly validSkill: SkillItem | null;
  readonly validationIssues: readonly string[];
  readonly isMalformedJson: boolean;
  readonly name: string | null;
  readonly proficiencyLabel: string | null;
  readonly extraLegacyKeys: readonly string[];
  readonly rawPayloadJson: string;
}

export interface ParsedSkillCategoryRevisionInspection {
  readonly validCategory: SkillCategoryItem | null;
  readonly validationIssues: readonly string[];
  readonly isMalformedJson: boolean;
  readonly name: string | null;
  readonly description: string | null;
  readonly resolvedSkills: readonly SkillItem[];
  readonly extraLegacyKeys: readonly string[];
  readonly rawPayloadJson: string;
}

export interface CmsSkillListEntry {
  readonly item: CmsContentItemRow;
  readonly status: ClassifiedContentItem;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftInspection: ParsedSkillRevisionInspection | null;
  readonly publishedInspection: ParsedSkillRevisionInspection | null;
  readonly displayName: string;
  readonly displayProficiency: string | null;
  readonly associatedCategoryIds: readonly string[];
  readonly associatedCategoryNames: readonly string[];
  readonly publishedCategoryNames: readonly string[];
  readonly effectiveSortOrder: number;
  readonly lastModifiedAt: string;
}

export interface CmsSkillCategoryMemberSummary {
  readonly skillId: string;
  readonly skillName: string;
  readonly proficiencyLabel: string | null;
  readonly sortOrder: number;
  readonly isPublishedAndEnabled: boolean;
  readonly isArchived: boolean;
  readonly missing: boolean;
}

export interface CmsSkillCategoryListEntry {
  readonly item: CmsContentItemRow;
  readonly status: ClassifiedContentItem;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftInspection: ParsedSkillCategoryRevisionInspection | null;
  readonly publishedInspection: ParsedSkillCategoryRevisionInspection | null;
  readonly displayName: string;
  readonly displayDescription: string | null;
  readonly draftMembers: readonly CmsSkillCategoryMemberSummary[];
  readonly publishedMembers: readonly CmsSkillCategoryMemberSummary[];
  readonly effectiveSortOrder: number;
  readonly lastModifiedAt: string;
}

export type CmsSkillsPublicationFilter =
  | 'all'
  | 'published_enabled'
  | 'pending_draft'
  | 'draft_only'
  | 'published_disabled'
  | 'archived';

export type CmsSkillsVisibilityFilter = 'all' | 'enabled' | 'hidden';
export type CmsSkillsSortKey = 'display_order' | 'name_asc' | 'recent';

export interface CmsSkillFilterState {
  readonly search: string;
  readonly categoryId: string;
  readonly status: CmsSkillsPublicationFilter;
  readonly visibility: CmsSkillsVisibilityFilter;
}

export interface CmsSkillCategoryFilterState {
  readonly search: string;
  readonly status: CmsSkillsPublicationFilter;
  readonly visibility: CmsSkillsVisibilityFilter;
}

export const DEFAULT_SKILL_FILTERS: CmsSkillFilterState = {
  search: '',
  categoryId: 'all',
  status: 'all',
  visibility: 'all',
};

export const DEFAULT_SKILL_CATEGORY_FILTERS: CmsSkillCategoryFilterState = {
  search: '',
  status: 'all',
  visibility: 'all',
};

export interface SkillDraftFormValues {
  readonly name: string;
  readonly proficiencyLabel: string;
  readonly draftSortOrder: string;
  readonly draftIsEnabled: boolean;
}

export interface SkillCategoryDraftFormValues {
  readonly name: string;
  readonly description: string;
  readonly draftSortOrder: string;
  readonly draftIsEnabled: boolean;
  readonly selectedSkillIds: readonly string[];
}

export interface LegacySkillsNotice {
  readonly hasLegacyIssues: boolean;
  readonly extraLegacyKeys: readonly string[];
  readonly validationIssues: readonly string[];
  readonly malformedPayload: boolean;
}

export interface SkillsDiffField {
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

export function parseSkillRevisionPayload(
  revision: CmsContentRevisionRow,
  options: { readonly itemId: string; readonly sortOrder: number | null },
): ParsedSkillRevisionInspection {
  const rawPayload = revision.payload;
  const rawPayloadJson = stringifyPayload(rawPayload);

  if (!isPlainRecord(rawPayload)) {
    return {
      validSkill: null,
      validationIssues: ['Revision payload is not a JSON object.'],
      isMalformedJson: true,
      name: null,
      proficiencyLabel: null,
      extraLegacyKeys: [],
      rawPayloadJson,
    };
  }

  const extraLegacyKeys = Object.keys(rawPayload).filter(
    (key) => !KNOWN_SKILL_PAYLOAD_KEYS.has(key),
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

  let validSkill: SkillItem | null = null;
  const validationIssues: string[] = [];

  try {
    validSkill = validateSkillItem(candidate);
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      validationIssues.push(...err.issues);
    } else {
      validationIssues.push('Revision payload failed SkillItem schema validation.');
    }
  }

  return {
    validSkill,
    validationIssues,
    isMalformedJson: false,
    name: cleanString(rawPayload.name),
    proficiencyLabel: cleanString(rawPayload.proficiencyLabel),
    extraLegacyKeys,
    rawPayloadJson,
  };
}

export function parseSkillCategoryRevisionPayload(
  revision: CmsContentRevisionRow,
  options: {
    readonly itemId: string;
    readonly sortOrder: number | null;
    readonly resolvedSkills: readonly SkillItem[];
  },
): ParsedSkillCategoryRevisionInspection {
  const rawPayload = revision.payload;
  const rawPayloadJson = stringifyPayload(rawPayload);

  if (!isPlainRecord(rawPayload)) {
    return {
      validCategory: null,
      validationIssues: ['Revision payload is not a JSON object.'],
      isMalformedJson: true,
      name: null,
      description: null,
      resolvedSkills: options.resolvedSkills,
      extraLegacyKeys: [],
      rawPayloadJson,
    };
  }

  const extraLegacyKeys = Object.keys(rawPayload).filter(
    (key) => !KNOWN_SKILL_CATEGORY_PAYLOAD_KEYS.has(key),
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
    skills: options.resolvedSkills.map((sk) => ({ ...sk })),
  };

  let validCategory: SkillCategoryItem | null = null;
  const validationIssues: string[] = [];

  try {
    validCategory = validateSkillCategoryItem(candidate);
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      validationIssues.push(...err.issues);
    } else {
      validationIssues.push('Revision payload failed SkillCategoryItem validation.');
    }
  }

  return {
    validCategory,
    validationIssues,
    isMalformedJson: false,
    name: cleanString(rawPayload.name),
    description: cleanString(rawPayload.description),
    resolvedSkills: options.resolvedSkills,
    extraLegacyKeys,
    rawPayloadJson,
  };
}

function matchesPublicationAndVisibility(
  item: CmsContentItemRow,
  status: ClassifiedContentItem,
  publicationFilter: CmsSkillsPublicationFilter,
  visibilityFilter: CmsSkillsVisibilityFilter,
): boolean {
  if (publicationFilter === 'pending_draft') {
    if (!status.hasPendingDraftChanges) {
      return false;
    }
  } else if (publicationFilter !== 'all' && status.primaryStatus !== publicationFilter) {
    return false;
  }
  const isDraftEnabled = item.draft_is_enabled === true;
  if (visibilityFilter === 'enabled' && !isDraftEnabled) {
    return false;
  }
  if (visibilityFilter === 'hidden' && isDraftEnabled) {
    return false;
  }
  return true;
}

export function filterSkillEntries(
  entries: readonly CmsSkillListEntry[],
  filters: CmsSkillFilterState,
): CmsSkillListEntry[] {
  const query = filters.search.trim().toLowerCase();

  return entries.filter((entry) => {
    if (
      !matchesPublicationAndVisibility(
        entry.item,
        entry.status,
        filters.status,
        filters.visibility,
      )
    ) {
      return false;
    }

    if (
      filters.categoryId !== 'all' &&
      !entry.associatedCategoryIds.includes(filters.categoryId)
    ) {
      return false;
    }

    if (query.length > 0) {
      const haystack = [
        entry.displayName,
        entry.displayProficiency ?? '',
        ...entry.associatedCategoryNames,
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

export function filterSkillCategoryEntries(
  entries: readonly CmsSkillCategoryListEntry[],
  filters: CmsSkillCategoryFilterState,
): CmsSkillCategoryListEntry[] {
  const query = filters.search.trim().toLowerCase();

  return entries.filter((entry) => {
    if (
      !matchesPublicationAndVisibility(
        entry.item,
        entry.status,
        filters.status,
        filters.visibility,
      )
    ) {
      return false;
    }

    if (query.length > 0) {
      const haystack = [
        entry.displayName,
        entry.displayDescription ?? '',
        ...entry.draftMembers.map((m) => m.skillName),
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

export function sortSkillEntries(
  entries: readonly CmsSkillListEntry[],
  sortBy: CmsSkillsSortKey,
): CmsSkillListEntry[] {
  const copy = [...entries];
  copy.sort((a, b) => {
    if (sortBy === 'name_asc') {
      return a.displayName.localeCompare(b.displayName) || a.item.id.localeCompare(b.item.id);
    }
    if (sortBy === 'recent') {
      return b.lastModifiedAt.localeCompare(a.lastModifiedAt) || a.item.id.localeCompare(b.item.id);
    }
    return (
      a.effectiveSortOrder - b.effectiveSortOrder ||
      a.displayName.localeCompare(b.displayName) ||
      a.item.id.localeCompare(b.item.id)
    );
  });
  return copy;
}

export function sortSkillCategoryEntries(
  entries: readonly CmsSkillCategoryListEntry[],
  sortBy: CmsSkillsSortKey,
): CmsSkillCategoryListEntry[] {
  const copy = [...entries];
  copy.sort((a, b) => {
    if (sortBy === 'name_asc') {
      return a.displayName.localeCompare(b.displayName) || a.item.id.localeCompare(b.item.id);
    }
    if (sortBy === 'recent') {
      return b.lastModifiedAt.localeCompare(a.lastModifiedAt) || a.item.id.localeCompare(b.item.id);
    }
    return (
      a.effectiveSortOrder - b.effectiveSortOrder ||
      a.displayName.localeCompare(b.displayName) ||
      a.item.id.localeCompare(b.item.id)
    );
  });
  return copy;
}

export function createEmptySkillDraftForm(): SkillDraftFormValues {
  return {
    name: '',
    proficiencyLabel: '',
    draftSortOrder: '0',
    draftIsEnabled: true,
  };
}

export function initializeFormFromSkillDraft(params: {
  readonly item: CmsContentItemRow;
  readonly draftRevision: CmsContentRevisionRow | null;
}): {
  readonly values: SkillDraftFormValues;
  readonly legacyNotice: LegacySkillsNotice;
} {
  const { item, draftRevision } = params;
  const payload = draftRevision?.payload;

  if (!draftRevision || !isPlainRecord(payload)) {
    return {
      values: {
        ...createEmptySkillDraftForm(),
        draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
        draftIsEnabled: item.draft_is_enabled ?? true,
      },
      legacyNotice: {
        hasLegacyIssues: true,
        extraLegacyKeys: [],
        validationIssues: [
          draftRevision
            ? 'Stored draft revision payload is missing or not a JSON object.'
            : 'Skill item has no draft revision payload yet.',
        ],
        malformedPayload: true,
      },
    };
  }

  const inspection = parseSkillRevisionPayload(draftRevision, {
    itemId: item.id,
    sortOrder: item.draft_sort_order ?? item.published_sort_order,
  });

  return {
    values: {
      name: typeof payload.name === 'string' ? payload.name : '',
      proficiencyLabel:
        typeof payload.proficiencyLabel === 'string' ? payload.proficiencyLabel : '',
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

export function buildAndValidateSkillDraftPayload(
  values: SkillDraftFormValues,
  contentItemId: string | null,
):
  | {
      readonly ok: true;
      readonly payload: Record<string, unknown>;
      readonly draftSortOrder: number;
      readonly draftIsEnabled: boolean;
      readonly validatedSkill: SkillItem;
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
    name: values.name.trim(),
  };

  if (values.proficiencyLabel.trim().length > 0) {
    payload.proficiencyLabel = values.proficiencyLabel.trim();
  }

  const candidate: Record<string, unknown> = {
    ...payload,
    id: contentItemId ?? '00000000-0000-4000-8000-000000000000',
    sortOrder: Number.isInteger(parsedSortOrder) && parsedSortOrder >= 0 ? parsedSortOrder : 0,
  };

  try {
    const validatedSkill = validateSkillItem(candidate);
    if (issues.length > 0) {
      return { ok: false, issues };
    }
    return {
      ok: true,
      payload,
      draftSortOrder: parsedSortOrder,
      draftIsEnabled: values.draftIsEnabled,
      validatedSkill,
    };
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      return { ok: false, issues: [...issues, ...err.issues] };
    }
    return {
      ok: false,
      issues: [...issues, 'Skill draft payload failed validation.'],
    };
  }
}

export function createEmptySkillCategoryDraftForm(): SkillCategoryDraftFormValues {
  return {
    name: '',
    description: '',
    draftSortOrder: '0',
    draftIsEnabled: true,
    selectedSkillIds: [],
  };
}

export function initializeFormFromSkillCategoryDraft(params: {
  readonly item: CmsContentItemRow;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly draftSkillIds: readonly string[];
  readonly resolvedDraftSkills: readonly SkillItem[];
}): {
  readonly values: SkillCategoryDraftFormValues;
  readonly legacyNotice: LegacySkillsNotice;
} {
  const { item, draftRevision, draftSkillIds, resolvedDraftSkills } = params;
  const payload = draftRevision?.payload;

  if (!draftRevision || !isPlainRecord(payload)) {
    return {
      values: {
        ...createEmptySkillCategoryDraftForm(),
        draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
        draftIsEnabled: item.draft_is_enabled ?? true,
        selectedSkillIds: [...draftSkillIds],
      },
      legacyNotice: {
        hasLegacyIssues: true,
        extraLegacyKeys: [],
        validationIssues: [
          draftRevision
            ? 'Stored draft revision payload is missing or not a JSON object.'
            : 'Skill category has no draft revision payload yet.',
        ],
        malformedPayload: true,
      },
    };
  }

  const inspection = parseSkillCategoryRevisionPayload(draftRevision, {
    itemId: item.id,
    sortOrder: item.draft_sort_order ?? item.published_sort_order,
    resolvedSkills: resolvedDraftSkills,
  });

  // Do not treat an empty draft category member list as "malformed legacy payload" notice,
  // because drafts are allowed to temporarily have 0 assigned skills before publishing.
  const filteredIssues = inspection.validationIssues.filter(
    (issue) => !issue.endsWith('.skills must be non-empty'),
  );

  return {
    values: {
      name: typeof payload.name === 'string' ? payload.name : '',
      description: typeof payload.description === 'string' ? payload.description : '',
      draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
      draftIsEnabled: item.draft_is_enabled ?? true,
      selectedSkillIds: [...draftSkillIds],
    },
    legacyNotice: {
      hasLegacyIssues: inspection.extraLegacyKeys.length > 0 || filteredIssues.length > 0,
      extraLegacyKeys: inspection.extraLegacyKeys,
      validationIssues: filteredIssues,
      malformedPayload: inspection.isMalformedJson,
    },
  };
}

export function buildAndValidateSkillCategoryDraftPayload(
  values: SkillCategoryDraftFormValues,
  options: {
    readonly contentItemId: string | null;
    readonly selectedSkills: readonly SkillItem[];
  },
):
  | {
      readonly ok: true;
      readonly payload: Record<string, unknown>;
      readonly draftSortOrder: number;
      readonly draftIsEnabled: boolean;
      readonly skillItemIds: readonly string[];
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

  // Deduplicate safety guard (UI also prevents adding duplicates)
  const uniqueIds = new Set(values.selectedSkillIds);
  if (uniqueIds.size !== values.selectedSkillIds.length) {
    issues.push('Duplicate skill assignments within the same category are not permitted.');
  }

  const payload: Record<string, unknown> = {
    name: values.name.trim(),
    description: values.description.trim(),
  };

  // Validate canonical metadata rules via shared SkillCategoryItem validator.
  // Empty skill lists are allowed on draft save (enforced on publish).
  const placeholderSkills: SkillItem[] =
    options.selectedSkills.length > 0
      ? options.selectedSkills.map((sk, idx) => ({ ...sk, sortOrder: idx }))
      : [
          {
            id: '00000000-0000-4000-8000-0000000000ff',
            name: 'Draft placeholder validation entry',
            sortOrder: 0,
          },
        ];

  try {
    validateSkillCategoryItem({
      ...payload,
      id: options.contentItemId ?? '00000000-0000-4000-8000-000000000000',
      sortOrder: Number.isInteger(parsedSortOrder) && parsedSortOrder >= 0 ? parsedSortOrder : 0,
      skills: placeholderSkills,
    });
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      issues.push(...err.issues);
    } else {
      issues.push('Skill category draft payload failed validation.');
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    payload,
    draftSortOrder: parsedSortOrder,
    draftIsEnabled: values.draftIsEnabled,
    skillItemIds: [...values.selectedSkillIds],
  };
}

export function buildSkillDraftVsPublishedComparison(
  item: CmsContentItemRow,
  draftRevision: CmsContentRevisionRow | null,
  publishedRevision: CmsContentRevisionRow | null,
): SkillsDiffField[] {
  const draftParsed = draftRevision
    ? parseSkillRevisionPayload(draftRevision, {
        itemId: item.id,
        sortOrder: item.draft_sort_order,
      })
    : null;
  const publishedParsed = publishedRevision
    ? parseSkillRevisionPayload(publishedRevision, {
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
      label: 'Skill Name',
      pub: publishedParsed?.name ?? '—',
      drf: draftParsed?.name ?? '—',
    },
    {
      label: 'Proficiency Label',
      pub: publishedParsed?.proficiencyLabel ?? '—',
      drf: draftParsed?.proficiencyLabel ?? '—',
    },
  ];

  return rows.map((row) => ({
    label: row.label,
    publishedValue: row.pub,
    draftValue: row.drf,
    differs: row.pub !== row.drf,
  }));
}

export function buildSkillCategoryDraftVsPublishedComparison(params: {
  readonly item: CmsContentItemRow;
  readonly draftRevision: CmsContentRevisionRow | null;
  readonly publishedRevision: CmsContentRevisionRow | null;
  readonly draftSkillNames: readonly string[];
  readonly publishedSkillNames: readonly string[];
}): SkillsDiffField[] {
  const { item, draftRevision, publishedRevision, draftSkillNames, publishedSkillNames } = params;
  const draftPayload =
    draftRevision && isPlainRecord(draftRevision.payload) ? draftRevision.payload : null;
  const publishedPayload =
    publishedRevision && isPlainRecord(publishedRevision.payload)
      ? publishedRevision.payload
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
      label: 'Category Name',
      pub: cleanString(publishedPayload?.name) ?? '—',
      drf: cleanString(draftPayload?.name) ?? '—',
    },
    {
      label: 'Description',
      pub: cleanString(publishedPayload?.description) ?? '—',
      drf: cleanString(draftPayload?.description) ?? '—',
    },
    {
      label: 'Assigned Skills (Ordered)',
      pub: publishedSkillNames.length > 0 ? publishedSkillNames.join(' · ') : 'None',
      drf: draftSkillNames.length > 0 ? draftSkillNames.join(' · ') : 'None',
    },
  ];

  return rows.map((row) => ({
    label: row.label,
    publishedValue: row.pub,
    draftValue: row.drf,
    differs: row.pub !== row.drf,
  }));
}

export function buildSkillsPreviewPortfolio(
  skillCategories: readonly SkillCategoryItem[],
): PublishedPortfolioData {
  return {
    schemaVersion: PORTFOLIO_SCHEMA_VERSION,
    siteSettings: {
      siteName: 'Portfolio Studio Preview',
      defaultSeoTitle: 'Skills Preview',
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
    experience: [],
    skillCategories: skillCategories.map((cat) => ({
      ...cat,
      skills: cat.skills.map((sk) => ({ ...sk })),
    })),
    education: [],
    certifications: [],
    articles: [],
    socialLinks: [],
    contactLinks: [],
    sectionConfiguration: {
      sections: [
        {
          key: 'skills',
          enabled: true,
          order: 0,
          layoutVariant: 'three-column',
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
