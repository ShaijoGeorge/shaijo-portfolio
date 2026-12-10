import {
  PORTFOLIO_SCHEMA_VERSION,
  type ArticleItem,
  type CertificationItem,
  type EducationItem,
  type ExperienceItem,
  type NavigationItem,
  type ProfessionalLinkItem,
  type ProfileContent,
  type ProjectItem,
  type PublicDocumentRef,
  type PublicMediaRef,
  type PublishedPortfolioData,
  type SectionConfiguration,
  type SiteSettings,
  type SkillCategoryItem,
  type SkillItem,
  type SlugRedirectItem,
} from './types.ts';
import {
  isSafeUrl,
  PortfolioValidationError,
  validatePortfolioData,
} from './validate.ts';

export interface PublishedContentRpcRow {
  readonly id: string;
  readonly content_type: string;
  readonly slug: string | null;
  readonly sort_order: number;
  readonly schema_version: number;
  readonly payload: Record<string, unknown>;
  readonly published_at: string | null;
  // Optional defensive fields supported when raw DB rows or test fixtures provide them:
  readonly published_revision_id?: string | null;
  readonly published_is_enabled?: boolean;
  readonly archived_at?: string | null;
  readonly status?: string;
}

export interface PublishedProjectSkillRpcRow {
  readonly project_item_id: string;
  readonly project_slug: string | null;
  readonly skill_item_id: string;
  readonly sort_order: number;
  readonly skill_schema_version?: number;
  readonly skill_payload: Record<string, unknown>;
  readonly published_revision_id?: string | null;
  readonly published_is_enabled?: boolean;
  readonly archived_at?: string | null;
  readonly status?: string;
}

export interface PublishedSkillCategoryMembershipRpcRow {
  readonly skill_item_id: string;
  readonly category_item_id: string;
  readonly sort_order: number;
}

export interface PublishedContentMediaRpcRow {
  readonly content_item_id: string;
  readonly content_type: string;
  readonly slug: string | null;
  readonly media_asset_id: string;
  readonly usage_role: string;
  readonly sort_order: number;
  readonly public_object_path: string;
  readonly mime_type: string;
  readonly byte_size?: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly alt_text: string | null;
  readonly caption: string | null;
  readonly media_status?: string;
  readonly published_is_enabled?: boolean;
  readonly archived_at?: string | null;
  readonly status?: string;
}

export interface PublishedSlugRedirectRpcRow {
  readonly content_item_id: string;
  readonly content_type: string;
  readonly old_slug: string;
  readonly new_slug: string;
}

export interface AssemblePublishedPortfolioInput {
  readonly contentRows: readonly PublishedContentRpcRow[];
  readonly projectSkills?: readonly PublishedProjectSkillRpcRow[];
  readonly skillCategoryMemberships?: readonly PublishedSkillCategoryMembershipRpcRow[];
  readonly contentMedia?: readonly PublishedContentMediaRpcRow[];
  readonly slugRedirects?: readonly PublishedSlugRedirectRpcRow[];
  readonly publicMediaBaseUrl?: string;
}

const DEFAULT_PUBLIC_MEDIA_BASE_URL = '/storage/v1/object/public/portfolio-public';
const SAFE_STORAGE_OBJECT_PATH_PATTERN = /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/;
const TRAVERSAL_SEGMENT_PATTERN = /(?:^|\/)\.\.?(?:\/|$)/;
const ENCODED_TRAVERSAL_PATTERN = /%(?:2e|2f|5c)/i;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeJsonValue(entry));
  }

  if (isPlainRecord(value)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined || entry === null) {
        continue;
      }
      cleaned[key] = sanitizeJsonValue(entry);
    }
    return cleaned;
  }

  return value;
}

function sanitizePayload(
  payload: unknown,
  context: string,
  issues: string[],
): Record<string, unknown> {
  if (!isPlainRecord(payload)) {
    issues.push(`${context}.payload must be a plain JSON object`);
    return {};
  }
  return sanitizeJsonValue(payload) as Record<string, unknown>;
}

function isRowEligiblePublic(row: PublishedContentRpcRow): boolean {
  if (row.status !== undefined && row.status !== 'public') {
    return false;
  }
  if (row.archived_at !== undefined && row.archived_at !== null) {
    return false;
  }
  if (row.published_is_enabled === false) {
    return false;
  }
  if ('published_revision_id' in row && !row.published_revision_id) {
    return false;
  }
  if (row.published_at === null) {
    return false;
  }
  return true;
}

function isLinkRowEligiblePublic(row: PublishedContentRpcRow): boolean {
  if (!isRowEligiblePublic(row)) {
    return false;
  }
  if (isPlainRecord(row.payload) && row.payload.enabled === false) {
    return false;
  }
  return true;
}

function comparePublishedRows(a: PublishedContentRpcRow, b: PublishedContentRpcRow): number {
  return (
    a.sort_order - b.sort_order ||
    (a.slug ?? '').localeCompare(b.slug ?? '') ||
    a.id.localeCompare(b.id)
  );
}

function normalizePublicMediaBaseUrl(
  baseUrl: string | undefined,
  issues: string[],
): string {
  if (baseUrl === undefined) {
    return DEFAULT_PUBLIC_MEDIA_BASE_URL;
  }
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed || !isSafeUrl(trimmed, { allowRelative: true })) {
    issues.push('publicMediaBaseUrl must be a safe https: URL or relative / path');
    return DEFAULT_PUBLIC_MEDIA_BASE_URL;
  }
  return trimmed;
}

function resolvePublicStorageUrl(
  objectPath: unknown,
  baseUrl: string,
  context: string,
  issues: string[],
): string | null {
  if (typeof objectPath !== 'string') {
    issues.push(`${context}.public_object_path must be a string`);
    return null;
  }

  const normalized = objectPath.trim();
  if (
    !normalized ||
    normalized.startsWith('/') ||
    normalized.includes('\\') ||
    normalized.includes(':') ||
    TRAVERSAL_SEGMENT_PATTERN.test(normalized) ||
    ENCODED_TRAVERSAL_PATTERN.test(normalized) ||
    !SAFE_STORAGE_OBJECT_PATH_PATTERN.test(normalized)
  ) {
    issues.push(`${context}.public_object_path "${objectPath}" is invalid or unsafe`);
    return null;
  }

  return `${baseUrl}/${normalized}`;
}

function isMediaRowEligible(
  media: PublishedContentMediaRpcRow,
  eligibleItemIds: Set<string>,
): boolean {
  if (!eligibleItemIds.has(media.content_item_id)) {
    return false;
  }
  if (media.status !== undefined && media.status !== 'public') {
    return false;
  }
  if (media.media_status !== undefined && media.media_status !== 'public') {
    return false;
  }
  if (media.published_is_enabled === false) {
    return false;
  }
  if (media.archived_at !== undefined && media.archived_at !== null) {
    return false;
  }
  return true;
}

function buildPublicMediaRef(
  row: PublishedContentMediaRpcRow,
  baseUrl: string,
  existingMedia: unknown,
  issues: string[],
): PublicMediaRef | null {
  const context = `contentMedia(${row.media_asset_id})`;
  const url = resolvePublicStorageUrl(row.public_object_path, baseUrl, context, issues);
  if (!url) {
    return null;
  }

  const existingAlt =
    isPlainRecord(existingMedia) && typeof existingMedia.altText === 'string'
      ? existingMedia.altText
      : '';
  const altText =
    typeof row.alt_text === 'string' && row.alt_text.trim().length > 0
      ? row.alt_text.trim()
      : existingAlt;

  const mediaRef: PublicMediaRef = {
    id: row.media_asset_id,
    url,
    altText,
  };

  if (typeof row.width === 'number' && Number.isFinite(row.width) && row.width > 0) {
    mediaRef.width = row.width;
  }
  if (typeof row.height === 'number' && Number.isFinite(row.height) && row.height > 0) {
    mediaRef.height = row.height;
  }
  if (typeof row.caption === 'string' && row.caption.trim().length > 0) {
    mediaRef.caption = row.caption.trim();
  }

  return mediaRef;
}

export function assemblePublishedPortfolio(
  input: AssemblePublishedPortfolioInput,
): PublishedPortfolioData {
  const issues: string[] = [];

  if (!isPlainRecord(input) || !Array.isArray(input.contentRows)) {
    throw new PortfolioValidationError(['assemblePublishedPortfolio input.contentRows must be an array']);
  }

  const publicMediaBaseUrl = normalizePublicMediaBaseUrl(input.publicMediaBaseUrl, issues);

  // Filter strictly to eligible published, enabled, non-archived rows.
  const eligibleRows = input.contentRows.filter((row) => {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) {
      issues.push('contentRows entries must be objects');
      return false;
    }
    const typedRow = row as PublishedContentRpcRow;
    if (
      typedRow.content_type === 'navigation_item' ||
      typedRow.content_type === 'social_link' ||
      typedRow.content_type === 'contact_link'
    ) {
      return isLinkRowEligiblePublic(typedRow);
    }
    return isRowEligiblePublic(typedRow);
  });

  // Verify schema compatibility for every eligible row.
  for (const row of eligibleRows) {
    if (row.schema_version !== PORTFOLIO_SCHEMA_VERSION) {
      issues.push(
        `Content item "${row.id}" (${row.content_type}) has unsupported schema_version ${String(row.schema_version)}`,
      );
    }
  }

  // Group eligible rows by content_type in deterministic order.
  const rowsByType = new Map<string, PublishedContentRpcRow[]>();
  const eligibleItemById = new Map<string, PublishedContentRpcRow>();

  for (const row of eligibleRows) {
    eligibleItemById.set(row.id, row);
    const list = rowsByType.get(row.content_type);
    if (list) {
      list.push(row);
    } else {
      rowsByType.set(row.content_type, [row]);
    }
  }

  for (const list of rowsByType.values()) {
    list.sort(comparePublishedRows);
  }

  const eligibleItemIds = new Set(eligibleItemById.keys());

  // Index promoted public media assets per (content_item_id, usage_role).
  const mediaByItemAndRole = new Map<string, PublishedContentMediaRpcRow[]>();
  if (input.contentMedia) {
    const eligibleMedia = input.contentMedia
      .filter((media) => isMediaRowEligible(media, eligibleItemIds))
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order ||
          a.media_asset_id.localeCompare(b.media_asset_id),
      );

    for (const media of eligibleMedia) {
      const key = `${media.content_item_id}:${media.usage_role}`;
      const list = mediaByItemAndRole.get(key);
      if (list) {
        list.push(media);
      } else {
        mediaByItemAndRole.set(key, [media]);
      }
    }
  }

  const getPrimaryMedia = (
    itemId: string,
    usageRole: string,
  ): PublishedContentMediaRpcRow | undefined =>
    mediaByItemAndRole.get(`${itemId}:${usageRole}`)?.[0];

  // 1. Singletons: site_settings, profile, section_configuration
  const siteSettingsRows = rowsByType.get('site_settings') ?? [];
  let siteSettingsPayload: Record<string, unknown> = {};
  if (siteSettingsRows.length === 0) {
    issues.push('Required published site_settings item is missing');
  } else if (siteSettingsRows.length > 1) {
    issues.push('Multiple published site_settings items found');
  } else {
    const row = siteSettingsRows[0];
    siteSettingsPayload = sanitizePayload(row.payload, `site_settings(${row.id})`, issues);
    const socialMediaRow = getPrimaryMedia(row.id, 'site_social');
    if (socialMediaRow) {
      const resolved = buildPublicMediaRef(
        socialMediaRow,
        publicMediaBaseUrl,
        siteSettingsPayload.defaultSocialImage,
        issues,
      );
      if (resolved) {
        siteSettingsPayload.defaultSocialImage = resolved;
      }
    }
  }

  const profileRows = rowsByType.get('profile') ?? [];
  let profilePayload: Record<string, unknown> = {};
  if (profileRows.length === 0) {
    issues.push('Required published profile item is missing');
  } else if (profileRows.length > 1) {
    issues.push('Multiple published profile items found');
  } else {
    const row = profileRows[0];
    profilePayload = sanitizePayload(row.payload, `profile(${row.id})`, issues);

    const portraitRow = getPrimaryMedia(row.id, 'portrait');
    if (portraitRow) {
      const resolved = buildPublicMediaRef(
        portraitRow,
        publicMediaBaseUrl,
        profilePayload.portrait,
        issues,
      );
      if (resolved) {
        profilePayload.portrait = resolved;
      }
    }

    const cvRow = getPrimaryMedia(row.id, 'cv_document');
    if (cvRow) {
      const cvUrl = resolvePublicStorageUrl(
        cvRow.public_object_path,
        publicMediaBaseUrl,
        `contentMedia(${cvRow.media_asset_id})`,
        issues,
      );
      if (cvUrl) {
        if (cvRow.mime_type !== 'application/pdf') {
          issues.push(
            `contentMedia(${cvRow.media_asset_id}) cv_document must have mime_type "application/pdf"`,
          );
        } else {
          const existingCv = isPlainRecord(profilePayload.cvAsset)
            ? profilePayload.cvAsset
            : {};
          profilePayload.cvAsset = {
            ...existingCv,
            url: cvUrl,
            mimeType: 'application/pdf' as const,
          } satisfies Partial<PublicDocumentRef> & Record<string, unknown>;
        }
      }
    }
  }

  const sectionConfigRows = rowsByType.get('section_configuration') ?? [];
  let sectionConfigPayload: Record<string, unknown> = {};
  if (sectionConfigRows.length === 0) {
    issues.push('Required published section_configuration item is missing');
  } else if (sectionConfigRows.length > 1) {
    issues.push('Multiple published section_configuration items found');
  } else {
    const row = sectionConfigRows[0];
    sectionConfigPayload = sanitizePayload(
      row.payload,
      `section_configuration(${row.id})`,
      issues,
    );
  }

  // 2. Navigation, Social Links, Contact Links
  const mapNavItems = (rows: readonly PublishedContentRpcRow[]): NavigationItem[] =>
    rows.map((row) => {
      const payload = sanitizePayload(row.payload, `navigation_item(${row.id})`, issues);
      return {
        ...payload,
        id: row.id,
        openInNewTab: payload.openInNewTab === true,
        sortOrder: row.sort_order,
        enabled: payload.enabled !== false,
      } as unknown as NavigationItem;
    });

  const mapProfessionalLinks = (
    rows: readonly PublishedContentRpcRow[],
    kind: string,
  ): ProfessionalLinkItem[] =>
    rows.map((row) => {
      const payload = sanitizePayload(row.payload, `${kind}(${row.id})`, issues);
      return {
        ...payload,
        id: row.id,
        sortOrder: row.sort_order,
        enabled: payload.enabled !== false,
      } as unknown as ProfessionalLinkItem;
    });

  const navigation = mapNavItems(rowsByType.get('navigation_item') ?? []);
  const socialLinks = mapProfessionalLinks(rowsByType.get('social_link') ?? [], 'social_link');
  const contactLinks = mapProfessionalLinks(
    rowsByType.get('contact_link') ?? [],
    'contact_link',
  );

  // 3. Skills & Skill Categories (via published skill_category_memberships)
  const skillCategoryRows = rowsByType.get('skill_category') ?? [];
  const skillRows = rowsByType.get('skill') ?? [];
  const skillRowById = new Map(skillRows.map((row) => [row.id, row]));
  const categoryIds = new Set(skillCategoryRows.map((row) => row.id));

  const membershipsByCategory = new Map<
    string,
    { skillRow: PublishedContentRpcRow; sortOrder: number }[]
  >();

  if (input.skillCategoryMemberships) {
    for (const membership of input.skillCategoryMemberships) {
      if (
        !categoryIds.has(membership.category_item_id) ||
        !skillRowById.has(membership.skill_item_id)
      ) {
        continue;
      }
      const skillRow = skillRowById.get(membership.skill_item_id)!;
      const list = membershipsByCategory.get(membership.category_item_id) ?? [];
      list.push({ skillRow, sortOrder: membership.sort_order });
      membershipsByCategory.set(membership.category_item_id, list);
    }
  }

  const skillCategories: SkillCategoryItem[] = skillCategoryRows.map((catRow) => {
    const payload = sanitizePayload(catRow.payload, `skill_category(${catRow.id})`, issues);
    const joinedMemberships = membershipsByCategory.get(catRow.id);

    let skills: SkillItem[];
    if (joinedMemberships && joinedMemberships.length > 0) {
      skills = [...joinedMemberships]
        .sort(
          (a, b) =>
            a.sortOrder - b.sortOrder ||
            a.skillRow.sort_order - b.skillRow.sort_order ||
            a.skillRow.id.localeCompare(b.skillRow.id),
        )
        .map(({ skillRow, sortOrder }) => {
          const skillPayload = sanitizePayload(
            skillRow.payload,
            `skill(${skillRow.id})`,
            issues,
          );
          return {
            name: skillPayload.name,
            ...(skillPayload.proficiencyLabel !== undefined
              ? { proficiencyLabel: skillPayload.proficiencyLabel }
              : {}),
            id: skillRow.id,
            sortOrder,
          } as unknown as SkillItem;
        });
    } else if (Array.isArray(payload.skills)) {
      skills = [...payload.skills].sort((a, b) => {
        const orderA = isPlainRecord(a) && typeof a.sortOrder === 'number' ? a.sortOrder : 0;
        const orderB = isPlainRecord(b) && typeof b.sortOrder === 'number' ? b.sortOrder : 0;
        const idA = isPlainRecord(a) && typeof a.id === 'string' ? a.id : '';
        const idB = isPlainRecord(b) && typeof b.id === 'string' ? b.id : '';
        return orderA - orderB || idA.localeCompare(idB);
      }) as SkillItem[];
    } else {
      skills = [];
    }

    return {
      ...payload,
      id: catRow.id,
      sortOrder: catRow.sort_order,
      skills,
    } as unknown as SkillCategoryItem;
  });

  // 4. Projects (preserving authoritative payload.stack; resolving promoted media & optional normalized skills)
  const eligibleProjectSkillsByProjectId = new Map<string, PublishedProjectSkillRpcRow[]>();
  if (input.projectSkills) {
    for (const ps of input.projectSkills) {
      if (!eligibleItemIds.has(ps.project_item_id)) {
        continue;
      }
      if (ps.status !== undefined && ps.status !== 'public') {
        continue;
      }
      if (ps.published_is_enabled === false) {
        continue;
      }
      if (ps.archived_at !== undefined && ps.archived_at !== null) {
        continue;
      }
      if ('published_revision_id' in ps && !ps.published_revision_id) {
        continue;
      }
      if (skillRowById.size > 0 && !skillRowById.has(ps.skill_item_id)) {
        continue;
      }
      const list = eligibleProjectSkillsByProjectId.get(ps.project_item_id) ?? [];
      list.push(ps);
      eligibleProjectSkillsByProjectId.set(ps.project_item_id, list);
    }
  }

  const projects: ProjectItem[] = (rowsByType.get('project') ?? []).map((row) => {
    const payload = sanitizePayload(row.payload, `project(${row.id})`, issues);

    // ProjectItem.stack in revision JSONB is authoritative; only synthesize from normalized skills when omitted.
    if (payload.stack === undefined) {
      const normalized = eligibleProjectSkillsByProjectId.get(row.id);
      if (normalized && normalized.length > 0) {
        const derivedNames = [...normalized]
          .sort(
            (a, b) =>
              a.sort_order - b.sort_order ||
              a.skill_item_id.localeCompare(b.skill_item_id),
          )
          .map((ps) =>
            isPlainRecord(ps.skill_payload) && typeof ps.skill_payload.name === 'string'
              ? ps.skill_payload.name.trim()
              : '',
          )
          .filter((name) => name.length > 0);
        if (derivedNames.length > 0) {
          payload.stack = derivedNames;
        }
      }
    }

    const coverMediaRow = getPrimaryMedia(row.id, 'project_cover');
    if (coverMediaRow) {
      const resolved = buildPublicMediaRef(
        coverMediaRow,
        publicMediaBaseUrl,
        payload.coverMedia,
        issues,
      );
      if (resolved) {
        payload.coverMedia = resolved;
      }
    }

    const socialMediaRow = getPrimaryMedia(row.id, 'project_social');
    if (socialMediaRow) {
      const existingSeo = isPlainRecord(payload.seo) ? payload.seo : {};
      const resolved = buildPublicMediaRef(
        socialMediaRow,
        publicMediaBaseUrl,
        existingSeo.socialImage,
        issues,
      );
      if (resolved) {
        payload.seo = {
          ...existingSeo,
          socialImage: resolved,
        };
      }
    }

    return {
      ...payload,
      id: row.id,
      slug: row.slug ?? '',
      sortOrder: row.sort_order,
    } as unknown as ProjectItem;
  });

  // 5. Experience, Education, Certifications, Articles
  const experience: ExperienceItem[] = (rowsByType.get('experience') ?? []).map((row) => {
    const payload = sanitizePayload(row.payload, `experience(${row.id})`, issues);
    return {
      ...payload,
      id: row.id,
      sortOrder: row.sort_order,
    } as unknown as ExperienceItem;
  });

  const education: EducationItem[] = (rowsByType.get('education') ?? []).map((row) => {
    const payload = sanitizePayload(row.payload, `education(${row.id})`, issues);
    return {
      ...payload,
      id: row.id,
      sortOrder: row.sort_order,
    } as unknown as EducationItem;
  });

  const certifications: CertificationItem[] = (rowsByType.get('certification') ?? []).map(
    (row) => {
      const payload = sanitizePayload(row.payload, `certification(${row.id})`, issues);
      const certMediaRow = getPrimaryMedia(row.id, 'certificate');
      if (certMediaRow) {
        const resolved = buildPublicMediaRef(
          certMediaRow,
          publicMediaBaseUrl,
          payload.media,
          issues,
        );
        if (resolved) {
          payload.media = resolved;
        }
      }
      return {
        ...payload,
        id: row.id,
        sortOrder: row.sort_order,
      } as unknown as CertificationItem;
    },
  );

  const articles: ArticleItem[] = (rowsByType.get('article') ?? []).map((row) => {
    const payload = sanitizePayload(row.payload, `article(${row.id})`, issues);
    return {
      ...payload,
      id: row.id,
      slug: row.slug ?? '',
      sortOrder: row.sort_order,
    } as unknown as ArticleItem;
  });

  // 6. Slug Redirects filtered strictly to eligible published items
  const slugRedirects: SlugRedirectItem[] = (input.slugRedirects ?? [])
    .filter((redirect) => {
      const target = eligibleItemById.get(redirect.content_item_id);
      if (!target) {
        return false;
      }
      return target.content_type === redirect.content_type && target.slug === redirect.new_slug;
    })
    .sort(
      (a, b) =>
        a.old_slug.localeCompare(b.old_slug) || a.new_slug.localeCompare(b.new_slug),
    )
    .map((redirect) => ({
      oldSlug: redirect.old_slug,
      newSlug: redirect.new_slug,
    }));

  const candidate: Record<string, unknown> = {
    schemaVersion: PORTFOLIO_SCHEMA_VERSION,
    siteSettings: siteSettingsPayload as unknown as SiteSettings,
    navigation,
    profile: profilePayload as unknown as ProfileContent,
    projects,
    experience,
    skillCategories,
    education,
    certifications,
    articles,
    socialLinks,
    contactLinks,
    sectionConfiguration: sectionConfigPayload as unknown as SectionConfiguration,
    ...(slugRedirects.length > 0 ? { slugRedirects } : {}),
  };

  if (issues.length > 0) {
    try {
      validatePortfolioData(candidate);
    } catch (error) {
      if (error instanceof PortfolioValidationError) {
        throw new PortfolioValidationError([...issues, ...error.issues]);
      }
      throw error;
    }
    throw new PortfolioValidationError(issues);
  }

  return validatePortfolioData(candidate);
}
