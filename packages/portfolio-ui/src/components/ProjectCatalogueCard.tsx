import type { ProjectItem } from '@shaijo-portfolio/content-schema';
import { ProjectMedia } from './ProjectMedia.tsx';
import { SafeActionLink, type InternalLinkRenderer } from './SafeActionLink.tsx';

export interface ProjectCatalogueCardProps {
  readonly project: ProjectItem;
  readonly variant: 'ledger' | 'compact-card';
  readonly headingLevel?: 'h3' | 'h4';
  readonly getProjectHref?: (slug: string) => string;
  readonly renderInternalLink?: InternalLinkRenderer;
  readonly onNavigateInternal?: (destination: string) => void;
}

export function ProjectCatalogueCard({
  project,
  variant,
  headingLevel = 'h4',
  getProjectHref = (slug) => `/projects/${slug}`,
  renderInternalLink,
  onNavigateInternal,
}: ProjectCatalogueCardProps) {
  const Heading = headingLevel;
  const visibleStack = project.stack.slice(0, 5);
  const metadataParts = [project.category, project.periodLabel].filter(
    (part): part is string => Boolean(part),
  );

  if (variant === 'compact-card') {
    return (
      <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-plate)]">
        <div className="border-b border-[var(--border-light)]">
          <ProjectMedia project={project} loading="lazy" />
        </div>

        <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-tech text-xs text-[var(--ink-tertiary)]">
                {metadataParts.join(' · ')}
              </span>
              {project.featured ? (
                <span className="font-mono-tech rounded border border-[var(--border-light)] bg-[var(--bg-paper)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-blue)]">
                  Featured
                </span>
              ) : null}
            </div>

            <Heading className="font-display mt-2 text-xl font-bold text-[var(--ink-primary)]">
              {project.title}
            </Heading>
            <p className="mt-1 text-sm font-semibold text-[var(--accent-blue)]">
              {project.subtitle}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {project.summary}
            </p>
          </div>

          <div className="mt-5 pt-4">
            {visibleStack.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {visibleStack.map((tech) => (
                  <span
                    key={tech}
                    className="font-mono-tech rounded bg-[var(--bg-stone)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[var(--border-light)] pt-4">
              <SafeActionLink
                destinationType="internal"
                destination={getProjectHref(project.slug)}
                renderInternalLink={renderInternalLink}
                onNavigateInternal={onNavigateInternal}
                className="inline-flex min-h-11 items-center rounded-md bg-[var(--bg-prussian)] px-3.5 py-2 text-xs font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue)] [--focus-ring:#ffffff]"
              >
                <span>Case Study</span>
              </SafeActionLink>

              {project.repositoryUrl ? (
                <SafeActionLink
                  destinationType="external"
                  destination={project.repositoryUrl}
                  openInNewTab
                  showExternalIndicator
                  className="inline-flex min-h-11 items-center gap-1 rounded-md border border-[var(--border-light)] bg-[var(--bg-paper)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
                >
                  <span>Repo</span>
                </SafeActionLink>
              ) : null}

              {project.liveUrl ? (
                <SafeActionLink
                  destinationType="external"
                  destination={project.liveUrl}
                  openInNewTab
                  showExternalIndicator
                  className="inline-flex min-h-11 items-center gap-1 rounded-md bg-[var(--accent-blue)] px-3 py-2 text-xs font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue-hover)]"
                >
                  <span>Live Demo</span>
                </SafeActionLink>
              ) : null}
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="grid grid-cols-1 items-center gap-5 p-5 transition-colors hover:bg-[var(--bg-paper)]/65 sm:p-6 md:grid-cols-12">
      <div className="min-w-0 md:col-span-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Heading className="font-display text-xl font-bold text-[var(--ink-primary)]">
            {project.title}
          </Heading>
          {project.periodLabel ? (
            <span className="font-mono-tech text-[11px] text-[var(--ink-tertiary)]">
              {project.periodLabel}
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 text-sm font-medium text-[var(--accent-blue)]">
          {project.subtitle}
        </p>
        <p className="font-mono-tech mt-1 text-[11px] text-[var(--ink-tertiary)]">
          {project.category}
        </p>
      </div>

      <div className="min-w-0 md:col-span-5">
        <p className="m-0 text-sm leading-relaxed text-[var(--ink-secondary)]">
          {project.summary}
        </p>
        {visibleStack.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {visibleStack.map((tech) => (
              <span
                key={tech}
                className="font-mono-tech rounded bg-[var(--bg-stone)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
              >
                {tech}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 md:col-span-3 md:justify-end">
        <SafeActionLink
          destinationType="internal"
          destination={getProjectHref(project.slug)}
          renderInternalLink={renderInternalLink}
          onNavigateInternal={onNavigateInternal}
          className="inline-flex min-h-11 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
        >
          <span>Case Study</span>
        </SafeActionLink>

        {project.repositoryUrl ? (
          <SafeActionLink
            destinationType="external"
            destination={project.repositoryUrl}
            openInNewTab
            showExternalIndicator
            className="inline-flex min-h-11 items-center gap-1 rounded-md border border-[var(--border-light)] bg-[var(--bg-paper)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
          >
            <span>Repo</span>
          </SafeActionLink>
        ) : null}

        {project.liveUrl ? (
          <SafeActionLink
            destinationType="external"
            destination={project.liveUrl}
            openInNewTab
            showExternalIndicator
            className="inline-flex min-h-11 items-center gap-1 rounded-md bg-[var(--accent-blue)] px-3 py-2 text-xs font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue-hover)]"
          >
            <span>Live Demo</span>
          </SafeActionLink>
        ) : null}
      </div>
    </article>
  );
}
