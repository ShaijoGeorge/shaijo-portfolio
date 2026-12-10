import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '@shaijo-portfolio/content-schema';

export interface ExperienceSectionProps {
  readonly data: PublishedPortfolioData;
  readonly config: SectionConfigEntry<'experience'>;
  readonly sectionId?: string;
}

export function ExperienceSection({
  data,
  config,
  sectionId = 'experience',
}: ExperienceSectionProps) {
  const sortedExperience = [...data.experience].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const isCompact = config.layoutVariant === 'compact';

  return (
    <section
      id={sectionId}
      data-layout-variant={config.layoutVariant}
      aria-labelledby="experience-heading"
      className="no-print border-b border-[var(--border-light)] bg-[var(--bg-stone)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <h2
            id="experience-heading"
            className="font-display text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl"
          >
            Experience
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
            Production software engineering roles across multi-tenant backend architectures and business workflows.
          </p>
        </div>

        {sortedExperience.length === 0 ? (
          <div className="mt-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="font-display text-lg font-bold text-[var(--ink-primary)]">
              No published experience entries available
            </p>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Verified employment history will appear here when published.
            </p>
          </div>
        ) : isCompact ? (
          <div className="mt-10 divide-y divide-[var(--border-light)] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-plate)]">
            {sortedExperience.map((item) => {
              const metaParts = [
                item.company,
                item.location,
                item.employmentType,
              ].filter((part): part is string => Boolean(part));

              return (
                <article key={item.id} className="p-5 sm:p-6">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-baseline">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-display text-xl font-bold text-[var(--ink-primary)]">
                          {item.roleTitle}
                        </h3>
                        {item.isCurrent ? (
                          <span className="font-mono-tech rounded border border-[var(--accent-viridian)] bg-[var(--bg-paper)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-viridian)]">
                            Current role
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[var(--ink-secondary)]">
                        {metaParts.join(' · ')}
                      </p>
                    </div>

                    <p className="font-mono-tech m-0 shrink-0 text-xs font-semibold text-[var(--accent-blue)]">
                      {item.periodLabel}
                    </p>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-[var(--ink-primary)]">
                    {item.summary}
                  </p>

                  {item.highlights.length > 0 ? (
                    <ul className="m-0 mt-3 list-none space-y-1.5 p-0 text-sm text-[var(--ink-secondary)]">
                      {item.highlights.map((highlight) => (
                        <li key={highlight} className="flex items-start gap-2.5">
                          <span
                            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--bg-prussian)]"
                            aria-hidden="true"
                          />
                          <span className="leading-relaxed">{highlight}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {item.stack.length > 0 ? (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {item.stack.map((tech) => (
                        <span
                          key={tech}
                          className="font-mono-tech rounded border border-[var(--border-light)] bg-[var(--bg-paper)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="relative mt-10">
            {sortedExperience.length > 1 ? (
              <div
                aria-hidden="true"
                className="absolute top-8 bottom-8 left-[11px] w-px bg-[var(--border-strong)] sm:left-[13px]"
              />
            ) : null}

            <ol className="m-0 list-none space-y-6 p-0">
              {sortedExperience.map((item, index) => {
                const metaParts = [
                  item.company,
                  item.location,
                  item.employmentType,
                ].filter((part): part is string => Boolean(part));

                return (
                  <li key={item.id} className="relative pl-8 sm:pl-10">
                    <span
                      aria-hidden="true"
                      className={`absolute top-7 left-0 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--bg-stone)] sm:top-9 sm:h-7 sm:w-7 ${
                        item.isCurrent || index === 0
                          ? 'bg-[var(--accent-blue)]'
                          : 'bg-[var(--bg-prussian)]'
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full bg-white" />
                    </span>

                    <article className="grid grid-cols-1 gap-6 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-plate)] sm:p-8 lg:grid-cols-12">
                      <div className="min-w-0 lg:col-span-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
                            {item.roleTitle}
                          </h3>
                          {item.isCurrent ? (
                            <span className="font-mono-tech rounded border border-[var(--accent-viridian)] bg-[var(--bg-paper)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-viridian)]">
                              Current role
                            </span>
                          ) : null}
                        </div>

                        <p className="mt-1.5 text-sm font-semibold text-[var(--ink-secondary)]">
                          {metaParts.join(' · ')}
                        </p>

                        <p className="font-mono-tech mt-1.5 text-xs font-semibold text-[var(--accent-blue)]">
                          {item.periodLabel}
                        </p>

                        {item.stack.length > 0 ? (
                          <div className="mt-4 flex flex-wrap gap-1.5">
                            {item.stack.map((tech) => (
                              <span
                                key={tech}
                                className="font-mono-tech rounded border border-[var(--border-light)] bg-[var(--bg-paper)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
                              >
                                {tech}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="min-w-0 border-t border-[var(--border-light)] pt-5 lg:col-span-8 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
                        <p className="m-0 text-sm font-medium leading-relaxed text-[var(--ink-primary)] sm:text-base">
                          {item.summary}
                        </p>

                        {item.highlights.length > 0 ? (
                          <ul className="m-0 mt-4 list-none space-y-2.5 p-0 text-sm leading-relaxed text-[var(--ink-secondary)]">
                            {item.highlights.map((highlight) => (
                              <li key={highlight} className="flex items-start gap-2.5">
                                <span
                                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--bg-prussian)]"
                                  aria-hidden="true"
                                />
                                <span>{highlight}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
