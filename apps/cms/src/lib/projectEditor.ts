import {
  PORTFOLIO_SCHEMA_VERSION,
  PortfolioValidationError,
  isSafeUrl,
  isValidSlug,
  validateProjectItem,
  type CaseStudyMechanism,
  type DiagramKey,
  type ProjectCategory,
  type ProjectItem,
  type ProjectType,
  type PublicMediaRef,
} from '@shaijo-portfolio/content-schema';
import type { CmsProjectItemRow, CmsProjectRevisionRow } from './projectManagement';

export const PROJECT_MEDIA_USAGE_ROLES = [
  'project_cover',
  'project_social',
  'project_gallery',
] as const;

export type ProjectMediaUsageRole = (typeof PROJECT_MEDIA_USAGE_ROLES)[number];

export interface CmsSkillOption {
  readonly id: string;
  readonly name: string;
  readonly isPublished: boolean;
  readonly isEnabled: boolean;
  readonly sortOrder: number;
}

export interface CmsMediaAssetOption {
  readonly id: string;
  readonly status: string;
  readonly original_filename: string;
  readonly mime_type: string;
  readonly byte_size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly staging_object_path: string | null;
  readonly public_object_path: string | null;
  readonly default_alt_text: string | null;
  readonly caption: string | null;
  readonly isEligibleForProjectImage: boolean;
  readonly unavailabilityReason: string | null;
}

export interface DraftMediaLinkEntry {
  readonly mediaAssetId: string;
  readonly usageRole: ProjectMediaUsageRole;
  readonly sortOrder: number;
  readonly altTextOverride: string;
}

export interface InlineMediaFormState {
  readonly id: string;
  readonly url: string;
  readonly altText: string;
  readonly width: string;
  readonly height: string;
  readonly caption: string;
}

export interface ProjectDraftFormValues {
  readonly draftSlug: string;
  readonly draftSortOrder: string;
  readonly draftIsEnabled: boolean;
  readonly title: string;
  readonly subtitle: string;
  readonly category: ProjectCategory;
  readonly projectType: '' | ProjectType;
  readonly role: string;
  readonly periodLabel: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly featured: boolean;
  readonly summary: string;
  readonly architectureHighlights: readonly string[];
  readonly stack: readonly string[];
  readonly diagramKey: '' | DiagramKey;
  readonly repositoryUrl: string;
  readonly liveUrl: string;
  readonly caseStudyProblem: string;
  readonly caseStudySolution: string;
  readonly caseStudyMechanisms: readonly CaseStudyMechanism[];
  readonly coverMedia: InlineMediaFormState;
  readonly seoTitle: string;
  readonly seoDescription: string;
  readonly seoSocialImage: InlineMediaFormState;
  readonly selectedSkillIds: readonly string[];
  readonly mediaLinks: readonly DraftMediaLinkEntry[];
}

export interface LegacyPayloadNotice {
  readonly hasLegacyIssues: boolean;
  readonly validationIssues: readonly string[];
  readonly extraLegacyKeys: readonly string[];
  readonly rawCategory: string | null;
  readonly malformedPayload: boolean;
}

const KNOWN_PROJECT_PAYLOAD_KEYS = new Set<string>([
  'id',
  'slug',
  'sortOrder',
  'title',
  'subtitle',
  'category',
  'projectType',
  'role',
  'periodLabel',
  'startDate',
  'endDate',
  'featured',
  'summary',
  'architectureHighlights',
  'stack',
  'coverMedia',
  'diagramKey',
  'repositoryUrl',
  'liveUrl',
  'caseStudy',
  'seo',
]);

const PROJECT_CATEGORY_VALUES: readonly ProjectCategory[] = [
  'Backend & ERP',
  'Mobile',
  'AI & Web',
];

const PROJECT_TYPE_VALUES: readonly ProjectType[] = [
  'professional',
  'personal',
  'academic',
  'open-source',
];

const DIAGRAM_KEY_VALUES: readonly DiagramKey[] = ['ezquela', 'parampara'];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string');
}

function parseInlineMedia(value: unknown): InlineMediaFormState {
  if (!isPlainRecord(value)) {
    return { id: '', url: '', altText: '', width: '', height: '', caption: '' };
  }
  return {
    id: asTrimmedString(value.id),
    url: asTrimmedString(value.url),
    altText: asTrimmedString(value.altText),
    width: typeof value.width === 'number' && Number.isFinite(value.width) ? String(value.width) : '',
    height: typeof value.height === 'number' && Number.isFinite(value.height) ? String(value.height) : '',
    caption: asTrimmedString(value.caption),
  };
}

export function createEmptyProjectDraftForm(): ProjectDraftFormValues {
  return {
    draftSlug: '',
    draftSortOrder: '0',
    draftIsEnabled: true,
    title: '',
    subtitle: '',
    category: 'Backend & ERP',
    projectType: '',
    role: '',
    periodLabel: '',
    startDate: '',
    endDate: '',
    featured: false,
    summary: '',
    architectureHighlights: [''],
    stack: [''],
    diagramKey: '',
    repositoryUrl: '',
    liveUrl: '',
    caseStudyProblem: '',
    caseStudySolution: '',
    caseStudyMechanisms: [{ label: '', detail: '' }],
    coverMedia: { id: '', url: '', altText: '', width: '', height: '', caption: '' },
    seoTitle: '',
    seoDescription: '',
    seoSocialImage: { id: '', url: '', altText: '', width: '', height: '', caption: '' },
    selectedSkillIds: [],
    mediaLinks: [],
  };
}

export function initializeFormFromProjectDraft(params: {
  readonly item: CmsProjectItemRow;
  readonly draftRevision: CmsProjectRevisionRow | null;
  readonly linkedSkillIds: readonly string[];
  readonly linkedMedia: readonly DraftMediaLinkEntry[];
}): {
  readonly values: ProjectDraftFormValues;
  readonly legacyNotice: LegacyPayloadNotice;
} {
  const { item, draftRevision, linkedSkillIds, linkedMedia } = params;
  const payload = draftRevision?.payload;

  if (!draftRevision || !isPlainRecord(payload)) {
    return {
      values: {
        ...createEmptyProjectDraftForm(),
        draftSlug: item.draft_slug ?? item.published_slug ?? '',
        draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
        draftIsEnabled: item.draft_is_enabled ?? true,
        selectedSkillIds: [...linkedSkillIds],
        mediaLinks: [...linkedMedia],
      },
      legacyNotice: {
        hasLegacyIssues: true,
        validationIssues: [
          draftRevision
            ? 'Active draft revision payload is missing or not a JSON object.'
            : 'No draft revision payload exists yet.',
        ],
        extraLegacyKeys: [],
        rawCategory: null,
        malformedPayload: true,
      },
    };
  }

  const extraLegacyKeys = Object.keys(payload).filter(
    (key) => !KNOWN_PROJECT_PAYLOAD_KEYS.has(key),
  );
  const rawCategory = typeof payload.category === 'string' ? payload.category : null;
  const category = PROJECT_CATEGORY_VALUES.includes(rawCategory as ProjectCategory)
    ? (rawCategory as ProjectCategory)
    : 'Backend & ERP';

  const rawType = typeof payload.projectType === 'string' ? payload.projectType : '';
  const projectType = PROJECT_TYPE_VALUES.includes(rawType as ProjectType)
    ? (rawType as ProjectType)
    : '';

  const rawDiagram = typeof payload.diagramKey === 'string' ? payload.diagramKey : '';
  const diagramKey = DIAGRAM_KEY_VALUES.includes(rawDiagram as DiagramKey)
    ? (rawDiagram as DiagramKey)
    : '';

  const rawCaseStudy = isPlainRecord(payload.caseStudy) ? payload.caseStudy : null;
  const rawMechanisms =
    rawCaseStudy && Array.isArray(rawCaseStudy.keyMechanisms)
      ? rawCaseStudy.keyMechanisms
          .filter(isPlainRecord)
          .map((m) => ({
            label: asTrimmedString(m.label),
            detail: asTrimmedString(m.detail),
          }))
      : [];

  const highlights = asStringArray(payload.architectureHighlights);
  const stack = asStringArray(payload.stack);
  const seo = isPlainRecord(payload.seo) ? payload.seo : null;

  const values: ProjectDraftFormValues = {
    draftSlug: item.draft_slug ?? item.published_slug ?? '',
    draftSortOrder: String(item.draft_sort_order ?? item.published_sort_order ?? 0),
    draftIsEnabled: item.draft_is_enabled ?? true,
    title: asTrimmedString(payload.title),
    subtitle: asTrimmedString(payload.subtitle),
    category,
    projectType,
    role: asTrimmedString(payload.role),
    periodLabel: asTrimmedString(payload.periodLabel),
    startDate: asTrimmedString(payload.startDate),
    endDate: asTrimmedString(payload.endDate),
    featured: payload.featured === true,
    summary: asTrimmedString(payload.summary),
    architectureHighlights: highlights.length > 0 ? highlights : [''],
    stack: stack.length > 0 ? stack : [''],
    diagramKey,
    repositoryUrl: asTrimmedString(payload.repositoryUrl),
    liveUrl: asTrimmedString(payload.liveUrl),
    caseStudyProblem: rawCaseStudy ? asTrimmedString(rawCaseStudy.problem) : '',
    caseStudySolution: rawCaseStudy ? asTrimmedString(rawCaseStudy.solution) : '',
    caseStudyMechanisms:
      rawMechanisms.length > 0 ? rawMechanisms : [{ label: '', detail: '' }],
    coverMedia: parseInlineMedia(payload.coverMedia),
    seoTitle: seo ? asTrimmedString(seo.title) : '',
    seoDescription: seo ? asTrimmedString(seo.description) : '',
    seoSocialImage: parseInlineMedia(seo?.socialImage),
    selectedSkillIds: [...linkedSkillIds],
    mediaLinks: [...linkedMedia],
  };

  // Run schema validator against raw loaded payload without fabricating defaults.
  const validationIssues: string[] = [];
  if (rawCategory && !PROJECT_CATEGORY_VALUES.includes(rawCategory as ProjectCategory)) {
    validationIssues.push(
      `Existing revision has unsupported legacy category "${rawCategory}". Select a canonical category before saving.`,
    );
  }
  try {
    validateProjectItem({
      ...payload,
      id: item.id,
      slug: item.draft_slug ?? item.published_slug ?? '',
      sortOrder: item.draft_sort_order ?? item.published_sort_order ?? 0,
    });
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      validationIssues.push(...err.issues);
    }
  }

  return {
    values,
    legacyNotice: {
      hasLegacyIssues: validationIssues.length > 0 || extraLegacyKeys.length > 0,
      validationIssues,
      extraLegacyKeys,
      rawCategory,
      malformedPayload: false,
    },
  };
}

function buildOptionalMediaRef(
  media: InlineMediaFormState,
  fieldPrefix: string,
  issues: string[],
): PublicMediaRef | undefined {
  const id = media.id.trim();
  const url = media.url.trim();
  const altText = media.altText.trim();
  const widthStr = media.width.trim();
  const heightStr = media.height.trim();
  const caption = media.caption.trim();

  if (!id && !url && !altText && !widthStr && !heightStr && !caption) {
    return undefined;
  }

  const ref: Record<string, unknown> = {
    id,
    url,
    altText,
  };

  if (widthStr) {
    const parsed = Number(widthStr);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      issues.push(`${fieldPrefix}.width must be a positive number`);
    } else {
      ref.width = parsed;
    }
  }

  if (heightStr) {
    const parsed = Number(heightStr);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      issues.push(`${fieldPrefix}.height must be a positive number`);
    } else {
      ref.height = parsed;
    }
  }

  if (caption) {
    ref.caption = caption;
  }

  return ref as unknown as PublicMediaRef;
}

export interface ProjectDraftBuildResult {
  readonly ok: true;
  readonly draftSlug: string;
  readonly draftSortOrder: number;
  readonly draftIsEnabled: boolean;
  readonly payload: Record<string, unknown>;
  readonly validatedProject: ProjectItem;
}

export interface ProjectDraftValidationFailure {
  readonly ok: false;
  readonly issues: readonly string[];
}

export function buildAndValidateProjectDraftPayload(
  values: ProjectDraftFormValues,
  itemIdForValidation: string,
): ProjectDraftBuildResult | ProjectDraftValidationFailure {
  const issues: string[] = [];

  const normalizedSlug = values.draftSlug.trim();
  if (!isValidSlug(normalizedSlug)) {
    issues.push(
      'Slug must contain lowercase letters, numbers, and single hyphens only (e.g. "simplifythem").',
    );
  }

  const sortOrderNum = Number(values.draftSortOrder.trim());
  if (
    values.draftSortOrder.trim() === '' ||
    !Number.isInteger(sortOrderNum) ||
    sortOrderNum < 0
  ) {
    issues.push('Display sort order must be a non-negative integer.');
  }

  const cleanHighlights = values.architectureHighlights
    .map((h) => h.trim())
    .filter((h) => h.length > 0);
  const cleanStack = values.stack.map((s) => s.trim()).filter((s) => s.length > 0);
  const cleanMechanisms = values.caseStudyMechanisms
    .map((m) => ({ label: m.label.trim(), detail: m.detail.trim() }))
    .filter((m) => m.label.length > 0 || m.detail.length > 0);

  const payload: Record<string, unknown> = {
    title: values.title.trim(),
    subtitle: values.subtitle.trim(),
    category: values.category,
    featured: values.featured,
    summary: values.summary.trim(),
    architectureHighlights: cleanHighlights,
    stack: cleanStack,
    caseStudy: {
      problem: values.caseStudyProblem.trim(),
      solution: values.caseStudySolution.trim(),
      keyMechanisms: cleanMechanisms,
    },
  };

  if (values.projectType) {
    payload.projectType = values.projectType;
  }
  if (values.role.trim()) {
    payload.role = values.role.trim();
  }
  if (values.periodLabel.trim()) {
    payload.periodLabel = values.periodLabel.trim();
  }
  if (values.startDate.trim()) {
    payload.startDate = values.startDate.trim();
  }
  if (values.endDate.trim()) {
    payload.endDate = values.endDate.trim();
  }
  if (values.diagramKey) {
    payload.diagramKey = values.diagramKey;
  }
  if (values.repositoryUrl.trim()) {
    payload.repositoryUrl = values.repositoryUrl.trim();
  }
  if (values.liveUrl.trim()) {
    payload.liveUrl = values.liveUrl.trim();
  }

  const coverMediaRef = buildOptionalMediaRef(
    values.coverMedia,
    'coverMedia',
    issues,
  );
  if (coverMediaRef) {
    payload.coverMedia = coverMediaRef;
  }

  const seoSocialRef = buildOptionalMediaRef(
    values.seoSocialImage,
    'seo.socialImage',
    issues,
  );
  if (values.seoTitle.trim() || values.seoDescription.trim() || seoSocialRef) {
    const seoObj: Record<string, unknown> = {};
    if (values.seoTitle.trim()) seoObj.title = values.seoTitle.trim();
    if (values.seoDescription.trim()) seoObj.description = values.seoDescription.trim();
    if (seoSocialRef) seoObj.socialImage = seoSocialRef;
    payload.seo = seoObj;
  }

  try {
    const validatedProject = validateProjectItem({
      ...payload,
      id: itemIdForValidation,
      slug: isValidSlug(normalizedSlug) ? normalizedSlug : 'pending-valid-slug',
      sortOrder: Number.isInteger(sortOrderNum) && sortOrderNum >= 0 ? sortOrderNum : 0,
    });

    if (issues.length > 0) {
      return { ok: false, issues };
    }

    return {
      ok: true,
      draftSlug: normalizedSlug,
      draftSortOrder: sortOrderNum,
      draftIsEnabled: values.draftIsEnabled,
      payload,
      validatedProject,
    };
  } catch (err) {
    if (err instanceof PortfolioValidationError) {
      return { ok: false, issues: [...issues, ...err.issues] };
    }
    return {
      ok: false,
      issues: [...issues, 'Unexpected project schema validation error.'],
    };
  }
}

export function resolvePublicStorageAssetUrl(
  publicObjectPath: string | null,
  supabaseUrl?: string,
): string | null {
  if (!publicObjectPath || publicObjectPath.trim().length === 0) {
    return null;
  }
  const normalized = publicObjectPath.trim();
  if (normalized.startsWith('/') || normalized.includes('..') || normalized.includes('\\')) {
    return null;
  }

  if (supabaseUrl && isSafeUrl(supabaseUrl)) {
    return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/portfolio-public/${normalized}`;
  }

  return `/storage/v1/object/public/portfolio-public/${normalized}`;
}

export function isEligibleProjectImageAsset(asset: {
  readonly status: string;
  readonly mime_type: string;
}): { readonly eligible: boolean; readonly reason: string | null } {
  if (asset.status === 'archived') {
    return { eligible: false, reason: 'Archived media cannot be linked' };
  }
  if (asset.status === 'pending_deletion') {
    return { eligible: false, reason: 'Pending deletion media cannot be linked' };
  }
  if (
    asset.mime_type !== 'image/webp' &&
    asset.mime_type !== 'image/png' &&
    asset.mime_type !== 'image/jpeg'
  ) {
    return {
      eligible: false,
      reason: `Unsupported MIME (${asset.mime_type}) for project image roles`,
    };
  }
  if (asset.status !== 'public' && asset.status !== 'staged') {
    return { eligible: false, reason: `Unsupported status (${asset.status})` };
  }
  return { eligible: true, reason: null };
}

export const SUPPORTED_PROJECT_CATEGORIES = PROJECT_CATEGORY_VALUES;
export const SUPPORTED_PROJECT_TYPES = PROJECT_TYPE_VALUES;
export const SUPPORTED_DIAGRAM_KEYS = DIAGRAM_KEY_VALUES;
export const PROJECT_DRAFT_SCHEMA_VERSION = PORTFOLIO_SCHEMA_VERSION;
