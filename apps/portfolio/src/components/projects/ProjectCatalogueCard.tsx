import type { ProjectItem } from '@shaijo-portfolio/content-schema';
import {
  ProjectCatalogueCard as SharedProjectCatalogueCard,
  type InternalLinkRenderProps,
} from '@shaijo-portfolio/portfolio-ui';
import { Link } from 'react-router';

export interface ProjectCatalogueCardProps {
  project: ProjectItem;
  variant: 'ledger' | 'compact-card';
  headingLevel?: 'h3' | 'h4';
}

function renderPortfolioLink({
  to,
  className,
  onClick,
  'aria-current': ariaCurrent,
  children,
}: InternalLinkRenderProps) {
  return (
    <Link to={to} className={className} onClick={onClick} aria-current={ariaCurrent}>
      {children}
    </Link>
  );
}

export function ProjectCatalogueCard({
  project,
  variant,
  headingLevel = 'h4',
}: ProjectCatalogueCardProps) {
  return (
    <SharedProjectCatalogueCard
      project={project}
      variant={variant}
      headingLevel={headingLevel}
      renderInternalLink={renderPortfolioLink}
    />
  );
}
