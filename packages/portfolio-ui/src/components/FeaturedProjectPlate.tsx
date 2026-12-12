import type { ProjectItem } from '@shaijo-portfolio/content-schema';
import { FolderGit2, Layers } from 'lucide-react';
import { ProjectMedia } from './ProjectMedia.tsx';
import { SafeActionLink, type InternalLinkRenderer } from './SafeActionLink.tsx';

export interface FeaturedProjectPlateProps {
  readonly project: ProjectItem;
  readonly mediaFirst: boolean;
  readonly getProjectHref?: (slug: string) => string;
  readonly renderInternalLink?: InternalLinkRenderer;
  readonly onNavigateInternal?: (destination: string) => void;
}

export function FeaturedProjectPlate({
  project,
  mediaFirst,
  getProjectHref = (slug) => `/projects/${slug}`,
  renderInternalLink,
  onNavigateInternal,
}: FeaturedProjectPlateProps) {
  const metadataParts = [
    project.category,
    project.role,
    project.periodLabel,
  ].filter((part): part is string => Boolean(part));

  return (
    <article className="grid grid-cols-1 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-plate)] lg:grid-cols-12">
      <div
        className={`flex min-w-0 flex-col justify-between p-6 sm:p-9 lg:col-span-6 ${mediaFirst ? 'lg:order-2' : 'lg:order-1'
          }`}
      >
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-2xl font-bold text-[var(--ink-primary)] sm:text-3xl">
              {project.title}
            </h3>
            <span className="font-mono-tech text-xs text-[var(--ink-tertiary)]">
              {metadataParts.join(' · ')}
            </span>
          </div>

          <p className="mt-1.5 text-sm font-semibold text-[var(--accent-blue)]">
            {project.subtitle}
          </p>

          <p className="mt-4 text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
            {project.summary}
          </p>

          {project.architectureHighlights.length > 0 ? (
            <ul className="m-0 mt-5 list-none space-y-2.5 border-t border-[var(--border-light)] p-0 pt-4 text-sm text-[var(--ink-primary)]">
              {project.architectureHighlights.map((highlight) => (
                <li key={highlight} className="flex items-start gap-2.5">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-blue)]"
                    aria-hidden="true"
                  />
                  <span className="leading-relaxed text-[var(--ink-secondary)]">
                    {highlight}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="mt-6 pt-4">
          {project.stack.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {project.stack.map((tech) => (
                <span
                  key={tech}
                  className="font-mono-tech rounded border border-[var(--border-light)] bg-[var(--bg-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
                >
                  {tech}
                </span>
              ))}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <SafeActionLink
              destinationType="internal"
              destination={getProjectHref(project.slug)}
              renderInternalLink={renderInternalLink}
              onNavigateInternal={onNavigateInternal}
              className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[var(--bg-prussian)] px-4 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue)] [--focus-ring:#ffffff]"
            >
              <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Inspect Case Study</span>
            </SafeActionLink>

            {project.repositoryUrl ? (
              <SafeActionLink
                destinationType="external"
                destination={project.repositoryUrl}
                openInNewTab
                showExternalIndicator
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
              >
                <FolderGit2
                  className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]"
                  aria-hidden="true"
                />
                <span>GitHub</span>
              </SafeActionLink>
            ) : null}

            {project.liveUrl ? (
              <SafeActionLink
                destinationType="external"
                destination={project.liveUrl}
                openInNewTab
                showExternalIndicator
                className="inline-flex min-h-11 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--accent-blue)] no-underline transition-colors hover:border-[var(--accent-blue)]"
              >
                <span>Live Site</span>
              </SafeActionLink>
            ) : null}
          </div>
        </div>
      </div>

      <div
        className={`flex min-w-0 items-stretch border-t border-[var(--border-light)] lg:col-span-6 lg:border-t-0 ${mediaFirst
            ? 'lg:order-1 lg:border-r lg:border-[var(--border-light)]'
            : 'lg:order-2 lg:border-l lg:border-[var(--border-light)]'
          }`}
      >
        <ProjectMedia project={project} loading="eager" />
      </div>
    </article>
  );
}
