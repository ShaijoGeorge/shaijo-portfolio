import { X } from 'lucide-react';
import { type RefObject, useEffect, useRef } from 'react';
import { CmsSidebar } from './CmsSidebar';

export interface MobileNavigationProps {
  isOpen: boolean;
  onClose: () => void;
  drawerId: string;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

export function MobileNavigation({
  isOpen,
  onClose,
  drawerId,
  returnFocusRef,
}: MobileNavigationProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      returnFocusRef.current?.focus();
    }
  }, [isOpen, returnFocusRef]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex lg:hidden">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-prussian-deep/60 backdrop-blur-[1px] transition-opacity motion-reduce:transition-none"
      />

      <div
        id={drawerId}
        role="dialog"
        aria-modal="true"
        aria-label="CMS mobile navigation"
        className="relative z-10 flex h-full w-76 max-w-[85vw] flex-col border-r border-border-strong bg-surface shadow-2xl"
      >
        <div className="flex items-center justify-end border-b border-border-light bg-paper px-4 py-2.5">
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary transition-colors hover:bg-stone cursor-pointer motion-reduce:transition-none"
          >
            <X aria-hidden="true" className="h-4 w-4" />
            <span>Close</span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <CmsSidebar onNavigate={onClose} navLabel="CMS mobile module navigation" />
        </div>
      </div>
    </div>
  );
}
