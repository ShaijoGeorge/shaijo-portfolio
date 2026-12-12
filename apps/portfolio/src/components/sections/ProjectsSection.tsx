import { useState } from 'react';
import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import {
  PROJECT_CATEGORIES,
  type ProjectCardVariant,
  type ProjectCategory,
  type PublishedPortfolioData,
  type SectionConfigEntry,
  type SectionLayoutVariant,
} from '../../types/portfolio';
import { FeaturedProjectPlate } from '../projects/FeaturedProjectPlate';
import { ProjectCatalogueCard } from '../projects/ProjectCatalogueCard';

type FilterOption = 'All' | ProjectCategory;

const FILTER_OPTIONS: ReadonlyArray<FilterOption> = ['All', ...PROJECT_CATEGORIES];

export type ResolvedProjectsViewMode =
  | 'featured-plates-and-ledger'
  | 'unified-grid';

/**
 * Precedence rule between section layout variant and project card variant:
 * 1. If the section layoutVariant is `'grid'` OR `projectPresentation.cardVariant`
 *    is `'compact-card'`, render a unified responsive grid of compact cards.
 * 2. Otherwise (`'featured-plates-and-ledger'` + `'alternating-plate'`), render
 *    featured projects as alternating plates followed by the remaining ledger
 *    when `'All'` is active, or all matching category items when filtered.
 */
export function resolveProjectsViewMode(
  layoutVariant: SectionLayoutVariant<'projects'>,
  cardVariant: ProjectCardVariant,
): ResolvedProjectsViewMode {
  if (layoutVariant === 'grid' || cardVariant === 'compact-card') {
    return 'unified-grid';
  }
  return 'featured-plates-and-ledger';
}

export interface ProjectsSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'projects'>;
}

export function ProjectsSection({ data, config }: ProjectsSectionProps) {
  const [activeCategory, setActiveCategory] = useState<FilterOption>('All');
  const { projectPresentation } = data.sectionConfiguration;
  const viewMode = resolveProjectsViewMode(
    config.layoutVariant,
    projectPresentation.cardVariant,
  );

  const sortedProjects = [...data.projects].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  const isAllFilter = activeCategory === 'All';
  const featuredProjects = sortedProjects.filter((project) => project.featured);
  const nonFeaturedProjects = sortedProjects.filter((project) => !project.featured);

  const showFeaturedPlates =
    viewMode === 'featured-plates-and-ledger' &&
    isAllFilter &&
    featuredProjects.length > 0;

  const catalogueProjects =
    viewMode === 'featured-plates-and-ledger' && isAllFilter
      ? nonFeaturedProjects
      : isAllFilter
        ? sortedProjects
        : sortedProjects.filter((project) => project.category === activeCategory);

  const totalShownCount =
    (showFeaturedPlates ? featuredProjects.length : 0) + catalogueProjects.length;

  const hasZeroProjectsOverall = sortedProjects.length === 0;
  const isEmptyFiltered = !hasZeroProjectsOverall && totalShownCount === 0;
  const hideEmptyCatalogueHeader =
    showFeaturedPlates && isAllFilter && nonFeaturedProjects.length === 0;

  return (
    <section
      id={SECTION_DOM_IDS[config.key]}
      data-layout-variant={config.layoutVariant}
      data-card-variant={projectPresentation.cardVariant}
      data-resolved-mode={viewMode}
      aria-labelledby="projects-heading"
      className="no-print border-b border-[var(--border-light)] bg-[var(--bg-paper)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <h2
            id="projects-heading"
            className="font-display text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl"
          >
            Selected Projects
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
            Full-stack web systems, mobile apps, and backend platforms designed and built from architecture to release.
          </p>
        </div>

        {showFeaturedPlates ? (
          <div className="mt-12 space-y-12">
            {featuredProjects.map((project, index) => (
              <FeaturedProjectPlate
                key={project.id}
                project={project}
                mediaFirst={index % 2 === 1}
              />
            ))}
          </div>
        ) : null}

        {!hideEmptyCatalogueHeader ? (
          <div
            className={
              showFeaturedPlates
                ? 'mt-16 border-t border-[var(--border-strong)] pt-12'
                : 'mt-10'
            }
          >
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h3 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
                  {viewMode === 'unified-grid' || !isAllFilter
                    ? 'Project Catalogue'
                    : 'More Engineering Builds'}
                </h3>
                <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                  Filter across engineering domains or inspect detailed architectural case studies.
                </p>
              </div>

              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Filter projects by category"
              >
                {FILTER_OPTIONS.map((category) => {
                  const active = activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => setActiveCategory(category)}
                      aria-pressed={active}
                      className={`min-h-11 cursor-pointer rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[var(--bg-prussian)] bg-[var(--bg-prussian)] text-white [--focus-ring:#ffffff]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="sr-only" aria-live="polite">
              {isAllFilter
                ? `Showing ${catalogueProjects.length} ${
                    showFeaturedPlates ? 'additional ' : ''
                  }projects`
                : `Showing ${catalogueProjects.length} projects in ${activeCategory}`}
            </p>

            {isEmptyFiltered || hasZeroProjectsOverall ? (
              <div className="mt-6 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
                <p className="font-display text-lg font-bold text-[var(--ink-primary)]">
                  {hasZeroProjectsOverall
                    ? 'No published projects available'
                    : `No projects match "${activeCategory}"`}
                </p>
                <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                  {hasZeroProjectsOverall
                    ? 'Published project case studies will appear here once added.'
                    : 'Reset the category filter to browse all available engineering projects.'}
                </p>
                {!isAllFilter ? (
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={() => setActiveCategory('All')}
                      className="inline-flex min-h-11 cursor-pointer items-center rounded-md bg-[var(--accent-blue)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
                    >
                      Reset filter
                    </button>
                  </div>
                ) : null}
              </div>
            ) : viewMode === 'unified-grid' ? (
              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {catalogueProjects.map((project) => (
                  <ProjectCatalogueCard
                    key={project.id}
                    project={project}
                    variant="compact-card"
                    headingLevel="h4"
                  />
                ))}
              </div>
            ) : catalogueProjects.length > 0 ? (
              <div className="mt-6 divide-y divide-[var(--border-light)] overflow-hidden rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)]">
                {catalogueProjects.map((project) => (
                  <ProjectCatalogueCard
                    key={project.id}
                    project={project}
                    variant="ledger"
                    headingLevel="h4"
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
