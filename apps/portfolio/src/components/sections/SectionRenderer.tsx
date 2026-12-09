import type { ComponentType } from 'react';
import { getOrderedEnabledSections } from '../../lib/validatePortfolio';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
  SectionKey,
} from '../../types/portfolio';
import { AboutSection } from './AboutSection';
import { CertificationsSection } from './CertificationsSection';
import { ContactSection } from './ContactSection';
import { EducationSection } from './EducationSection';
import { ExperienceSection } from './ExperienceSection';
import { HeroSection } from './HeroSection';
import { ProjectsSection } from './ProjectsSection';
import { SkillsSection } from './SkillsSection';

export interface SectionRenderProps<K extends SectionKey = SectionKey> {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<K>;
  registeredSections: ReadonlySet<SectionKey>;
  onOpenGeneratedCv?: () => void;
}

export type SectionRegistry = Partial<{
  [K in SectionKey]: ComponentType<SectionRenderProps<K>>;
}>;

export const DEFAULT_SECTION_REGISTRY: SectionRegistry = {
  hero: HeroSection,
  projects: ProjectsSection,
  experience: ExperienceSection,
  about: AboutSection,
  skills: SkillsSection,
  education: EducationSection,
  certifications: CertificationsSection,
  contact: ContactSection,
};

export function getRegisteredSectionKeys(
  registry: SectionRegistry = DEFAULT_SECTION_REGISTRY,
): ReadonlySet<SectionKey> {
  const keys = Object.entries(registry)
    .filter(([, component]) => Boolean(component))
    .map(([key]) => key as SectionKey);

  return new Set(keys);
}

export const DEFAULT_REGISTERED_SECTIONS: ReadonlySet<SectionKey> =
  getRegisteredSectionKeys(DEFAULT_SECTION_REGISTRY);

export interface SectionRendererProps {
  data: PublishedPortfolioData;
  registry?: SectionRegistry;
  onOpenGeneratedCv?: () => void;
}

export function SectionRenderer({
  data,
  registry = DEFAULT_SECTION_REGISTRY,
  onOpenGeneratedCv,
}: SectionRendererProps) {
  const orderedSections = getOrderedEnabledSections(data.sectionConfiguration);
  const registeredSections = getRegisteredSectionKeys(registry);

  return (
    <>
      {orderedSections.map((entry) => {
        const SectionComponent = registry[entry.key] as
          | ComponentType<SectionRenderProps>
          | undefined;

        if (!SectionComponent) {
          return null;
        }

        return (
          <SectionComponent
            key={entry.key}
            data={data}
            config={entry}
            registeredSections={registeredSections}
            onOpenGeneratedCv={onOpenGeneratedCv}
          />
        );
      })}
    </>
  );
}
