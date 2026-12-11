import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '../../types/portfolio';
import { ActionLinkControl } from '../common/ActionLinkControl';
import { PortfolioIcon } from '../icons/PortfolioIcon';
import { isSafeUrl } from '../../lib/validatePortfolio';

export interface ContactSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'contact'>;
}

export function ContactSection({ data, config }: ContactSectionProps) {
  const { contactLinks, profile } = data;

  const visibleLinks = [...contactLinks]
    .filter((link) => link.enabled && isSafeUrl(link.url, { allowMailto: true, allowTel: true }))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <section
      id={SECTION_DOM_IDS[config.key]}
      data-layout-variant={config.layoutVariant}
      aria-labelledby="contact-heading"
      className="no-print drafting-grid-dark bg-[var(--bg-prussian)] py-16 text-[var(--ink-on-dark)] sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-8 rounded-xl border border-[var(--border-dark)] bg-[var(--bg-prussian-deep)]/85 p-6 sm:p-10 lg:flex-row lg:items-end">
          <div className="min-w-0 max-w-xl">
            <p className="font-mono-tech text-xs font-medium tracking-wider text-[var(--accent-viridian-on-dark)] uppercase">
              Direct Channels
            </p>
            <h2
              id="contact-heading"
              className="font-display mt-2 text-3xl font-bold text-white sm:text-4xl"
            >
              Get in Touch
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[var(--ink-on-dark-muted)]">
              Connect directly with {profile.displayName} via verified professional profiles on{' '}
              GitHub, LinkedIn, or Medium.
            </p>
          </div>

          {visibleLinks.length > 0 ? (
            <nav aria-label="Direct contact links" className="min-w-0">
              <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
                {visibleLinks.map((link) => (
                  <li key={link.id}>
                    <ActionLinkControl
                      destinationType="external"
                      destination={link.url}
                      openInNewTab
                      showExternalIndicator
                      className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--border-dark)] bg-[var(--bg-prussian-elevated)] px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:border-white/50 hover:bg-[var(--accent-blue)]"
                    >
                      <PortfolioIcon iconKey={link.iconKey} />
                      <span>{link.label}</span>
                    </ActionLinkControl>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </div>
    </section>
  );
}
