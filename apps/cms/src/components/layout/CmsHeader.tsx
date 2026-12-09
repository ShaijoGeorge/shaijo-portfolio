import { LogOut, Menu } from 'lucide-react';
import { type RefObject, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../hooks/useAuth';
import { CmsBrandMark } from './CmsFrame';

export interface CmsHeaderProps {
  pageTitle: string;
  sectionBadge?: string;
  isMobileNavOpen: boolean;
  onOpenMobileNav: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  drawerId: string;
}

export function CmsHeader({
  pageTitle,
  sectionBadge = 'Read-Only M6.4',
  isMobileNavOpen,
  onOpenMobileNav,
  menuButtonRef,
  drawerId,
}: CmsHeaderProps) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await signOut();
    setIsSigningOut(false);
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border-light bg-surface/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            aria-expanded={isMobileNavOpen}
            aria-controls={drawerId}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-paper text-ink-primary transition-colors hover:bg-stone lg:hidden cursor-pointer motion-reduce:transition-none"
          >
            <Menu aria-hidden="true" className="h-5 w-5" />
          </button>

          <div className="lg:hidden">
            <CmsBrandMark homeTo="/" />
          </div>

          <div className="hidden min-w-0 lg:block">
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.14em] text-ink-tertiary">
              {sectionBadge}
            </p>
            <p className="truncate font-display text-lg font-semibold text-ink-primary">
              {pageTitle}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          <div className="hidden items-center gap-2 rounded-full border border-border-strong bg-paper px-3 py-1.5 sm:inline-flex">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-viridian" />
            <span className="max-w-[210px] truncate font-mono-tech text-xs text-ink-secondary">
              {user?.email ?? 'Verified owner'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-2 text-xs font-semibold text-ink-primary transition-colors hover:bg-stone disabled:opacity-60 cursor-pointer motion-reduce:transition-none"
          >
            <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{isSigningOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
