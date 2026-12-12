import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { FileText, Menu, X } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import {
  isDestinationAvailable,
  isSectionAvailable,
  SECTION_DOM_IDS,
} from '../../lib/sectionAnchors';
import { isSafeUrl } from '../../lib/validatePortfolio';
import type {
  NavigationItem,
  ProfessionalLinkItem,
  ProfileContent,
  SectionConfiguration,
  SectionKey,
  SiteSettings,
} from '../../types/portfolio';
import { ActionLinkControl } from '../common/ActionLinkControl';
import { PortfolioIcon } from '../icons/PortfolioIcon';

export interface NavbarProps {
  siteSettings: SiteSettings;
  profile: ProfileContent;
  navigation: NavigationItem[];
  socialLinks: ProfessionalLinkItem[];
  sectionConfiguration: SectionConfiguration;
  registeredSections: ReadonlySet<SectionKey>;
  onOpenGeneratedCv?: () => void;
}

export function Navbar({
  siteSettings,
  profile,
  navigation,
  socialLinks,
  sectionConfiguration,
  registeredSections,
  onOpenGeneratedCv,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuId = useId();
  const toggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const location = useLocation();
  const isHomeRoute = location.pathname === '/';

  const visibleNavigation = [...navigation]
    .filter(
      (item) =>
        item.enabled &&
        isDestinationAvailable(
          item.destinationType,
          item.destination,
          sectionConfiguration,
          registeredSections,
        ),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const visibleSocialLinks = [...socialLinks]
    .filter((link) => link.enabled && isSafeUrl(link.url))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const hasHeroSection = isSectionAvailable(
    'hero',
    sectionConfiguration,
    registeredSections,
  );
  const hasCvUrl = Boolean(
    profile.cvAsset.url && isSafeUrl(profile.cvAsset.url, { allowRelative: true }),
  );
  const hasCvFallback =
    !hasCvUrl &&
    profile.cvAsset.generatedFallback === true &&
    Boolean(onOpenGeneratedCv);

  const closeMenu = useCallback((options?: { restoreFocus?: boolean }) => {
    setMobileOpen(false);
    if (options?.restoreFocus) {
      toggleButtonRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu({ restoreFocus: true });
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        closeMenu({ restoreFocus: false });
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileOpen, closeMenu]);

  const brandContent = (
    <>
      <span className="font-display whitespace-nowrap text-lg font-bold tracking-tight text-[var(--ink-primary)]">
        {siteSettings.siteName}
      </span>
      <span className="hidden whitespace-nowrap font-mono-tech text-xs text-[var(--ink-tertiary)] sm:inline lg:hidden xl:inline">
        {profile.professionalTitle}
      </span>
    </>
  );

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[var(--border-light)] bg-[var(--bg-paper)]/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
        {isHomeRoute && hasHeroSection ? (
          <a
            href={`#${SECTION_DOM_IDS.hero}`}
            className="inline-flex min-h-11 shrink-0 items-baseline gap-2.5 no-underline transition-colors hover:text-[var(--accent-blue)]"
          >
            {brandContent}
          </a>
        ) : (
          <Link
            to="/"
            className="inline-flex min-h-11 shrink-0 items-baseline gap-2.5 no-underline transition-colors hover:text-[var(--accent-blue)]"
          >
            {brandContent}
          </Link>
        )}

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-5 xl:gap-6 lg:flex"
        >
          {visibleNavigation.map((item) => {
            const isContact = item.destination === '#contact';
            return (
              <ActionLinkControl
                key={item.id}
                destinationType={item.destinationType}
                destination={item.destination}
                openInNewTab={item.openInNewTab}
                showExternalIndicator={item.destinationType === 'external'}
                className={
                  isContact
                    ? 'inline-flex min-h-9 shrink-0 whitespace-nowrap items-center rounded-md bg-[var(--bg-prussian)] px-4 py-1.5 text-sm font-semibold text-[var(--ink-on-dark)] no-underline transition-colors hover:bg-[var(--accent-blue)] focus-visible:outline-2 focus-visible:outline-white focus-visible:[outline-offset:-4px]'
                    : 'whitespace-nowrap text-sm font-medium text-[var(--ink-secondary)] no-underline transition-colors hover:text-[var(--ink-primary)]'
                }
              >
                {item.label}
              </ActionLinkControl>
            );
          })}

          {hasCvUrl && profile.cvAsset.url ? (
            <a
              href={profile.cvAsset.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
              <span>{profile.cvAsset.label}</span>
            </a>
          ) : hasCvFallback ? (
            <button
              type="button"
              onClick={onOpenGeneratedCv}
              className="inline-flex min-h-9 shrink-0 cursor-pointer whitespace-nowrap items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
              <span>{profile.cvAsset.label}</span>
            </button>
          ) : null}

          {visibleSocialLinks.length > 0 ? (
            <div
              className={`flex shrink-0 items-center gap-3.5 xl:gap-4 ${
                visibleNavigation.length > 0 || hasCvUrl || hasCvFallback
                  ? 'border-l border-[var(--border-light)] pl-4 xl:pl-5'
                  : ''
              }`}
            >
              {visibleSocialLinks.map((link) => (
                <ActionLinkControl
                  key={link.id}
                  destinationType="external"
                  destination={link.url}
                  openInNewTab
                  showExternalIndicator
                  className="inline-flex whitespace-nowrap items-center gap-1 text-sm font-medium text-[var(--ink-secondary)] no-underline transition-colors hover:text-[var(--accent-blue)]"
                >
                  <PortfolioIcon iconKey={link.iconKey} />
                  <span>{link.label}</span>
                </ActionLinkControl>
              ))}
            </div>
          ) : null}
        </nav>

        <button
          ref={toggleButtonRef}
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls={mobileMenuId}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md border border-[var(--border-light)] bg-[var(--bg-surface)] text-[var(--ink-primary)] lg:hidden"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {mobileOpen ? (
        <nav
          id={mobileMenuId}
          aria-label="Mobile navigation"
          className="border-t border-[var(--border-light)] bg-[var(--bg-surface)] px-5 py-4 lg:hidden"
        >
          <div className="flex flex-col gap-1.5">
            {visibleNavigation.map((item) => {
              const isContact = item.destination === '#contact';
              return (
                <ActionLinkControl
                  key={item.id}
                  destinationType={item.destinationType}
                  destination={item.destination}
                  openInNewTab={item.openInNewTab}
                  showExternalIndicator={item.destinationType === 'external'}
                  onClick={() => closeMenu({ restoreFocus: false })}
                  className={
                    isContact
                      ? 'inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--bg-prussian)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-on-dark)] no-underline transition-colors hover:bg-[var(--accent-blue)] focus-visible:outline-2 focus-visible:outline-white focus-visible:[outline-offset:-4px]'
                      : 'inline-flex min-h-11 items-center rounded-md px-3 py-2.5 text-base font-medium text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-paper)]'
                  }
                >
                  {item.label}
                </ActionLinkControl>
              );
            })}

            {hasCvUrl && profile.cvAsset.url ? (
              <a
                href={profile.cvAsset.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => closeMenu({ restoreFocus: false })}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] no-underline"
              >
                <FileText className="h-4 w-4 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
                <span>{profile.cvAsset.label}</span>
              </a>
            ) : hasCvFallback ? (
              <button
                type="button"
                onClick={() => {
                  closeMenu({ restoreFocus: false });
                  onOpenGeneratedCv?.();
                }}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)]"
              >
                <FileText className="h-4 w-4 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
                <span>{profile.cvAsset.label}</span>
              </button>
            ) : null}

            {visibleSocialLinks.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2 border-t border-[var(--border-light)] pt-3">
                {visibleSocialLinks.map((link) => (
                  <ActionLinkControl
                    key={link.id}
                    destinationType="external"
                    destination={link.url}
                    openInNewTab
                    showExternalIndicator
                    onClick={() => closeMenu({ restoreFocus: false })}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-light)] bg-[var(--bg-paper)] px-3.5 py-2 text-sm font-medium text-[var(--ink-primary)] no-underline hover:border-[var(--border-strong)]"
                  >
                    <PortfolioIcon iconKey={link.iconKey} />
                    <span>{link.label}</span>
                  </ActionLinkControl>
                ))}
              </div>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
