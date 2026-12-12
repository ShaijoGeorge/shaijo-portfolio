import type { CmsContentType } from './statusSummary';

export type CmsModuleKey =
  | 'dashboard'
  | 'projects'
  | 'experience'
  | 'skills'
  | 'education'
  | 'certifications'
  | 'media'
  | 'appearance'
  | 'navigation'
  | 'settings';

export type CmsModuleGroup = 'overview' | 'content' | 'studio';

export interface CmsModuleDefinition {
  readonly key: CmsModuleKey;
  readonly label: string;
  readonly path: string;
  readonly group: CmsModuleGroup;
  readonly shortDescription: string;
  readonly plannedMilestone: 'M6.4' | 'M7' | 'M8' | 'M9';
  readonly plannedSummary: string;
  readonly relatedContentTypes: readonly CmsContentType[];
}

export const CMS_MODULES: readonly CmsModuleDefinition[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    path: '/',
    group: 'overview',
    shortDescription: 'Read-only owner overview of content statuses, media totals, and recent activity.',
    plannedMilestone: 'M6.4',
    plannedSummary: 'Active in M6.4 as the owner-only read overview.',
    relatedContentTypes: [],
  },
  {
    key: 'projects',
    label: 'Projects',
    path: '/projects',
    group: 'content',
    shortDescription: 'Case studies, featured engineering plates, slugs, and draft/published revisions.',
    plannedMilestone: 'M7',
    plannedSummary: 'Active in M7.3–M7.5 (listing, revision history, draft creation/editing, relationships, private draft preview, and trusted snapshot publishing).',
    relatedContentTypes: ['project'],
  },
  {
    key: 'experience',
    label: 'Experience',
    path: '/experience',
    group: 'content',
    shortDescription: 'Timeline roles, employment periods, highlights, and stack metadata.',
    plannedMilestone: 'M8',
    plannedSummary: 'Active in M8.1 (listing, draft editing, revision history, private preview, ordering, and trusted snapshot publishing).',
    relatedContentTypes: ['experience'],
  },
  {
    key: 'skills',
    label: 'Skills',
    path: '/skills',
    group: 'content',
    shortDescription: 'Skill categories, individual skills, ordering, and category memberships.',
    plannedMilestone: 'M8',
    plannedSummary:
      'Active in M8.2 (Skill Categories, individual Skills, versioned draft/published category memberships, revision history, private preview, and trusted publishing).',
    relatedContentTypes: ['skill_category', 'skill'],
  },
  {
    key: 'education',
    label: 'Education',
    path: '/education',
    group: 'content',
    shortDescription: 'Academic qualifications, institutions, periods, and ordering.',
    plannedMilestone: 'M8',
    plannedSummary:
      'Active in M8.3 (listing, draft editing, revision history, private preview, ordering, and trusted snapshot publishing).',
    relatedContentTypes: ['education'],
  },
  {
    key: 'certifications',
    label: 'Certifications',
    path: '/certifications',
    group: 'content',
    shortDescription: 'Verified credentials, issuers, dates, and optional certificate media.',
    plannedMilestone: 'M8',
    plannedSummary:
      'Active in M8.3 (listing, draft editing, revision history, read-only media metadata preservation, private preview, and trusted publishing).',
    relatedContentTypes: ['certification'],
  },
  {
    key: 'media',
    label: 'Media',
    path: '/media',
    group: 'studio',
    shortDescription: 'Private staging library, metadata curation, and controlled public promotion.',
    plannedMilestone: 'M9',
    plannedSummary: 'Active in M9.1 for owner-only private staging uploads, media listing, and staged metadata curation. Promotion and deletion remain deferred.',
    relatedContentTypes: [],
  },
  {
    key: 'appearance',
    label: 'Appearance',
    path: '/appearance',
    group: 'studio',
    shortDescription: 'Homepage section ordering, layout variants, and validated theme presets.',
    plannedMilestone: 'M9',
    plannedSummary: 'Active in M9.4.2: section visibility, ordering, and layout-variant configuration; contrast-validated theme token editing; project presentation variants; draft saving with optimistic concurrency; publish workflow integration; and revision history.',
    relatedContentTypes: ['section_configuration'],
  },
  {
    key: 'navigation',
    label: 'Navigation',
    path: '/navigation',
    group: 'studio',
    shortDescription: 'Header navigation items, social links, and owner-approved contact channels.',
    plannedMilestone: 'M8',
    plannedSummary: 'Active in M8.4 (draft revisions for navigation destinations, social profiles, and contact links).',
    relatedContentTypes: ['navigation_item', 'social_link', 'contact_link'],
  },
  {
    key: 'settings',
    label: 'Settings',
    path: '/settings',
    group: 'studio',
    shortDescription: 'Profile identity, SEO defaults, CV asset configuration, and site metadata.',
    plannedMilestone: 'M8',
    plannedSummary: 'Active in M8.4 (profile identity, site settings, SEO metadata, and CV configuration).',
    relatedContentTypes: ['profile', 'site_settings'],
  },
] as const;

export const CMS_MODULE_BY_KEY: Readonly<Record<CmsModuleKey, CmsModuleDefinition>> =
  Object.fromEntries(CMS_MODULES.map((mod) => [mod.key, mod])) as Readonly<
    Record<CmsModuleKey, CmsModuleDefinition>
  >;

export const CMS_PLACEHOLDER_MODULES: readonly CmsModuleDefinition[] = CMS_MODULES.filter(
  (mod) =>
    mod.key !== 'dashboard' &&
    mod.key !== 'projects' &&
    mod.key !== 'experience' &&
    mod.key !== 'skills' &&
    mod.key !== 'education' &&
    mod.key !== 'certifications' &&
    mod.key !== 'media' &&
    mod.key !== 'appearance' &&
    mod.key !== 'navigation' &&
    mod.key !== 'settings',
);

export function getCmsModuleByPath(pathname: string): CmsModuleDefinition | null {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  return CMS_MODULES.find((mod) => mod.path === normalized) ?? null;
}
