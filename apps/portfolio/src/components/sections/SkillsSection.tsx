import { SkillsSection as SharedSkillsSection } from '@shaijo-portfolio/portfolio-ui';
import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '../../types/portfolio';

export interface SkillsSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'skills'>;
}

export function SkillsSection({ data, config }: SkillsSectionProps) {
  return (
    <SharedSkillsSection
      data={data}
      config={config}
      sectionId={SECTION_DOM_IDS[config.key]}
    />
  );
}
