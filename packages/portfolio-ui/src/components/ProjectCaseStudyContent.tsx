import type { ReactNode } from 'react';
import type { ProjectItem } from '@shaijo-portfolio/content-schema';
import { ArrowRight, FolderGit2 } from 'lucide-react';
import { ProjectMedia } from './ProjectMedia.tsx';
import { SafeActionLink, type InternalLinkRenderer } from './SafeActionLink.tsx';

export interface ProjectCaseStudyContentProps {
  readonly project: ProjectItem;
  readonly relatedProjects?: readonly ProjectItem[];
  readonly headerAction?: ReactNode;
  readonly getProjectHref?: (slug: string) => string;
  readonly renderInternalLink?: InternalLinkRenderer;
  readonly onNavigateInternal?: (destination: string) => void;
}

export function ProjectCaseStudyContent({
  project,
  relatedProjects = [],
  headerAction,
  getProjectHref = (slug) => `/projects/${slug}`,
  renderInternalLink,
  onNavigateInternal,
}: ProjectCaseStudyContentProps) {
  const metadataParts = [
    project.category,
    project.projectType,
    project.role,
    project.periodLabel,
  ].filter((part): part is string => Boolean(part));

  return (
    <>
      <header className="mt-6 border-b border-[var(--border-strong)] pb-8">
        <div className="flex flex-wrap items-center gap-2 font-mono-tech text-xs font-medium text-[var(--ink-tertiary)]">
          {metadataParts.map((part, index) => (
            <span key={part} className="inline-flex items-center gap-2">
              {index > 0 ? <span aria-hidden="true">·</span> : null}
              <span>{part}</span>
            </span>
          ))}
        </div>

        <h1 className="font-display mt-3 text-3xl font-bold leading-[1.08] text-[var(--ink-primary)] sm:text-5xl">
          {project.title}
        </h1>

        <p className="mt-2 text-lg font-semibold text-[var(--accent-blue)] sm:text-xl">
          {project.subtitle}
        </p>

        <p className="mt-4 max-w-[70ch] text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
          {project.summary}
        </p>

        {project.repositoryUrl || project.liveUrl ? (
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {project.repositoryUrl ? (
              <SafeActionLink
                destinationType="external"
                destination={project.repositoryUrl}
                openInNewTab
                showExternalIndicator
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[var(--bg-prussian)] px-4 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue)] [--focus-ring:#ffffff]"
              >
                <FolderGit2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>View Source on GitHub</span>
              </SafeActionLink>
            ) : null}

            {project.liveUrl ? (
              <SafeActionLink
                destinationType="external"
                destination={project.liveUrl}
                openInNewTab
                showExternalIndicator
                className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
              >
                <span>Open Live Deployment</span>
              </SafeActionLink>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="mt-8 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-plate)]">
        <ProjectMedia project={project} loading="eager" />
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="min-w-0 space-y-8 lg:col-span-8">
          <section
            aria-labelledby="problem-heading"
            className="rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-6 sm:p-8"
          >
            <h2
              id="problem-heading"
              className="font-display text-xl font-bold text-[var(--ink-primary)] sm:text-2xl"
            >
              Engineering Problem
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
              {project.caseStudy.problem}
            </p>
          </section>

          <section
            aria-labelledby="solution-heading"
            className="rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-6 sm:p-8"
          >
            <h2
              id="solution-heading"
              className="font-display text-xl font-bold text-[var(--ink-primary)] sm:text-2xl"
            >
              System Architecture &amp; Solution
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
              {project.caseStudy.solution}
            </p>
          </section>

          <section aria-labelledby="mechanisms-heading">
            <h2
              id="mechanisms-heading"
              className="font-display text-xl font-bold text-[var(--ink-primary)] sm:text-2xl"
            >
              Key Mechanisms
            </h2>
            <div className="mt-4 space-y-4">
              {project.caseStudy.keyMechanisms.map((mechanism) => (
                <div
                  key={mechanism.label}
                  className="rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-5 sm:p-6"
                >
                  <h3 className="font-display text-base font-bold text-[var(--ink-primary)]">
                    {mechanism.label}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
                    {mechanism.detail}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="min-w-0 space-y-6 lg:col-span-4">
          {project.architectureHighlights.length > 0 ? (
            <section
              aria-labelledby="highlights-heading"
              className="rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-6"
            >
              <h2
                id="highlights-heading"
                className="font-display text-lg font-bold text-[var(--ink-primary)]"
              >
                Architecture Highlights
              </h2>
              <ul className="m-0 mt-4 list-none space-y-3 p-0 text-sm">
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
            </section>
          ) : null}

          {project.stack.length > 0 ? (
            <section
              aria-labelledby="stack-heading"
              className="rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-6"
            >
              <h2
                id="stack-heading"
                className="font-display text-lg font-bold text-[var(--ink-primary)]"
              >
                Verified Stack
              </h2>
              <div className="mt-4 flex flex-wrap gap-2">
                {project.stack.map((tech) => (
                  <span
                    key={tech}
                    className="font-mono-tech rounded border border-[var(--border-light)] bg-[var(--bg-paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)]"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </section>
          ) : null}
        </aside>
      </div>

      {relatedProjects.length > 0 ? (
        <section
          aria-labelledby="related-projects-heading"
          className="mt-14 border-t border-[var(--border-strong)] pt-10"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2
              id="related-projects-heading"
              className="font-display text-2xl font-bold text-[var(--ink-primary)]"
            >
              Related Projects
            </h2>
            {headerAction ?? null}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            {relatedProjects.map((related) => (
              <article
                key={related.id}
                className="flex min-w-0 flex-col justify-between rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)]"
              >
                <div>
                  <span className="font-mono-tech text-xs text-[var(--ink-tertiary)]">
                    {related.category}
                  </span>
                  <h3 className="font-display mt-1.5 text-lg font-bold text-[var(--ink-primary)]">
                    {related.title}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-[var(--accent-blue)]">
                    {related.subtitle}
                  </p>
                  <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {related.summary}
                  </p>
                </div>

                <div className="mt-4 pt-2">
                  <SafeActionLink
                    destinationType="internal"
                    destination={getProjectHref(related.slug)}
                    renderInternalLink={renderInternalLink}
                    onNavigateInternal={onNavigateInternal}
                    className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)] no-underline hover:text-[var(--accent-blue)]"
                  >
                    <span>Read case study</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </SafeActionLink>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
