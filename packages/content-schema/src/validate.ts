import {
  CASE_STUDY_VARIANTS,
  DIAGRAM_KEYS,
  ICON_KEYS,
  NAVIGATION_DESTINATION_TYPES,
  PORTFOLIO_SCHEMA_VERSION,
  PROJECT_CARD_VARIANTS,
  PROJECT_CATEGORIES,
  PROJECT_TYPES,
  SECTION_KEYS,
  SECTION_LAYOUT_VARIANTS,
  THEME_PRESETS,
  TYPOGRAPHY_PRESETS,
  type CertificationItem,
  type EducationItem,
  type ExperienceItem,
  type NavigationItem,
  type ProfessionalLinkItem,
  type ProfileContent,
  type ProjectItem,
  type PublishedPortfolioData,
  type SectionConfigEntry,
  type SectionConfiguration,
  type SectionKey,
  type SiteSettings,
  type SkillCategoryItem,
  type SkillItem,
} from './types.ts';

export class PortfolioValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Portfolio validation failed:\n- ${issues.join('\n- ')}`);
    this.name = 'PortfolioValidationError';
    this.issues = issues;
  }
}

export interface SafeUrlOptions {
  allowRelative?: boolean;
  allowAnchor?: boolean;
  allowMailto?: boolean;
  allowTel?: boolean;
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const YEAR_MONTH_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?$/;
const FRAGMENT_ANCHOR_PATTERN = /^#[a-zA-Z][a-zA-Z0-9_-]*$/;
const MAILTO_ADDRESS_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_PERCENT_ENCODING_PATTERN = /%(?![0-9a-fA-F]{2})/;
const ENCODED_SLASH_OR_BACKSLASH_PATTERN = /%(?:2f|5c)/i;

const ROOT_ALLOWED_KEYS = [
  'schemaVersion',
  'siteSettings',
  'navigation',
  'profile',
  'projects',
  'experience',
  'skillCategories',
  'education',
  'certifications',
  'articles',
  'socialLinks',
  'contactLinks',
  'sectionConfiguration',
  'slugRedirects',
] as const;

const SLUG_REDIRECT_ALLOWED_KEYS = ['oldSlug', 'newSlug'] as const;

const SITE_SETTINGS_ALLOWED_KEYS = [
  'siteName',
  'defaultSeoTitle',
  'defaultSeoDescription',
  'canonicalBaseUrl',
  'defaultSocialImage',
  'footerTagline',
  'copyrightOwner',
] as const;

const MEDIA_REF_ALLOWED_KEYS = [
  'id',
  'url',
  'altText',
  'width',
  'height',
  'caption',
] as const;

const DOCUMENT_REF_ALLOWED_KEYS = [
  'id',
  'label',
  'url',
  'mimeType',
  'generatedFallback',
] as const;

const NAVIGATION_ITEM_ALLOWED_KEYS = [
  'id',
  'label',
  'destinationType',
  'destination',
  'openInNewTab',
  'sortOrder',
  'enabled',
] as const;

const PROFILE_ALLOWED_KEYS = [
  'displayName',
  'professionalTitle',
  'headline',
  'subheadline',
  'resumeSummary',
  'aboutHeading',
  'aboutParagraphs',
  'focusAreas',
  'locationLabel',
  'availabilityLabel',
  'portrait',
  'cvAsset',
  'heroCtas',
] as const;

const FOCUS_AREA_ALLOWED_KEYS = ['id', 'area', 'detail'] as const;

const ACTION_LINK_ALLOWED_KEYS = [
  'id',
  'label',
  'destinationType',
  'destination',
  'variant',
  'openInNewTab',
  'enabled',
] as const;

const ACTION_LINK_VARIANTS = ['primary', 'secondary'] as const;

const PROJECT_ALLOWED_KEYS = [
  'id',
  'slug',
  'title',
  'subtitle',
  'category',
  'projectType',
  'role',
  'periodLabel',
  'startDate',
  'endDate',
  'featured',
  'sortOrder',
  'summary',
  'architectureHighlights',
  'stack',
  'coverMedia',
  'diagramKey',
  'repositoryUrl',
  'liveUrl',
  'caseStudy',
  'seo',
] as const;

const CASE_STUDY_ALLOWED_KEYS = ['problem', 'solution', 'keyMechanisms'] as const;
const CASE_STUDY_MECHANISM_ALLOWED_KEYS = ['label', 'detail'] as const;
const PROJECT_SEO_ALLOWED_KEYS = ['title', 'description', 'socialImage'] as const;

const EXPERIENCE_ALLOWED_KEYS = [
  'id',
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
  'sortOrder',
] as const;

const SKILL_CATEGORY_ALLOWED_KEYS = [
  'id',
  'name',
  'description',
  'sortOrder',
  'skills',
] as const;

const SKILL_ALLOWED_KEYS = ['id', 'name', 'proficiencyLabel', 'sortOrder'] as const;

const EDUCATION_ALLOWED_KEYS = [
  'id',
  'degree',
  'institution',
  'fieldOfStudy',
  'location',
  'startDate',
  'endDate',
  'periodLabel',
  'details',
  'sortOrder',
] as const;

const CERTIFICATION_ALLOWED_KEYS = [
  'id',
  'title',
  'issuer',
  'issueDate',
  'displayDate',
  'focus',
  'credentialUrl',
  'media',
  'sortOrder',
] as const;

const ARTICLE_ALLOWED_KEYS = [
  'id',
  'slug',
  'kind',
  'title',
  'publishedDisplayDate',
  'readTime',
  'summary',
  'body',
  'codeSnippet',
  'externalUrl',
  'sortOrder',
] as const;

const ARTICLE_KINDS = ['Medium Essay', 'Technical Note'] as const;
const ARTICLE_CODE_SNIPPET_ALLOWED_KEYS = ['filename', 'code'] as const;

const PROFESSIONAL_LINK_ALLOWED_KEYS = [
  'id',
  'label',
  'platform',
  'url',
  'iconKey',
  'sortOrder',
  'enabled',
] as const;

const SECTION_CONFIGURATION_ALLOWED_KEYS = [
  'sections',
  'theme',
  'projectPresentation',
] as const;

const SECTION_CONFIG_ENTRY_ALLOWED_KEYS = [
  'key',
  'enabled',
  'order',
  'layoutVariant',
] as const;

const THEME_CONFIGURATION_ALLOWED_KEYS = ['preset', 'typography', 'tokens'] as const;

const THEME_TOKEN_KEYS = [
  'accent',
  'accentHover',
  'paper',
  'stone',
  'surface',
  'prussian',
  'textPrimary',
  'textInverse',
] as const;

const PROJECT_PRESENTATION_ALLOWED_KEYS = ['cardVariant', 'caseStudyVariant'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isOneOf<T extends readonly string[]>(value: unknown, allowlist: T): value is T[number] {
  return typeof value === 'string' && (allowlist as readonly string[]).includes(value);
}

function assertAllowedKeys(
  record: Record<string, unknown>,
  allowedKeys: readonly string[],
  path: string,
  issues: string[],
): void {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      issues.push(`${path}.${key} is not an allowed public property`);
    }
  }
}

function validateOptionalNonEmptyString(
  value: unknown,
  path: string,
  issues: string[],
): void {
  if (value !== undefined && !isNonEmptyString(value)) {
    issues.push(`${path} must be a non-empty string when provided`);
  }
}

function validateOptionalDateString(value: unknown, path: string, issues: string[]): void {
  if (value !== undefined && (typeof value !== 'string' || !YEAR_MONTH_PATTERN.test(value))) {
    issues.push(`${path} must use YYYY-MM or YYYY-MM-DD format`);
  }
}

function validateNonNegativeInt(value: unknown, path: string, issues: string[]): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    issues.push(`${path} must be a non-negative integer`);
  }
}

function validateUniqueId(
  value: unknown,
  seenIds: Set<string>,
  path: string,
  issues: string[],
): void {
  if (!isNonEmptyString(value)) {
    issues.push(`${path}.id is required`);
    return;
  }
  if (seenIds.has(value)) {
    issues.push(`${path}.id "${value}" is duplicated`);
    return;
  }
  seenIds.add(value);
}

function hasUnsafePathSegments(rawPath: string): boolean {
  if (INVALID_PERCENT_ENCODING_PATTERN.test(rawPath)) {
    return true;
  }
  const segments = rawPath.split('/');
  for (const segment of segments) {
    if (ENCODED_SLASH_OR_BACKSLASH_PATTERN.test(segment)) {
      return true;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return true;
    }
    if (decoded.includes('/') || decoded.includes('\\')) {
      return true;
    }
    if (decoded === '.' || decoded === '..') {
      return true;
    }
    // Also reject nested encoded dot segments (e.g. %252e%252e)
    if (/%2e/i.test(decoded)) {
      return true;
    }
  }
  return false;
}

export function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value);
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value);
}

export function isSafeUrl(value: unknown, options: SafeUrlOptions = {}): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;

  // Reject control characters, whitespace inside URLs, backslashes, and malformed percent escapes
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) return false;
  if (trimmed.includes('\\')) return false;
  if (INVALID_PERCENT_ENCODING_PATTERN.test(trimmed)) return false;

  if (options.allowAnchor && trimmed.startsWith('#')) {
    return FRAGMENT_ANCHOR_PATTERN.test(trimmed);
  }

  if (options.allowRelative && trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return false;
    const pathPart = trimmed.split(/[?#]/)[0];
    if (hasUnsafePathSegments(pathPart)) return false;

    try {
      const normalized = new URL(trimmed, 'https://placeholder.invalid');
      if (normalized.origin !== 'https://placeholder.invalid') return false;
      if (hasUnsafePathSegments(normalized.pathname)) return false;
      return true;
    } catch {
      return false;
    }
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      if (!parsed.hostname) return false;
      if (parsed.username !== '' || parsed.password !== '') return false;
      const afterScheme = trimmed.slice('https://'.length);
      const pathStart = afterScheme.search(/[/?#]/);
      if (pathStart !== -1 && afterScheme[pathStart] === '/') {
        const rawPath = afterScheme.slice(pathStart).split(/[?#]/)[0];
        if (hasUnsafePathSegments(rawPath)) return false;
      }
      if (hasUnsafePathSegments(parsed.pathname)) return false;
      return true;
    }

    if (options.allowMailto && parsed.protocol === 'mailto:') {
      if (parsed.username !== '' || parsed.password !== '' || parsed.hostname !== '') {
        return false;
      }
      if (parsed.search !== '' || parsed.hash !== '') {
        return false;
      }
      return MAILTO_ADDRESS_PATTERN.test(parsed.pathname);
    }

    if (options.allowTel && parsed.protocol === 'tel:') {
      if (parsed.username !== '' || parsed.password !== '' || parsed.hostname !== '') {
        return false;
      }
      if (parsed.search !== '' || parsed.hash !== '') {
        return false;
      }
      return /^\+?[0-9().-]{3,}$/.test(parsed.pathname);
    }

    return false;
  } catch {
    return false;
  }
}

function validateStringArray(
  value: unknown,
  path: string,
  issues: string[],
  { minLength = 0 }: { minLength?: number } = {},
): void {
  if (!Array.isArray(value)) {
    issues.push(`${path} must be an array`);
    return;
  }
  if (value.length < minLength) {
    issues.push(`${path} must contain at least ${minLength} item(s)`);
  }
  value.forEach((item, idx) => {
    if (!isNonEmptyString(item)) {
      issues.push(`${path}[${idx}] must be a non-empty string`);
    }
  });
}

function validateMediaRef(value: unknown, path: string, issues: string[]): void {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return;
  }
  assertAllowedKeys(value, MEDIA_REF_ALLOWED_KEYS, path, issues);
  if (!isNonEmptyString(value.id)) issues.push(`${path}.id is required`);
  if (!isSafeUrl(value.url, { allowRelative: true })) {
    issues.push(`${path}.url must be a safe https: URL or relative / path`);
  }
  if (!isNonEmptyString(value.altText)) {
    issues.push(`${path}.altText is required`);
  }
  if (
    value.width !== undefined &&
    (typeof value.width !== 'number' || !Number.isFinite(value.width) || value.width <= 0)
  ) {
    issues.push(`${path}.width must be a positive finite number`);
  }
  if (
    value.height !== undefined &&
    (typeof value.height !== 'number' || !Number.isFinite(value.height) || value.height <= 0)
  ) {
    issues.push(`${path}.height must be a positive finite number`);
  }
  validateOptionalNonEmptyString(value.caption, `${path}.caption`, issues);
}

function validateProjectItemEntry(
  proj: unknown,
  context: {
    path: string;
    seenIds: Set<string>;
    seenSlugs: Set<string>;
  },
  issues: string[],
): void {
  const { path: p, seenIds, seenSlugs } = context;

  if (!isRecord(proj)) {
    issues.push(`${p} must be an object`);
    return;
  }

  assertAllowedKeys(proj, PROJECT_ALLOWED_KEYS, p, issues);
  validateUniqueId(proj.id, seenIds, p, issues);

  if (!isValidSlug(proj.slug)) {
    issues.push(`${p}.slug "${String(proj.slug)}" must be a lowercase hyphenated slug`);
  } else if (seenSlugs.has(proj.slug)) {
    issues.push(`${p}.slug "${proj.slug}" is duplicated`);
  } else {
    seenSlugs.add(proj.slug);
  }

  if (!isNonEmptyString(proj.title)) issues.push(`${p}.title is required`);
  if (!isNonEmptyString(proj.subtitle)) issues.push(`${p}.subtitle is required`);
  if (!isOneOf(proj.category, PROJECT_CATEGORIES)) {
    issues.push(`${p}.category "${String(proj.category)}" is invalid`);
  }
  if (proj.projectType !== undefined && !isOneOf(proj.projectType, PROJECT_TYPES)) {
    issues.push(`${p}.projectType "${String(proj.projectType)}" is invalid`);
  }
  validateOptionalNonEmptyString(proj.role, `${p}.role`, issues);
  validateOptionalNonEmptyString(proj.periodLabel, `${p}.periodLabel`, issues);
  validateOptionalDateString(proj.startDate, `${p}.startDate`, issues);
  validateOptionalDateString(proj.endDate, `${p}.endDate`, issues);

  if (typeof proj.featured !== 'boolean') issues.push(`${p}.featured must be boolean`);
  validateNonNegativeInt(proj.sortOrder, `${p}.sortOrder`, issues);
  if (!isNonEmptyString(proj.summary)) issues.push(`${p}.summary is required`);
  validateStringArray(proj.architectureHighlights, `${p}.architectureHighlights`, issues, {
    minLength: 1,
  });
  validateStringArray(proj.stack, `${p}.stack`, issues, { minLength: 1 });

  if (proj.coverMedia !== undefined) {
    validateMediaRef(proj.coverMedia, `${p}.coverMedia`, issues);
  }
  if (proj.diagramKey !== undefined && !isOneOf(proj.diagramKey, DIAGRAM_KEYS)) {
    issues.push(`${p}.diagramKey "${String(proj.diagramKey)}" is not allowlisted`);
  }
  if (proj.repositoryUrl !== undefined && !isSafeUrl(proj.repositoryUrl)) {
    issues.push(`${p}.repositoryUrl must be a safe https: URL`);
  }
  if (proj.liveUrl !== undefined && !isSafeUrl(proj.liveUrl)) {
    issues.push(`${p}.liveUrl must be a safe https: URL`);
  }

  if (!isRecord(proj.caseStudy)) {
    issues.push(`${p}.caseStudy must be an object`);
  } else {
    assertAllowedKeys(proj.caseStudy, CASE_STUDY_ALLOWED_KEYS, `${p}.caseStudy`, issues);
    if (!isNonEmptyString(proj.caseStudy.problem)) {
      issues.push(`${p}.caseStudy.problem is required`);
    }
    if (!isNonEmptyString(proj.caseStudy.solution)) {
      issues.push(`${p}.caseStudy.solution is required`);
    }
    if (
      !Array.isArray(proj.caseStudy.keyMechanisms) ||
      proj.caseStudy.keyMechanisms.length === 0
    ) {
      issues.push(`${p}.caseStudy.keyMechanisms must be non-empty`);
    } else {
      proj.caseStudy.keyMechanisms.forEach((m, mIdx) => {
        const mp = `${p}.caseStudy.keyMechanisms[${mIdx}]`;
        if (!isRecord(m)) {
          issues.push(`${mp} must be an object`);
          return;
        }
        assertAllowedKeys(m, CASE_STUDY_MECHANISM_ALLOWED_KEYS, mp, issues);
        if (!isNonEmptyString(m.label) || !isNonEmptyString(m.detail)) {
          issues.push(`${mp} requires label and detail`);
        }
      });
    }
  }

  if (proj.seo !== undefined) {
    const sp = `${p}.seo`;
    if (!isRecord(proj.seo)) {
      issues.push(`${sp} must be an object`);
    } else {
      assertAllowedKeys(proj.seo, PROJECT_SEO_ALLOWED_KEYS, sp, issues);
      validateOptionalNonEmptyString(proj.seo.title, `${sp}.title`, issues);
      validateOptionalNonEmptyString(proj.seo.description, `${sp}.description`, issues);
      if (proj.seo.socialImage !== undefined) {
        validateMediaRef(proj.seo.socialImage, `${sp}.socialImage`, issues);
      }
    }
  }
}

export function validateProjectItem(input: unknown): ProjectItem {
  const issues: string[] = [];
  validateProjectItemEntry(
    input,
    {
      path: 'project',
      seenIds: new Set<string>(),
      seenSlugs: new Set<string>(),
    },
    issues,
  );

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as ProjectItem;
}

function validateExperienceItemEntry(
  exp: unknown,
  context: {
    path: string;
    seenIds: Set<string>;
  },
  issues: string[],
): void {
  const { path: p, seenIds } = context;
  if (!isRecord(exp)) {
    issues.push(`${p} must be an object`);
    return;
  }
  assertAllowedKeys(exp, EXPERIENCE_ALLOWED_KEYS, p, issues);
  validateUniqueId(exp.id, seenIds, p, issues);
  for (const field of ['roleTitle', 'company', 'location', 'periodLabel', 'summary'] as const) {
    if (!isNonEmptyString(exp[field])) issues.push(`${p}.${field} is required`);
  }
  validateOptionalNonEmptyString(exp.employmentType, `${p}.employmentType`, issues);
  validateOptionalDateString(exp.startDate, `${p}.startDate`, issues);
  validateOptionalDateString(exp.endDate, `${p}.endDate`, issues);
  if (exp.isCurrent === true && exp.endDate !== undefined) {
    issues.push(`${p}.endDate must be omitted when isCurrent is true`);
  }
  if (typeof exp.isCurrent !== 'boolean') issues.push(`${p}.isCurrent must be boolean`);
  validateStringArray(exp.highlights, `${p}.highlights`, issues, { minLength: 1 });
  validateStringArray(exp.stack, `${p}.stack`, issues, { minLength: 1 });
  validateNonNegativeInt(exp.sortOrder, `${p}.sortOrder`, issues);
}

export function validateExperienceItem(input: unknown): ExperienceItem {
  const issues: string[] = [];
  validateExperienceItemEntry(
    input,
    {
      path: 'experience',
      seenIds: new Set<string>(),
    },
    issues,
  );

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as ExperienceItem;
}

function validateSkillItemEntry(
  sk: unknown,
  context: {
    path: string;
    seenIds: Set<string>;
  },
  issues: string[],
): void {
  const { path: sp, seenIds } = context;
  if (!isRecord(sk)) {
    issues.push(`${sp} must be an object`);
    return;
  }
  assertAllowedKeys(sk, SKILL_ALLOWED_KEYS, sp, issues);
  validateUniqueId(sk.id, seenIds, sp, issues);
  if (!isNonEmptyString(sk.name)) issues.push(`${sp}.name is required`);
  validateOptionalNonEmptyString(sk.proficiencyLabel, `${sp}.proficiencyLabel`, issues);
  validateNonNegativeInt(sk.sortOrder, `${sp}.sortOrder`, issues);
}

export function validateSkillItem(input: unknown): SkillItem {
  const issues: string[] = [];
  validateSkillItemEntry(
    input,
    {
      path: 'skill',
      seenIds: new Set<string>(),
    },
    issues,
  );

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as SkillItem;
}

function validateSkillCategoryItemEntry(
  cat: unknown,
  context: {
    path: string;
    seenCategoryIds: Set<string>;
    seenSkillIds: Set<string>;
  },
  issues: string[],
): void {
  const { path: p, seenCategoryIds, seenSkillIds } = context;
  if (!isRecord(cat)) {
    issues.push(`${p} must be an object`);
    return;
  }
  assertAllowedKeys(cat, SKILL_CATEGORY_ALLOWED_KEYS, p, issues);
  validateUniqueId(cat.id, seenCategoryIds, p, issues);
  if (!isNonEmptyString(cat.name)) issues.push(`${p}.name is required`);
  if (!isNonEmptyString(cat.description)) issues.push(`${p}.description is required`);
  validateNonNegativeInt(cat.sortOrder, `${p}.sortOrder`, issues);
  if (!Array.isArray(cat.skills) || cat.skills.length === 0) {
    issues.push(`${p}.skills must be non-empty`);
  } else {
    cat.skills.forEach((sk, sIdx) => {
      validateSkillItemEntry(
        sk,
        {
          path: `${p}.skills[${sIdx}]`,
          seenIds: seenSkillIds,
        },
        issues,
      );
    });
  }
}

export function validateSkillCategoryItem(input: unknown): SkillCategoryItem {
  const issues: string[] = [];
  validateSkillCategoryItemEntry(
    input,
    {
      path: 'skillCategory',
      seenCategoryIds: new Set<string>(),
      seenSkillIds: new Set<string>(),
    },
    issues,
  );

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as SkillCategoryItem;
}

function validateEducationItemEntry(
  edu: unknown,
  context: {
    path: string;
    seenIds: Set<string>;
  },
  issues: string[],
): void {
  const { path: p, seenIds } = context;
  if (!isRecord(edu)) {
    issues.push(`${p} must be an object`);
    return;
  }
  assertAllowedKeys(edu, EDUCATION_ALLOWED_KEYS, p, issues);
  validateUniqueId(edu.id, seenIds, p, issues);
  for (const field of ['degree', 'institution', 'location', 'periodLabel'] as const) {
    if (!isNonEmptyString(edu[field])) issues.push(`${p}.${field} is required`);
  }
  validateOptionalNonEmptyString(edu.fieldOfStudy, `${p}.fieldOfStudy`, issues);
  validateOptionalDateString(edu.startDate, `${p}.startDate`, issues);
  validateOptionalDateString(edu.endDate, `${p}.endDate`, issues);
  validateOptionalNonEmptyString(edu.details, `${p}.details`, issues);
  validateNonNegativeInt(edu.sortOrder, `${p}.sortOrder`, issues);
}

export function validateEducationItem(input: unknown): EducationItem {
  const issues: string[] = [];
  validateEducationItemEntry(
    input,
    {
      path: 'education',
      seenIds: new Set<string>(),
    },
    issues,
  );

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as EducationItem;
}

function validateCertificationItemEntry(
  cert: unknown,
  context: {
    path: string;
    seenIds: Set<string>;
  },
  issues: string[],
): void {
  const { path: p, seenIds } = context;
  if (!isRecord(cert)) {
    issues.push(`${p} must be an object`);
    return;
  }
  assertAllowedKeys(cert, CERTIFICATION_ALLOWED_KEYS, p, issues);
  validateUniqueId(cert.id, seenIds, p, issues);
  for (const field of ['title', 'issuer', 'displayDate', 'focus'] as const) {
    if (!isNonEmptyString(cert[field])) issues.push(`${p}.${field} is required`);
  }
  validateOptionalDateString(cert.issueDate, `${p}.issueDate`, issues);
  if (cert.credentialUrl !== undefined && !isSafeUrl(cert.credentialUrl)) {
    issues.push(`${p}.credentialUrl must be a safe https: URL`);
  }
  if (cert.media !== undefined) {
    validateMediaRef(cert.media, `${p}.media`, issues);
  }
  validateNonNegativeInt(cert.sortOrder, `${p}.sortOrder`, issues);
}

export function validateCertificationItem(input: unknown): CertificationItem {
  const issues: string[] = [];
  validateCertificationItemEntry(
    input,
    {
      path: 'certification',
      seenIds: new Set<string>(),
    },
    issues,
  );

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as CertificationItem;
}

export function validateSectionConfig(value: unknown, issues: string[]): void {
  if (!isRecord(value)) {
    issues.push('sectionConfiguration must be an object');
    return;
  }
  assertAllowedKeys(value, SECTION_CONFIGURATION_ALLOWED_KEYS, 'sectionConfiguration', issues);

  if (!Array.isArray(value.sections) || value.sections.length === 0) {
    issues.push('sectionConfiguration.sections must be a non-empty array');
  } else {
    const seenKeys = new Set<SectionKey>();
    value.sections.forEach((entry, idx) => {
      const p = `sectionConfiguration.sections[${idx}]`;
      if (!isRecord(entry)) {
        issues.push(`${p} must be an object`);
        return;
      }
      assertAllowedKeys(entry, SECTION_CONFIG_ENTRY_ALLOWED_KEYS, p, issues);
      if (!isOneOf(entry.key, SECTION_KEYS)) {
        issues.push(`${p}.key "${String(entry.key)}" is not an allowlisted section key`);
        return;
      }
      if (seenKeys.has(entry.key)) {
        issues.push(`${p}.key "${entry.key}" is duplicated`);
      }
      seenKeys.add(entry.key);

      if (typeof entry.enabled !== 'boolean') {
        issues.push(`${p}.enabled must be a boolean`);
      }
      validateNonNegativeInt(entry.order, `${p}.order`, issues);
      const allowedVariants = SECTION_LAYOUT_VARIANTS[entry.key];
      if (!isOneOf(entry.layoutVariant, allowedVariants)) {
        issues.push(
          `${p}.layoutVariant "${String(entry.layoutVariant)}" is not supported for section "${entry.key}"`,
        );
      }
    });
  }

  if (!isRecord(value.theme)) {
    issues.push('sectionConfiguration.theme must be an object');
  } else {
    assertAllowedKeys(value.theme, THEME_CONFIGURATION_ALLOWED_KEYS, 'sectionConfiguration.theme', issues);
    if (!isOneOf(value.theme.preset, THEME_PRESETS)) {
      issues.push(`sectionConfiguration.theme.preset "${String(value.theme.preset)}" is unsupported`);
    }
    if (!isOneOf(value.theme.typography, TYPOGRAPHY_PRESETS)) {
      issues.push(
        `sectionConfiguration.theme.typography "${String(value.theme.typography)}" is unsupported`,
      );
    }
    if (!isRecord(value.theme.tokens)) {
      issues.push('sectionConfiguration.theme.tokens must be an object');
    } else {
      assertAllowedKeys(
        value.theme.tokens,
        THEME_TOKEN_KEYS,
        'sectionConfiguration.theme.tokens',
        issues,
      );
      for (const tokenKey of THEME_TOKEN_KEYS) {
        const tokenValue = value.theme.tokens[tokenKey];
        // textInverse is optional for backward compatibility
        if (tokenKey === 'textInverse' && tokenValue === undefined) {
          continue;
        }
        if (!isValidHexColor(tokenValue)) {
          issues.push(
            `sectionConfiguration.theme.tokens.${tokenKey} must be a 6-digit hex color`,
          );
        }
      }
    }
  }

  if (!isRecord(value.projectPresentation)) {
    issues.push('sectionConfiguration.projectPresentation must be an object');
  } else {
    assertAllowedKeys(
      value.projectPresentation,
      PROJECT_PRESENTATION_ALLOWED_KEYS,
      'sectionConfiguration.projectPresentation',
      issues,
    );
    if (!isOneOf(value.projectPresentation.cardVariant, PROJECT_CARD_VARIANTS)) {
      issues.push(
        `sectionConfiguration.projectPresentation.cardVariant "${String(value.projectPresentation.cardVariant)}" is unsupported`,
      );
    }
    if (!isOneOf(value.projectPresentation.caseStudyVariant, CASE_STUDY_VARIANTS)) {
      issues.push(
        `sectionConfiguration.projectPresentation.caseStudyVariant "${String(value.projectPresentation.caseStudyVariant)}" is unsupported`,
      );
    }
  }
}

function validateSlugRedirects(value: unknown, issues: string[]): void {
  if (value === undefined) {
    return;
  }

  if (!Array.isArray(value)) {
    issues.push('slugRedirects must be an array when provided');
    return;
  }

  const seenOldSlugs = new Set<string>();
  value.forEach((entry, idx) => {
    const p = `slugRedirects[${idx}]`;
    if (!isRecord(entry)) {
      issues.push(`${p} must be an object`);
      return;
    }

    assertAllowedKeys(entry, SLUG_REDIRECT_ALLOWED_KEYS, p, issues);

    const oldSlugValid = isValidSlug(entry.oldSlug);
    const newSlugValid = isValidSlug(entry.newSlug);

    if (!oldSlugValid) {
      issues.push(`${p}.oldSlug "${String(entry.oldSlug)}" must be a lowercase hyphenated slug`);
    } else if (seenOldSlugs.has(entry.oldSlug as string)) {
      issues.push(`${p}.oldSlug "${String(entry.oldSlug)}" is duplicated`);
    } else {
      seenOldSlugs.add(entry.oldSlug as string);
    }

    if (!newSlugValid) {
      issues.push(`${p}.newSlug "${String(entry.newSlug)}" must be a lowercase hyphenated slug`);
    }

    if (oldSlugValid && newSlugValid && entry.oldSlug === entry.newSlug) {
      issues.push(`${p} cannot redirect slug "${String(entry.oldSlug)}" to itself`);
    }
  });
}

export function validatePortfolioData(input: unknown): PublishedPortfolioData {
  const issues: string[] = [];

  if (!isRecord(input)) {
    throw new PortfolioValidationError(['Portfolio payload must be a plain object']);
  }

  assertAllowedKeys(input, ROOT_ALLOWED_KEYS, 'portfolio', issues);

  if (input.schemaVersion !== PORTFOLIO_SCHEMA_VERSION) {
    issues.push(`schemaVersion must equal ${PORTFOLIO_SCHEMA_VERSION}`);
  }

  // Site settings
  if (!isRecord(input.siteSettings)) {
    issues.push('siteSettings must be an object');
  } else {
    assertAllowedKeys(input.siteSettings, SITE_SETTINGS_ALLOWED_KEYS, 'siteSettings', issues);
    if (!isNonEmptyString(input.siteSettings.siteName)) issues.push('siteSettings.siteName is required');
    if (!isNonEmptyString(input.siteSettings.defaultSeoTitle)) {
      issues.push('siteSettings.defaultSeoTitle is required');
    }
    if (!isNonEmptyString(input.siteSettings.defaultSeoDescription)) {
      issues.push('siteSettings.defaultSeoDescription is required');
    }
    if (
      input.siteSettings.canonicalBaseUrl !== undefined &&
      !isSafeUrl(input.siteSettings.canonicalBaseUrl)
    ) {
      issues.push('siteSettings.canonicalBaseUrl must be a safe https: URL');
    }
    if (input.siteSettings.defaultSocialImage !== undefined) {
      validateMediaRef(input.siteSettings.defaultSocialImage, 'siteSettings.defaultSocialImage', issues);
    }
    if (!isNonEmptyString(input.siteSettings.footerTagline)) {
      issues.push('siteSettings.footerTagline is required');
    }
    if (!isNonEmptyString(input.siteSettings.copyrightOwner)) {
      issues.push('siteSettings.copyrightOwner is required');
    }
  }

  // Navigation
  if (!Array.isArray(input.navigation)) {
    issues.push('navigation must be an array');
  } else {
    const seenNavIds = new Set<string>();
    input.navigation.forEach((nav, idx) => {
      const p = `navigation[${idx}]`;
      if (!isRecord(nav)) {
        issues.push(`${p} must be an object`);
        return;
      }
      assertAllowedKeys(nav, NAVIGATION_ITEM_ALLOWED_KEYS, p, issues);
      validateUniqueId(nav.id, seenNavIds, p, issues);
      if (!isNonEmptyString(nav.label)) issues.push(`${p}.label is required`);
      if (!isOneOf(nav.destinationType, NAVIGATION_DESTINATION_TYPES)) {
        issues.push(`${p}.destinationType is invalid`);
      } else {
        const safe =
          nav.destinationType === 'anchor'
            ? isSafeUrl(nav.destination, { allowAnchor: true })
            : nav.destinationType === 'internal'
              ? isSafeUrl(nav.destination, { allowRelative: true })
              : isSafeUrl(nav.destination);
        if (!safe) {
          issues.push(`${p}.destination "${String(nav.destination)}" is invalid for ${nav.destinationType}`);
        }
      }
      if (typeof nav.openInNewTab !== 'boolean') issues.push(`${p}.openInNewTab must be boolean`);
      validateNonNegativeInt(nav.sortOrder, `${p}.sortOrder`, issues);
      if (typeof nav.enabled !== 'boolean') issues.push(`${p}.enabled must be boolean`);
    });
  }

  // Profile
  if (!isRecord(input.profile)) {
    issues.push('profile must be an object');
  } else {
    assertAllowedKeys(input.profile, PROFILE_ALLOWED_KEYS, 'profile', issues);
    for (const field of [
      'displayName',
      'professionalTitle',
      'headline',
      'subheadline',
      'resumeSummary',
      'aboutHeading',
      'locationLabel',
    ] as const) {
      if (!isNonEmptyString(input.profile[field])) {
        issues.push(`profile.${field} is required`);
      }
    }
    validateOptionalNonEmptyString(input.profile.availabilityLabel, 'profile.availabilityLabel', issues);
    validateStringArray(input.profile.aboutParagraphs, 'profile.aboutParagraphs', issues, {
      minLength: 1,
    });
    if (!Array.isArray(input.profile.focusAreas)) {
      issues.push('profile.focusAreas must be an array');
    } else {
      const seenFocusIds = new Set<string>();
      input.profile.focusAreas.forEach((fa, idx) => {
        const p = `profile.focusAreas[${idx}]`;
        if (!isRecord(fa)) {
          issues.push(`${p} must be an object`);
          return;
        }
        assertAllowedKeys(fa, FOCUS_AREA_ALLOWED_KEYS, p, issues);
        validateUniqueId(fa.id, seenFocusIds, p, issues);
        if (!isNonEmptyString(fa.area)) issues.push(`${p}.area is required`);
        if (!isNonEmptyString(fa.detail)) issues.push(`${p}.detail is required`);
      });
    }
    if (input.profile.portrait !== undefined) {
      validateMediaRef(input.profile.portrait, 'profile.portrait', issues);
    }
    if (!isRecord(input.profile.cvAsset)) {
      issues.push('profile.cvAsset must be an object');
    } else {
      assertAllowedKeys(input.profile.cvAsset, DOCUMENT_REF_ALLOWED_KEYS, 'profile.cvAsset', issues);
      if (!isNonEmptyString(input.profile.cvAsset.id)) issues.push('profile.cvAsset.id is required');
      if (!isNonEmptyString(input.profile.cvAsset.label)) issues.push('profile.cvAsset.label is required');
      if (
        input.profile.cvAsset.url !== undefined &&
        !isSafeUrl(input.profile.cvAsset.url, { allowRelative: true })
      ) {
        issues.push('profile.cvAsset.url must be a safe URL');
      }
      if (
        input.profile.cvAsset.mimeType !== undefined &&
        input.profile.cvAsset.mimeType !== 'application/pdf'
      ) {
        issues.push('profile.cvAsset.mimeType must be "application/pdf" when provided');
      }
      if (typeof input.profile.cvAsset.generatedFallback !== 'boolean') {
        issues.push('profile.cvAsset.generatedFallback must be boolean');
      }
    }
    if (!Array.isArray(input.profile.heroCtas)) {
      issues.push('profile.heroCtas must be an array');
    } else {
      const seenCtaIds = new Set<string>();
      input.profile.heroCtas.forEach((cta, idx) => {
        const p = `profile.heroCtas[${idx}]`;
        if (!isRecord(cta)) {
          issues.push(`${p} must be an object`);
          return;
        }
        assertAllowedKeys(cta, ACTION_LINK_ALLOWED_KEYS, p, issues);
        validateUniqueId(cta.id, seenCtaIds, p, issues);
        if (!isNonEmptyString(cta.label)) issues.push(`${p}.label is required`);
        if (!isOneOf(cta.destinationType, NAVIGATION_DESTINATION_TYPES)) {
          issues.push(`${p}.destinationType is invalid`);
        } else if (
          !isSafeUrl(cta.destination, {
            allowAnchor: cta.destinationType === 'anchor',
            allowRelative: cta.destinationType === 'internal',
          })
        ) {
          issues.push(`${p}.destination is unsafe or malformed`);
        }
        if (!isOneOf(cta.variant, ACTION_LINK_VARIANTS)) {
          issues.push(`${p}.variant must be "primary" or "secondary"`);
        }
        if (cta.openInNewTab !== undefined && typeof cta.openInNewTab !== 'boolean') {
          issues.push(`${p}.openInNewTab must be boolean when provided`);
        }
        if (typeof cta.enabled !== 'boolean') {
          issues.push(`${p}.enabled must be boolean`);
        }
      });
    }
  }

  // Projects
  if (!Array.isArray(input.projects) || input.projects.length === 0) {
    issues.push('projects must be a non-empty array');
  } else {
    const seenSlugs = new Set<string>();
    const seenIds = new Set<string>();
    input.projects.forEach((proj, idx) => {
      validateProjectItemEntry(
        proj,
        {
          path: `projects[${idx}]`,
          seenIds,
          seenSlugs,
        },
        issues,
      );
    });
  }

  // Experience
  if (!Array.isArray(input.experience)) {
    issues.push('experience must be an array');
  } else {
    const seenExpIds = new Set<string>();
    input.experience.forEach((exp, idx) => {
      validateExperienceItemEntry(
        exp,
        { path: `experience[${idx}]`, seenIds: seenExpIds },
        issues,
      );
    });
  }

  // Skill categories
  if (!Array.isArray(input.skillCategories)) {
    issues.push('skillCategories must be an array');
  } else {
    const seenCategoryIds = new Set<string>();
    const seenSkillIds = new Set<string>();
    input.skillCategories.forEach((cat, idx) => {
      validateSkillCategoryItemEntry(
        cat,
        {
          path: `skillCategories[${idx}]`,
          seenCategoryIds,
          seenSkillIds,
        },
        issues,
      );
    });
  }

  // Education
  if (!Array.isArray(input.education)) {
    issues.push('education must be an array');
  } else {
    const seenEduIds = new Set<string>();
    input.education.forEach((edu, idx) => {
      validateEducationItemEntry(
        edu,
        { path: `education[${idx}]`, seenIds: seenEduIds },
        issues,
      );
    });
  }

  // Certifications
  if (!Array.isArray(input.certifications)) {
    issues.push('certifications must be an array');
  } else {
    const seenCertIds = new Set<string>();
    input.certifications.forEach((cert, idx) => {
      validateCertificationItemEntry(
        cert,
        { path: `certifications[${idx}]`, seenIds: seenCertIds },
        issues,
      );
    });
  }

  // Articles (optional)
  if (!Array.isArray(input.articles)) {
    issues.push('articles must be an array');
  } else {
    const seenArticleIds = new Set<string>();
    const seenArticleSlugs = new Set<string>();
    input.articles.forEach((art, idx) => {
      const p = `articles[${idx}]`;
      if (!isRecord(art)) {
        issues.push(`${p} must be an object`);
        return;
      }
      assertAllowedKeys(art, ARTICLE_ALLOWED_KEYS, p, issues);
      validateUniqueId(art.id, seenArticleIds, p, issues);
      if (!isValidSlug(art.slug)) issues.push(`${p}.slug is invalid`);
      else if (seenArticleSlugs.has(art.slug)) issues.push(`${p}.slug "${art.slug}" is duplicated`);
      else seenArticleSlugs.add(art.slug);

      if (!isOneOf(art.kind, ARTICLE_KINDS)) {
        issues.push(`${p}.kind "${String(art.kind)}" is invalid`);
      }
      for (const field of ['title', 'publishedDisplayDate', 'readTime', 'summary'] as const) {
        if (!isNonEmptyString(art[field])) issues.push(`${p}.${field} is required`);
      }
      if (art.body !== undefined) {
        validateStringArray(art.body, `${p}.body`, issues, { minLength: 1 });
      }
      if (art.codeSnippet !== undefined) {
        const cp = `${p}.codeSnippet`;
        if (!isRecord(art.codeSnippet)) {
          issues.push(`${cp} must be an object`);
        } else {
          assertAllowedKeys(art.codeSnippet, ARTICLE_CODE_SNIPPET_ALLOWED_KEYS, cp, issues);
          if (!isNonEmptyString(art.codeSnippet.filename)) {
            issues.push(`${cp}.filename is required`);
          }
          if (!isNonEmptyString(art.codeSnippet.code)) {
            issues.push(`${cp}.code is required`);
          }
        }
      }
      if (art.externalUrl !== undefined && !isSafeUrl(art.externalUrl)) {
        issues.push(`${p}.externalUrl must be a safe https: URL`);
      }
      validateNonNegativeInt(art.sortOrder, `${p}.sortOrder`, issues);
    });
  }

  // Social & contact links
  for (const [key, allowMailto, allowTel] of [
    ['socialLinks', false, false],
    ['contactLinks', true, true],
  ] as const) {
    const list = input[key];
    if (!Array.isArray(list)) {
      issues.push(`${key} must be an array`);
      continue;
    }
    const seenLinkIds = new Set<string>();
    list.forEach((link, idx) => {
      const p = `${key}[${idx}]`;
      if (!isRecord(link)) {
        issues.push(`${p} must be an object`);
        return;
      }
      assertAllowedKeys(link, PROFESSIONAL_LINK_ALLOWED_KEYS, p, issues);
      validateUniqueId(link.id, seenLinkIds, p, issues);
      if (!isNonEmptyString(link.label)) issues.push(`${p}.label is required`);
      if (!isNonEmptyString(link.platform)) issues.push(`${p}.platform is required`);
      if (!isSafeUrl(link.url, { allowMailto, allowTel })) {
        issues.push(`${p}.url "${String(link.url)}" is unsafe or invalid`);
      }
      if (!isOneOf(link.iconKey, ICON_KEYS)) {
        issues.push(`${p}.iconKey "${String(link.iconKey)}" is not allowlisted`);
      }
      validateNonNegativeInt(link.sortOrder, `${p}.sortOrder`, issues);
      if (typeof link.enabled !== 'boolean') issues.push(`${p}.enabled must be boolean`);
    });
  }

  // Section configuration
  validateSectionConfig(input.sectionConfiguration, issues);

  // Optional slug redirects
  validateSlugRedirects(input.slugRedirects, issues);

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as unknown as PublishedPortfolioData;
}

export function validateSectionConfiguration(input: unknown): SectionConfiguration {
  const issues: string[] = [];
  validateSectionConfig(input, issues);
  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }
  return input as unknown as SectionConfiguration;
}

export function getOrderedEnabledSections(
  config: SectionConfiguration,
): SectionConfigEntry[] {
  return [...config.sections]
    .filter((section) => section.enabled)
    .sort((a, b) => a.order - b.order);
}

// ---------------------------------------------------------------------------
// Individual item validators for the five M8.4 content types.
// These are used by the publish-portfolio Edge Function for pre-flight
// validation before calling publish_content_item.
// ---------------------------------------------------------------------------

/**
 * Validates a profile revision payload.
 * Applies the same rules as the profile block inside validatePortfolioData().
 * The id is NOT part of the revision payload for singleton types.
 */
export function validateProfileContent(input: unknown): ProfileContent {
  const issues: string[] = [];
  const p = 'profile';

  if (!isRecord(input)) {
    throw new PortfolioValidationError([`${p} must be an object`]);
  }

  assertAllowedKeys(input, PROFILE_ALLOWED_KEYS, p, issues);

  for (const field of [
    'displayName',
    'professionalTitle',
    'headline',
    'subheadline',
    'resumeSummary',
    'aboutHeading',
    'locationLabel',
  ] as const) {
    if (!isNonEmptyString(input[field])) {
      issues.push(`${p}.${field} is required`);
    }
  }

  validateOptionalNonEmptyString(input.availabilityLabel, `${p}.availabilityLabel`, issues);

  validateStringArray(input.aboutParagraphs, `${p}.aboutParagraphs`, issues, { minLength: 1 });

  if (!Array.isArray(input.focusAreas)) {
    issues.push(`${p}.focusAreas must be an array`);
  } else {
    const seenFocusIds = new Set<string>();
    input.focusAreas.forEach((fa, idx) => {
      const fp = `${p}.focusAreas[${idx}]`;
      if (!isRecord(fa)) {
        issues.push(`${fp} must be an object`);
        return;
      }
      assertAllowedKeys(fa, FOCUS_AREA_ALLOWED_KEYS, fp, issues);
      validateUniqueId(fa.id, seenFocusIds, fp, issues);
      if (!isNonEmptyString(fa.area)) issues.push(`${fp}.area is required`);
      if (!isNonEmptyString(fa.detail)) issues.push(`${fp}.detail is required`);
    });
  }

  if (input.portrait !== undefined) {
    validateMediaRef(input.portrait, `${p}.portrait`, issues);
  }

  if (!isRecord(input.cvAsset)) {
    issues.push(`${p}.cvAsset must be an object`);
  } else {
    assertAllowedKeys(input.cvAsset, DOCUMENT_REF_ALLOWED_KEYS, `${p}.cvAsset`, issues);
    if (!isNonEmptyString(input.cvAsset.id)) issues.push(`${p}.cvAsset.id is required`);
    if (!isNonEmptyString(input.cvAsset.label)) issues.push(`${p}.cvAsset.label is required`);
    if (
      input.cvAsset.url !== undefined &&
      !isSafeUrl(input.cvAsset.url, { allowRelative: true })
    ) {
      issues.push(`${p}.cvAsset.url must be a safe URL`);
    }
    if (
      input.cvAsset.mimeType !== undefined &&
      input.cvAsset.mimeType !== 'application/pdf'
    ) {
      issues.push(`${p}.cvAsset.mimeType must be "application/pdf" when provided`);
    }
    if (typeof input.cvAsset.generatedFallback !== 'boolean') {
      issues.push(`${p}.cvAsset.generatedFallback must be boolean`);
    }
  }

  if (!Array.isArray(input.heroCtas)) {
    issues.push(`${p}.heroCtas must be an array`);
  } else {
    const seenCtaIds = new Set<string>();
    input.heroCtas.forEach((cta, idx) => {
      const cp = `${p}.heroCtas[${idx}]`;
      if (!isRecord(cta)) {
        issues.push(`${cp} must be an object`);
        return;
      }
      assertAllowedKeys(cta, ACTION_LINK_ALLOWED_KEYS, cp, issues);
      validateUniqueId(cta.id, seenCtaIds, cp, issues);
      if (!isNonEmptyString(cta.label)) issues.push(`${cp}.label is required`);
      if (!isOneOf(cta.destinationType, NAVIGATION_DESTINATION_TYPES)) {
        issues.push(`${cp}.destinationType is invalid`);
      } else if (
        !isSafeUrl(cta.destination, {
          allowAnchor: cta.destinationType === 'anchor',
          allowRelative: cta.destinationType === 'internal',
        })
      ) {
        issues.push(`${cp}.destination is unsafe or malformed`);
      }
      if (!isOneOf(cta.variant, ACTION_LINK_VARIANTS)) {
        issues.push(`${cp}.variant must be "primary" or "secondary"`);
      }
      if (cta.openInNewTab !== undefined && typeof cta.openInNewTab !== 'boolean') {
        issues.push(`${cp}.openInNewTab must be boolean when provided`);
      }
      if (typeof cta.enabled !== 'boolean') {
        issues.push(`${cp}.enabled must be boolean`);
      }
    });
  }

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as unknown as ProfileContent;
}

/**
 * Validates a site_settings revision payload.
 * Applies the same rules as the siteSettings block inside validatePortfolioData().
 * The id is NOT part of the revision payload for singleton types.
 */
export function validateSiteSettings(input: unknown): SiteSettings {
  const issues: string[] = [];
  const p = 'site_settings';

  if (!isRecord(input)) {
    throw new PortfolioValidationError([`${p} must be an object`]);
  }

  assertAllowedKeys(input, SITE_SETTINGS_ALLOWED_KEYS, p, issues);

  if (!isNonEmptyString(input.siteName)) issues.push(`${p}.siteName is required`);
  if (!isNonEmptyString(input.defaultSeoTitle)) {
    issues.push(`${p}.defaultSeoTitle is required`);
  }
  if (!isNonEmptyString(input.defaultSeoDescription)) {
    issues.push(`${p}.defaultSeoDescription is required`);
  }
  if (
    input.canonicalBaseUrl !== undefined &&
    !isSafeUrl(input.canonicalBaseUrl)
  ) {
    issues.push(`${p}.canonicalBaseUrl must be a safe https: URL`);
  }
  if (input.defaultSocialImage !== undefined) {
    validateMediaRef(input.defaultSocialImage, `${p}.defaultSocialImage`, issues);
  }
  if (!isNonEmptyString(input.footerTagline)) {
    issues.push(`${p}.footerTagline is required`);
  }
  if (!isNonEmptyString(input.copyrightOwner)) {
    issues.push(`${p}.copyrightOwner is required`);
  }

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as unknown as SiteSettings;
}

/**
 * Validates a navigation_item revision payload combined with item-level id and sortOrder.
 * Applies the same destination rules as the navigation block inside validatePortfolioData().
 */
export function validateNavigationItem(input: unknown): NavigationItem {
  const issues: string[] = [];
  const p = 'navigation_item';

  if (!isRecord(input)) {
    throw new PortfolioValidationError([`${p} must be an object`]);
  }

  assertAllowedKeys(input, NAVIGATION_ITEM_ALLOWED_KEYS, p, issues);

  if (!isNonEmptyString(input.id)) issues.push(`${p}.id is required`);
  if (!isNonEmptyString(input.label)) issues.push(`${p}.label is required`);

  if (!isOneOf(input.destinationType, NAVIGATION_DESTINATION_TYPES)) {
    issues.push(`${p}.destinationType is invalid`);
  } else {
    const safe =
      input.destinationType === 'anchor'
        ? isSafeUrl(input.destination, { allowAnchor: true })
        : input.destinationType === 'internal'
          ? isSafeUrl(input.destination, { allowRelative: true })
          : isSafeUrl(input.destination);
    if (!safe) {
      issues.push(
        `${p}.destination "${String(input.destination)}" is invalid for ${String(input.destinationType)}`,
      );
    }
  }

  if (typeof input.openInNewTab !== 'boolean') issues.push(`${p}.openInNewTab must be boolean`);
  validateNonNegativeInt(input.sortOrder, `${p}.sortOrder`, issues);
  if (typeof input.enabled !== 'boolean') issues.push(`${p}.enabled must be boolean`);

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as unknown as NavigationItem;
}

/**
 * Validates a social_link revision payload combined with item-level id and sortOrder.
 * Accepts only safe HTTPS destinations; mailto: and tel: are not permitted for social links.
 */
export function validateSocialLink(input: unknown): ProfessionalLinkItem {
  const issues: string[] = [];
  const p = 'social_link';

  if (!isRecord(input)) {
    throw new PortfolioValidationError([`${p} must be an object`]);
  }

  assertAllowedKeys(input, PROFESSIONAL_LINK_ALLOWED_KEYS, p, issues);

  if (!isNonEmptyString(input.id)) issues.push(`${p}.id is required`);
  if (!isNonEmptyString(input.label)) issues.push(`${p}.label is required`);
  if (!isNonEmptyString(input.platform)) issues.push(`${p}.platform is required`);
  if (!isSafeUrl(input.url)) {
    issues.push(`${p}.url "${String(input.url)}" is unsafe or invalid`);
  }
  if (!isOneOf(input.iconKey, ICON_KEYS)) {
    issues.push(`${p}.iconKey "${String(input.iconKey)}" is not allowlisted`);
  }
  validateNonNegativeInt(input.sortOrder, `${p}.sortOrder`, issues);
  if (typeof input.enabled !== 'boolean') issues.push(`${p}.enabled must be boolean`);

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as unknown as ProfessionalLinkItem;
}

/**
 * Validates a contact_link revision payload combined with item-level id and sortOrder.
 * Permits mailto: and tel: in addition to safe HTTPS destinations.
 */
export function validateContactLink(input: unknown): ProfessionalLinkItem {
  const issues: string[] = [];
  const p = 'contact_link';

  if (!isRecord(input)) {
    throw new PortfolioValidationError([`${p} must be an object`]);
  }

  assertAllowedKeys(input, PROFESSIONAL_LINK_ALLOWED_KEYS, p, issues);

  if (!isNonEmptyString(input.id)) issues.push(`${p}.id is required`);
  if (!isNonEmptyString(input.label)) issues.push(`${p}.label is required`);
  if (!isNonEmptyString(input.platform)) issues.push(`${p}.platform is required`);
  if (!isSafeUrl(input.url, { allowMailto: true, allowTel: true })) {
    issues.push(`${p}.url "${String(input.url)}" is unsafe or invalid`);
  }
  if (!isOneOf(input.iconKey, ICON_KEYS)) {
    issues.push(`${p}.iconKey "${String(input.iconKey)}" is not allowlisted`);
  }
  validateNonNegativeInt(input.sortOrder, `${p}.sortOrder`, issues);
  if (typeof input.enabled !== 'boolean') issues.push(`${p}.enabled must be boolean`);

  if (issues.length > 0) {
    throw new PortfolioValidationError(issues);
  }

  return input as unknown as ProfessionalLinkItem;
}
