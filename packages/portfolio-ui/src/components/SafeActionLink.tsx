import type { ReactNode } from 'react';
import { isSafeUrl, type NavigationDestinationType } from '@shaijo-portfolio/content-schema';
import { ArrowUpRight } from 'lucide-react';

export interface InternalLinkRenderProps {
  readonly to: string;
  readonly className?: string;
  readonly onClick?: () => void;
  readonly 'aria-current'?: 'page' | 'location' | 'true';
  readonly children: ReactNode;
}

export type InternalLinkRenderer = (props: InternalLinkRenderProps) => ReactNode;

export interface SafeActionLinkProps {
  readonly destinationType: NavigationDestinationType;
  readonly destination: string;
  readonly openInNewTab?: boolean;
  readonly className?: string;
  readonly onClick?: () => void;
  readonly onNavigateInternal?: (destination: string) => void;
  readonly renderInternalLink?: InternalLinkRenderer;
  readonly showExternalIndicator?: boolean;
  readonly 'aria-current'?: 'page' | 'location' | 'true' | undefined;
  readonly children: ReactNode;
}

export function SafeActionLink({
  destinationType,
  destination,
  openInNewTab = false,
  className,
  onClick,
  onNavigateInternal,
  renderInternalLink,
  showExternalIndicator = false,
  'aria-current': ariaCurrent,
  children,
}: SafeActionLinkProps) {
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
    if (renderInternalLink) {
      return (
        <>
          {renderInternalLink({
            to: destination,
            className,
            onClick,
            'aria-current': ariaCurrent,
            children,
          })}
        </>
      );
    }

    if (onNavigateInternal) {
      return (
        <a
          href={destination}
          className={className}
          aria-current={ariaCurrent}
          onClick={(event) => {
            event.preventDefault();
            onClick?.();
            onNavigateInternal(destination);
          }}
        >
          {children}
        </a>
      );
    }

    return (
      <a
        href={destination}
        className={className}
        onClick={onClick}
        aria-current={ariaCurrent}
      >
        {children}
      </a>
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
