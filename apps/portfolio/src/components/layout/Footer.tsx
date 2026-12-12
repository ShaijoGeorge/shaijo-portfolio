import type { SiteSettings } from '../../types/portfolio';

export interface FooterProps {
  siteSettings: SiteSettings;
}

export function Footer({ siteSettings }: FooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="no-print border-t border-[var(--border-dark)] bg-[var(--bg-prussian-deep)] py-8 text-[var(--ink-on-dark-muted)] [--focus-ring:#ffffff]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <span className="font-display text-sm font-semibold text-[var(--ink-on-dark)]">
            {siteSettings.siteName}
          </span>
          <span className="hidden text-[var(--ink-on-dark-muted)]/60 sm:inline" aria-hidden="true">
            ·
          </span>
          <span>{siteSettings.footerTagline}</span>
        </div>

        <p className="m-0 font-mono-tech text-xs text-[var(--ink-on-dark-muted)]">
          © {currentYear} {siteSettings.copyrightOwner}
        </p>
      </div>
    </footer>
  );
}
