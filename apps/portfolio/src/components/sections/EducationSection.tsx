import { EducationSection as SharedEducationSection } from '@shaijo-portfolio/portfolio-ui';
import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '../../types/portfolio';

export interface EducationSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'education'>;
}

export function EducationSection({ data, config }: EducationSectionProps) {
  return (
    <SharedEducationSection
      data={data}
      config={config}
      sectionId={SECTION_DOM_IDS[config.key]}
    />
  );
}
