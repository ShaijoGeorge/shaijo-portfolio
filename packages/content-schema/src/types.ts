export const PORTFOLIO_SCHEMA_VERSION = 1 as const;

export const SECTION_KEYS = [
  'hero',
  'projects',
  'experience',
  'about',
  'skills',
  'education',
  'certifications',
  'writing',
  'contact',
] as const;

export type SectionKey = (typeof SECTION_KEYS)[number];

export const SECTION_LAYOUT_VARIANTS = {
  hero: ['split', 'centered'],
  projects: ['featured-plates-and-ledger', 'grid'],
  experience: ['timeline', 'compact'],
  about: ['split-focus', 'editorial'],
  skills: ['three-column', 'compact'],
  education: ['split-card', 'stacked'],
  certifications: ['two-column', 'list'],
  writing: ['expandable-list'],
  contact: ['direct-links'],
} as const;

export type SectionLayoutVariant<K extends SectionKey = SectionKey> =
  (typeof SECTION_LAYOUT_VARIANTS)[K][number];

export const PROJECT_CATEGORIES = ['Backend & ERP', 'Mobile', 'AI & Web'] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export const PROJECT_TYPES = ['professional', 'personal', 'academic', 'open-source'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const DIAGRAM_KEYS = ['ezquela', 'parampara'] as const;
export type DiagramKey = (typeof DIAGRAM_KEYS)[number];

export const ICON_KEYS = [
  'github',
  'linkedin',
  'medium',
  'globe',
  'file-text',
  'mail',
] as const;
export type IconKey = (typeof ICON_KEYS)[number];

export const THEME_PRESETS = ['daylight-dossier'] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];

export const TYPOGRAPHY_PRESETS = ['dossier-sans'] as const;
export type TypographyPreset = (typeof TYPOGRAPHY_PRESETS)[number];

export const PROJECT_CARD_VARIANTS = ['alternating-plate', 'compact-card'] as const;
export type ProjectCardVariant = (typeof PROJECT_CARD_VARIANTS)[number];

export const CASE_STUDY_VARIANTS = ['full-page', 'drawer'] as const;
export type CaseStudyVariant = (typeof CASE_STUDY_VARIANTS)[number];

export const NAVIGATION_DESTINATION_TYPES = ['anchor', 'internal', 'external'] as const;
export type NavigationDestinationType = (typeof NAVIGATION_DESTINATION_TYPES)[number];

export interface PublicMediaRef {
  id: string;
  url: string;
  altText: string;
  width?: number;
  height?: number;
  caption?: string;
}

export interface PublicDocumentRef {
  id: string;
  label: string;
  url?: string;
  mimeType?: 'application/pdf';
  generatedFallback: boolean;
}

export interface ActionLink {
  id: string;
  label: string;
  destinationType: NavigationDestinationType;
  destination: string;
  variant: 'primary' | 'secondary';
  openInNewTab?: boolean;
  enabled: boolean;
}

export interface NavigationItem {
  id: string;
  label: string;
  destinationType: NavigationDestinationType;
  destination: string;
  openInNewTab: boolean;
  sortOrder: number;
  enabled: boolean;
}

export interface FocusAreaItem {
  id: string;
  area: string;
  detail: string;
}

export interface ProfileContent {
  displayName: string;
  professionalTitle: string;
  headline: string;
  subheadline: string;
  resumeSummary: string;
  aboutHeading: string;
  aboutParagraphs: string[];
  focusAreas: FocusAreaItem[];
  locationLabel: string;
  availabilityLabel?: string;
  portrait?: PublicMediaRef;
  cvAsset: PublicDocumentRef;
  heroCtas: ActionLink[];
}

export interface CaseStudyMechanism {
  label: string;
  detail: string;
}

export interface ProjectCaseStudy {
  problem: string;
  solution: string;
  keyMechanisms: CaseStudyMechanism[];
}

export interface ProjectSeoMetadata {
  title?: string;
  description?: string;
  socialImage?: PublicMediaRef;
}

export interface ProjectItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: ProjectCategory;
  projectType?: ProjectType;
  role?: string;
  periodLabel?: string;
  startDate?: string;
  endDate?: string;
  featured: boolean;
  sortOrder: number;
  summary: string;
  architectureHighlights: string[];
  stack: string[];
  coverMedia?: PublicMediaRef;
  diagramKey?: DiagramKey;
  repositoryUrl?: string;
  liveUrl?: string;
  caseStudy: ProjectCaseStudy;
  seo?: ProjectSeoMetadata;
}

export interface ExperienceItem {
  id: string;
  roleTitle: string;
  company: string;
  employmentType?: string;
  location: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
  periodLabel: string;
  summary: string;
  highlights: string[];
  stack: string[];
  sortOrder: number;
}

export interface SkillItem {
  id: string;
  name: string;
  proficiencyLabel?: string;
  sortOrder: number;
}

export interface SkillCategoryItem {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  skills: SkillItem[];
}

export interface EducationItem {
  id: string;
  degree: string;
  institution: string;
  fieldOfStudy?: string;
  location: string;
  startDate?: string;
  endDate?: string;
  periodLabel: string;
  details?: string;
  sortOrder: number;
}

export interface CertificationItem {
  id: string;
  title: string;
  issuer: string;
  issueDate?: string;
  displayDate: string;
  focus: string;
  credentialUrl?: string;
  media?: PublicMediaRef;
  sortOrder: number;
}

export interface ArticleCodeSnippet {
  filename: string;
  code: string;
}

export interface ArticleItem {
  id: string;
  slug: string;
  kind: 'Medium Essay' | 'Technical Note';
  title: string;
  publishedDisplayDate: string;
  readTime: string;
  summary: string;
  body?: string[];
  codeSnippet?: ArticleCodeSnippet;
  externalUrl?: string;
  sortOrder: number;
}

export interface ProfessionalLinkItem {
  id: string;
  label: string;
  platform: string;
  url: string;
  iconKey: IconKey;
  sortOrder: number;
  enabled: boolean;
}

export interface SiteSettings {
  siteName: string;
  defaultSeoTitle: string;
  defaultSeoDescription: string;
  canonicalBaseUrl?: string;
  defaultSocialImage?: PublicMediaRef;
  footerTagline: string;
  copyrightOwner: string;
}

export interface SectionConfigEntry<K extends SectionKey = SectionKey> {
  key: K;
  enabled: boolean;
  order: number;
  layoutVariant: SectionLayoutVariant<K>;
}

export interface ThemeTokens {
  accent: string;
  accentHover: string;
  paper: string;
  stone: string;
  surface: string;
  prussian: string;
  textPrimary: string;
  textInverse?: string;
}

export interface ThemeConfiguration {
  preset: ThemePreset;
  typography: TypographyPreset;
  tokens: ThemeTokens;
}

export interface ProjectPresentationConfig {
  cardVariant: ProjectCardVariant;
  caseStudyVariant: CaseStudyVariant;
}

export interface SectionConfiguration {
  sections: SectionConfigEntry[];
  theme: ThemeConfiguration;
  projectPresentation: ProjectPresentationConfig;
}

export interface SlugRedirectItem {
  oldSlug: string;
  newSlug: string;
}

export interface PublishedPortfolioData {
  schemaVersion: typeof PORTFOLIO_SCHEMA_VERSION;
  siteSettings: SiteSettings;
  navigation: NavigationItem[];
  profile: ProfileContent;
  projects: ProjectItem[];
  experience: ExperienceItem[];
  skillCategories: SkillCategoryItem[];
  education: EducationItem[];
  certifications: CertificationItem[];
  articles: ArticleItem[];
  socialLinks: ProfessionalLinkItem[];
  contactLinks: ProfessionalLinkItem[];
  sectionConfiguration: SectionConfiguration;
  slugRedirects?: SlugRedirectItem[];
}

export const DEFAULT_THEME_CONFIGURATION: ThemeConfiguration = {
  preset: 'daylight-dossier',
  typography: 'dossier-sans',
  tokens: {
    accent: '#1a4bff',
    accentHover: '#1138cc',
    paper: '#f4f6f9',
    stone: '#eaecef',
    surface: '#ffffff',
    prussian: '#0b1f4d',
    textPrimary: '#0d1321',
    textInverse: '#f4f6f9',
  },
};

export const DEFAULT_SECTION_CONFIGURATION: SectionConfiguration = {
  sections: [
    { key: 'hero', enabled: true, order: 0, layoutVariant: 'split' },
    { key: 'projects', enabled: true, order: 1, layoutVariant: 'featured-plates-and-ledger' },
    { key: 'experience', enabled: true, order: 2, layoutVariant: 'timeline' },
    { key: 'about', enabled: true, order: 3, layoutVariant: 'editorial' },
    { key: 'skills', enabled: true, order: 4, layoutVariant: 'three-column' },
    { key: 'education', enabled: true, order: 5, layoutVariant: 'split-card' },
    { key: 'certifications', enabled: true, order: 6, layoutVariant: 'two-column' },
    { key: 'writing', enabled: false, order: 7, layoutVariant: 'expandable-list' },
    { key: 'contact', enabled: true, order: 8, layoutVariant: 'direct-links' },
  ],
  theme: DEFAULT_THEME_CONFIGURATION,
  projectPresentation: {
    cardVariant: 'alternating-plate',
    caseStudyVariant: 'full-page',
  },
};
