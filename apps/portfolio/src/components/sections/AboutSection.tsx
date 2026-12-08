import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '../../types/portfolio';

export interface AboutSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'about'>;
}

export function AboutSection({ data, config }: AboutSectionProps) {
  const { profile } = data;
  const isSplitFocus = config.layoutVariant === 'split-focus';

  return (
    <section
      id={SECTION_DOM_IDS[config.key]}
      data-layout-variant={config.layoutVariant}
      aria-labelledby="about-heading"
      className="no-print drafting-grid-dark border-b border-[var(--border-dark)] bg-[var(--bg-prussian)] py-16 text-[var(--ink-on-dark)] sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        {isSplitFocus ? (
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2 font-mono-tech text-xs font-medium text-[var(--ink-on-dark-muted)]">
                <span>{profile.locationLabel}</span>
                {profile.availabilityLabel ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--accent-viridian-on-dark)]">
                      {profile.availabilityLabel}
                    </span>
                  </>
                ) : null}
              </div>

              <h2
                id="about-heading"
                className="font-display mt-2 text-3xl font-bold text-white sm:text-4xl"
              >
                {profile.aboutHeading}
              </h2>

              <div className="mt-5 max-w-[64ch] space-y-4 text-base leading-relaxed text-[var(--ink-on-dark-muted)]">
                {profile.aboutParagraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>

            {profile.focusAreas.length > 0 ? (
              <div className="min-w-0 lg:col-span-6">
                <div className="divide-y divide-[var(--border-dark)] overflow-hidden rounded-xl border border-[var(--border-dark)] bg-[var(--bg-prussian-deep)]">
                  {profile.focusAreas.map((item) => (
                    <div key={item.id} className="p-5 sm:p-6">
                      <h3 className="font-display text-lg font-bold text-white">
                        {item.area}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-on-dark-muted)]">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 lg:col-span-4">
              <h2
                id="about-heading"
                className="font-display text-3xl font-bold text-white sm:text-4xl"
              >
                {profile.aboutHeading}
              </h2>

              <div className="mt-4 flex flex-wrap items-center gap-2 font-mono-tech text-xs font-medium text-[var(--ink-on-dark-muted)]">
                <span className="rounded border border-[var(--border-dark)] bg-[var(--bg-prussian-deep)] px-2.5 py-1">
                  {profile.locationLabel}
                </span>
                {profile.availabilityLabel ? (
                  <span className="rounded border border-[var(--accent-viridian-on-dark)]/40 bg-[var(--bg-prussian-deep)] px-2.5 py-1 text-[var(--accent-viridian-on-dark)]">
                    {profile.availabilityLabel}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="min-w-0 lg:col-span-8">
              <div className="max-w-[64ch] space-y-4 rounded-xl border border-[var(--border-dark)] bg-[var(--bg-prussian-deep)]/85 p-6 text-base leading-relaxed text-[var(--ink-on-dark-muted)] sm:p-8">
                {profile.aboutParagraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
