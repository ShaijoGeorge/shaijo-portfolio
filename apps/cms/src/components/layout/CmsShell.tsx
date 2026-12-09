import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { CmsSkipLink } from './CmsFrame';
import { CmsHeader } from './CmsHeader';
import { CmsSidebar } from './CmsSidebar';
import { MobileNavigation } from './MobileNavigation';

export interface CmsShellProps {
  pageTitle: string;
  sectionBadge?: string;
  children: React.ReactNode;
}

export function CmsShell({ pageTitle, sectionBadge, children }: CmsShellProps) {
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerId = useId();
  const location = useLocation();
  const prevPathnameRef = useRef(location.pathname);

  const closeMobileNav = useCallback(() => {
    setIsMobileNavOpen(false);
  }, []);

  const openMobileNav = useCallback(() => {
    setIsMobileNavOpen(true);
  }, []);

  // Automatically close the mobile drawer when navigating to a different route.
  useEffect(() => {
    if (prevPathnameRef.current !== location.pathname) {
      prevPathnameRef.current = location.pathname;
      setIsMobileNavOpen(false);
    }
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex bg-paper text-ink-primary drafting-grid-light overflow-x-clip">
      <CmsSkipLink />

      <aside
        aria-label="CMS sidebar"
        className="hidden lg:flex lg:w-72 lg:shrink-0 lg:flex-col lg:border-r lg:border-border-light lg:bg-surface lg:sticky lg:top-0 lg:h-screen"
      >
        <CmsSidebar navLabel="CMS desktop module navigation" />
      </aside>

      <MobileNavigation
        isOpen={isMobileNavOpen}
        onClose={closeMobileNav}
        drawerId={drawerId}
        returnFocusRef={menuButtonRef}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <CmsHeader
          pageTitle={pageTitle}
          sectionBadge={sectionBadge}
          isMobileNavOpen={isMobileNavOpen}
          onOpenMobileNav={openMobileNav}
          menuButtonRef={menuButtonRef}
          drawerId={drawerId}
        />

        <main id="main-content" className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto max-w-6xl min-w-0">{children}</div>
        </main>

        <footer className="border-t border-border-light bg-surface">
          <div className="mx-auto flex max-w-6xl flex-col gap-1.5 px-4 py-4 text-xs text-ink-tertiary sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <span>Portfolio Studio — Private Owner CMS</span>
            <span className="font-mono-tech">
              Owner reads enforced by Supabase Auth + RLS
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
