import type {
  NavigationDestinationType,
  SectionConfiguration,
  SectionKey,
} from '../types/portfolio';
import { isSafeUrl } from './validatePortfolio';

export const SECTION_DOM_IDS: Record<SectionKey, string> = {
  hero: 'top',
  projects: 'work',
  experience: 'experience',
  about: 'about',
  skills: 'skills',
  education: 'education',
  certifications: 'certifications',
  writing: 'writing',
  contact: 'contact',
};

const SECTION_ANCHOR_TO_KEY: Readonly<Record<string, SectionKey>> = {
  '#top': 'hero',
  '#hero': 'hero',
  '#work': 'projects',
  '#projects': 'projects',
  '#experience': 'experience',
  '#about': 'about',
  '#skills': 'skills',
  '#education': 'education',
  '#certifications': 'certifications',
  '#writing': 'writing',
  '#contact': 'contact',
};

export function resolveAnchorSectionKey(anchor: string): SectionKey | null {
  const normalized = anchor.trim().toLowerCase();
  return SECTION_ANCHOR_TO_KEY[normalized] ?? null;
}

export function isSectionAvailable(
  sectionKey: SectionKey,
  sectionConfiguration: SectionConfiguration,
  registeredSections: ReadonlySet<SectionKey>,
): boolean {
  if (!registeredSections.has(sectionKey)) {
    return false;
  }

  return sectionConfiguration.sections.some(
    (entry) => entry.key === sectionKey && entry.enabled,
  );
}

export function isDestinationAvailable(
  destinationType: NavigationDestinationType,
  destination: string,
  sectionConfiguration: SectionConfiguration,
  registeredSections: ReadonlySet<SectionKey>,
): boolean {
  if (destinationType === 'anchor') {
    if (!isSafeUrl(destination, { allowAnchor: true })) {
      return false;
    }
    const targetKey = resolveAnchorSectionKey(destination);
    if (!targetKey) {
      return false;
    }
    return isSectionAvailable(targetKey, sectionConfiguration, registeredSections);
  }

  if (destinationType === 'internal') {
    return isSafeUrl(destination, { allowRelative: true });
  }

  return isSafeUrl(destination);
}
