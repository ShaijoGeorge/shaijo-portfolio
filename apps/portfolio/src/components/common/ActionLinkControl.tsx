import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router';
import { isSafeUrl } from '../../lib/validatePortfolio';
import type { NavigationDestinationType } from '../../types/portfolio';

export interface ActionLinkControlProps {
  destinationType: NavigationDestinationType;
  destination: string;
  openInNewTab?: boolean;
  className?: string;
  onClick?: () => void;
  showExternalIndicator?: boolean;
  'aria-current'?: 'page' | 'location' | 'true' | undefined;
  children: ReactNode;
}

export function ActionLinkControl({
  destinationType,
  destination,
  openInNewTab = false,
  className,
  onClick,
  showExternalIndicator = false,
  'aria-current': ariaCurrent,
  children,
}: ActionLinkControlProps) {
  const isAllowed =
    destinationType === 'anchor'
      ? isSafeUrl(destination, { allowAnchor: true })
      : destinationType === 'internal'
        ? isSafeUrl(destination, { allowRelative: true })
        : isSafeUrl(destination);

  if (!isAllowed) {
    return null;
  }

  if (destinationType === 'internal') {
    return (
      <Link
        to={destination}
        className={className}
        onClick={onClick}
        aria-current={ariaCurrent}
      >
        {children}
      </Link>
    );
  }

  const shouldOpenNewTab = destinationType === 'external' && openInNewTab;

  return (
    <a
      href={destination}
      className={className}
      onClick={onClick}
      aria-current={ariaCurrent}
      target={shouldOpenNewTab ? '_blank' : undefined}
      rel={shouldOpenNewTab ? 'noopener noreferrer' : undefined}
    >
      {children}
      {shouldOpenNewTab && showExternalIndicator ? (
        <>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      ) : null}
    </a>
  );
}
