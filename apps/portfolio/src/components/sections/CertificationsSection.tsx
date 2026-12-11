import { CertificationsSection as SharedCertificationsSection } from '@shaijo-portfolio/portfolio-ui';
import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '../../types/portfolio';

export interface CertificationsSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'certifications'>;
}

export function CertificationsSection({
  data,
  config,
}: CertificationsSectionProps) {
  return (
    <SharedCertificationsSection
      data={data}
      config={config}
      sectionId={SECTION_DOM_IDS[config.key]}
    />
  );
}
