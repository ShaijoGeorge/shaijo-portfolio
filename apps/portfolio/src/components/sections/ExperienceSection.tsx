import { ExperienceSection as SharedExperienceSection } from '@shaijo-portfolio/portfolio-ui';
import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '../../types/portfolio';

export interface ExperienceSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'experience'>;
}

export function ExperienceSection({ data, config }: ExperienceSectionProps) {
  return (
    <SharedExperienceSection
      data={data}
      config={config}
      sectionId={SECTION_DOM_IDS[config.key]}
    />
  );
}
