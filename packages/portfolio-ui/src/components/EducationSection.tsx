import type {
  EducationItem,
  PublishedPortfolioData,
  SectionConfigEntry,
} from '@shaijo-portfolio/content-schema';
import { GraduationCap } from 'lucide-react';

export interface EducationSectionProps {
  readonly data: PublishedPortfolioData;
  readonly config: SectionConfigEntry<'education'>;
  readonly sectionId?: string;
}

function shouldDisplayFieldOfStudy(
  degree: string,
  fieldOfStudy?: string,
): fieldOfStudy is string {
  if (!fieldOfStudy) {
    return false;
  }
  const normalizedField = fieldOfStudy.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!normalizedField) {
    return false;
  }
  const normalizedDegree = degree.replace(/\s+/g, ' ').trim().toLowerCase();
  const escapedField = normalizedField.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return !new RegExp(`(?:^|[^a-z0-9])${escapedField}(?:$|[^a-z0-9])`).test(
    normalizedDegree,
  );
}

function EducationCard({ item }: { item: EducationItem }) {
  const showFieldOfStudy = shouldDisplayFieldOfStudy(
    item.degree,
    item.fieldOfStudy,
  );

  return (
    <article className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-plate)] sm:p-7">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-prussian)] text-white">
          <GraduationCap className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-bold break-words text-[var(--ink-primary)]">
            {item.degree}
          </h3>

          <p className="mt-1 text-sm font-medium break-words text-[var(--ink-secondary)]">
            {item.institution} · {item.location}
          </p>

          {showFieldOfStudy ? (
            <p className="mt-1 text-xs font-medium text-[var(--ink-secondary)]">
              Field of study: {item.fieldOfStudy}
            </p>
          ) : null}

          <p className="font-mono-tech m-0 mt-2 text-xs font-semibold text-[var(--accent-blue)]">
            {item.periodLabel}
          </p>

          {item.details ? (
            <p className="mt-3 border-t border-[var(--border-light)] pt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {item.details}
            </p>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function EducationEmptyState() {
  return (
    <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
      <p className="font-display text-lg font-bold text-[var(--ink-primary)]">
        No published education entries available
      </p>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        Academic qualifications will appear here once published.
      </p>
    </div>
  );
}

export function EducationSection({
  data,
  config,
  sectionId = 'education',
}: EducationSectionProps) {
  const sortedEducation = [...data.education].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const isStacked = config.layoutVariant === 'stacked';

  const headerContent = (
    <>
      <h2
        id={`${sectionId}-heading`}
        className="font-display text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl"
      >
        Education
      </h2>
      <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
        Undergraduate engineering foundation in computer science, systems design, and software architecture.
      </p>
    </>
  );

  const entriesList =
    sortedEducation.length === 0 ? (
      <EducationEmptyState />
    ) : (
      <ul className="m-0 list-none space-y-4 p-0">
        {sortedEducation.map((item) => (
          <li key={item.id} className="min-w-0">
            <EducationCard item={item} />
          </li>
        ))}
      </ul>
    );

  return (
    <section
      id={sectionId}
      data-layout-variant={config.layoutVariant}
      aria-labelledby={`${sectionId}-heading`}
      className="no-print border-b border-[var(--border-light)] bg-[var(--bg-paper)] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        {isStacked ? (
          <div>
            <div className="max-w-2xl">{headerContent}</div>
            <div className="mt-8">{entriesList}</div>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-5">{headerContent}</div>
            <div className="min-w-0 lg:col-span-7">{entriesList}</div>
          </div>
        )}
      </div>
    </section>
  );
}
