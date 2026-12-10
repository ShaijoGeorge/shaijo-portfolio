import type { ProjectItem } from '@shaijo-portfolio/content-schema';
import {
  FeaturedProjectPlate as SharedFeaturedProjectPlate,
  type InternalLinkRenderProps,
} from '@shaijo-portfolio/portfolio-ui';
import { Link } from 'react-router';

export interface FeaturedProjectPlateProps {
  project: ProjectItem;
  mediaFirst: boolean;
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

export function FeaturedProjectPlate({
  project,
  mediaFirst,
}: FeaturedProjectPlateProps) {
  return (
    <SharedFeaturedProjectPlate
      project={project}
      mediaFirst={mediaFirst}
      renderInternalLink={renderPortfolioLink}
    />
  );
}
