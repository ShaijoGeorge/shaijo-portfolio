import type {
  PublishedPortfolioData,
  SectionConfigEntry,
} from '@shaijo-portfolio/content-schema';

export interface SkillsSectionProps {
  readonly data: PublishedPortfolioData;
  readonly config: SectionConfigEntry<'skills'>;
  readonly sectionId?: string;
}

export function SkillsSection({
  data,
  config,
  sectionId = 'skills',
}: SkillsSectionProps) {
  const sortedCategories = [...data.skillCategories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({
      ...category,
      skills: [...category.skills].sort((a, b) => a.sortOrder - b.sortOrder),
    }));

  const isCompact = config.layoutVariant === 'compact';

  return (
    <section
      id={sectionId}
      data-layout-variant={config.layoutVariant}
      aria-labelledby={`${sectionId}-heading`}
      className="no-print border-b border-[var(--border-light)] bg-[var(--bg-stone)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <h2
            id={`${sectionId}-heading`}
            className="font-display text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl"
          >
            Skills &amp; Engineering Stack
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
            Technologies used across production ERP platforms, mobile applications, and containerized systems.
          </p>
        </div>

        {sortedCategories.length === 0 ? (
          <div className="mt-8 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="font-display text-lg font-bold text-[var(--ink-primary)]">
              No published skill categories available
            </p>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Technical skill groups will appear here once published.
            </p>
          </div>
        ) : isCompact ? (
          <div className="mt-8 divide-y divide-[var(--border-light)] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]">
            {sortedCategories.map((category) => (
              <div
                key={category.id}
                className="grid grid-cols-1 gap-4 p-5 sm:p-6 md:grid-cols-12 md:items-start"
              >
                <div className="min-w-0 md:col-span-4">
                  <h3 className="font-display text-lg font-bold text-[var(--ink-primary)]">
                    {category.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)] sm:text-sm">
                    {category.description}
                  </p>
                </div>

                <ul className="m-0 flex min-w-0 list-none flex-wrap gap-2 p-0 md:col-span-8">
                  {category.skills.map((skill) => (
                    <li
                      key={skill.id}
                      className="font-mono-tech inline-flex max-w-full flex-wrap items-center gap-1.5 break-words rounded-md border border-[var(--border-light)] bg-[var(--bg-paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)]"
                    >
                      <span>{skill.name}</span>
                      {skill.proficiencyLabel ? (
                        <span className="text-[11px] font-normal text-[var(--ink-tertiary)]">
                          · {skill.proficiencyLabel}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {sortedCategories.map((category) => (
              <div
                key={category.id}
                className="min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6"
              >
                <h3 className="font-display text-xl font-bold text-[var(--ink-primary)]">
                  {category.name}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {category.description}
                </p>

                <ul className="m-0 mt-5 flex list-none flex-wrap gap-2 p-0">
                  {category.skills.map((skill) => (
                    <li
                      key={skill.id}
                      className="font-mono-tech inline-flex max-w-full flex-wrap items-center gap-1.5 break-words rounded-md border border-[var(--border-light)] bg-[var(--bg-paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)]"
                    >
                      <span>{skill.name}</span>
                      {skill.proficiencyLabel ? (
                        <span className="text-[11px] font-normal text-[var(--ink-tertiary)]">
                          · {skill.proficiencyLabel}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
