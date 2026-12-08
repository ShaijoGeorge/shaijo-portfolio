import { FileText, Globe, Mail } from 'lucide-react';
import type { IconKey } from '../../types/portfolio';

export interface PortfolioIconProps {
  iconKey: IconKey;
  className?: string;
}

export function PortfolioIcon({ iconKey, className = 'h-4 w-4 shrink-0' }: PortfolioIconProps) {
  switch (iconKey) {
    case 'globe':
      return <Globe className={className} aria-hidden="true" />;
    case 'file-text':
      return <FileText className={className} aria-hidden="true" />;
    case 'mail':
      return <Mail className={className} aria-hidden="true" />;
    case 'github':
    case 'linkedin':
    case 'medium':
      // Brand platforms rely on crisp text labels rather than substituted generic icons.
      return null;
  }
}
