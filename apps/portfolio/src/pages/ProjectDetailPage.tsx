import { useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  FolderGit2,
  RefreshCw,
} from 'lucide-react';
import { Link, useParams } from 'react-router';
import { ActionLinkControl } from '../components/common/ActionLinkControl';
import { PortfolioShell } from '../components/layout/PortfolioShell';
import { ProjectMedia } from '../components/projects/ProjectMedia';
import { usePublishedProject } from '../hooks/usePublishedProject';
import type { PortfolioDataSource } from '../lib/portfolioSource';
import { applyDocumentMetadata } from '../lib/seoMetadata';
import type { ProjectItem } from '../types/portfolio';
import { NotFoundPage } from './NotFoundPage';

function selectRelatedProjects(
  projects: ProjectItem[],
  currentProject: ProjectItem,
): ProjectItem[] {
  const others = [...projects]
    .filter((candidate) => candidate.slug !== currentProject.slug)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const sameCategory = others.filter(
    (candidate) => candidate.category === currentProject.category,
  );
  const differentCategory = others.filter(
    (candidate) => candidate.category !== currentProject.category,
  );

  return [...sameCategory, ...differentCategory].slice(0, 3);
}

export interface ProjectDetailPageProps {
  source?: PortfolioDataSource;
  slugOverride?: string;
}

export function ProjectDetailPage({
  source,
  slugOverride,
}: ProjectDetailPageProps) {
  const params = useParams<{ slug: string }>();
  const resolvedSlug = slugOverride ?? params.slug;
  const { state, reload } = usePublishedProject(resolvedSlug, source);

  useEffect(() => {
    if (typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      } catch {
        // Ignore jsdom unimplemented scrollTo error if thrown
      }
    }
  }, [resolvedSlug]);

  useEffect(() => {
    if (state.status !== 'ready') {
      return;
    }

    const { project, portfolio } = state;
    const {
      defaultSeoTitle,
      defaultSeoDescription,
      siteName,
      canonicalBaseUrl,
      defaultSocialImage,
    } = portfolio.siteSettings;

    const projectTitle =
      project.seo?.title ?? `${project.title} — ${project.subtitle} | ${siteName}`;
    const projectDescription = project.seo?.description ?? project.summary;

    applyDocumentMetadata({
      title: projectTitle,
      description: projectDescription,
      siteName,
      type: 'article',
      canonicalBaseUrl,
      routePath: `/projects/${project.slug}`,
      socialImage: project.seo?.socialImage,
      fallbackSocialImage: defaultSocialImage,
    });

    return () => {
      applyDocumentMetadata({
        title: defaultSeoTitle,
        description: defaultSeoDescription,
        siteName,
        type: 'website',
        canonicalBaseUrl,
        routePath: '/',
        fallbackSocialImage: defaultSocialImage,
      });
    };
  }, [state]);

  if (state.status === 'loading') {
    return (
      <main
        aria-busy="true"
        className="drafting-grid-light flex min-h-screen items-center justify-center bg-[var(--bg-paper)] px-5 py-12 text-[var(--ink-primary)] sm:px-8"
      >
        <section
          role="status"
          aria-live="polite"
          className="w-full max-w-lg rounded-xl border border-[var(--border-light)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-plate)]"
        >
          <p className="font-mono-tech text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
            Loading Case Study
          </p>
          <h1 className="font-display mt-2 text-2xl font-bold text-[var(--ink-primary)]">
            Preparing project architecture
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Loading published engineering details and verified stack metadata.
          </p>
        </section>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <main className="drafting-grid-light flex min-h-screen items-center justify-center bg-[var(--bg-paper)] px-5 py-12 text-[var(--ink-primary)] sm:px-8">
        <section
          role="alert"
          className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-plate)]"
        >
          <div className="flex items-center gap-2 text-[var(--accent-blue)]">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="font-mono-tech m-0 text-xs font-medium tracking-wider uppercase">
              Case Study Unavailable
            </p>
          </div>
          <h1 className="font-display mt-3 text-2xl font-bold text-[var(--ink-primary)]">
            Unable to load project case study
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {state.error.message}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={reload}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-[var(--accent-blue)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              Try again
            </button>
            <Link
              to={{ pathname: '/', hash: '#work' }}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              Back to projects
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (state.status === 'not-found') {
    return <NotFoundPage />;
  }

  const { project, portfolio } = state;
  const isProjectsEnabled = portfolio.sectionConfiguration.sections.some(
    (entry) => entry.key === 'projects' && entry.enabled,
  );
  const relatedProjects = selectRelatedProjects(portfolio.projects, project);
  const metadataParts = [
    project.category,
    project.projectType,
    project.role,
    project.periodLabel,
  ].filter((part): part is string => Boolean(part));

  return (
    <PortfolioShell data={portfolio}>
      <article className="drafting-grid-light bg-[var(--bg-paper)] py-10 sm:py-16">
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <nav aria-label="Breadcrumb">
            <Link
              to={isProjectsEnabled ? { pathname: '/', hash: '#work' } : '/'}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent-blue)] no-underline transition-colors hover:text-[var(--accent-blue-hover)]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isProjectsEnabled
                  ? 'Back to selected projects'
                  : 'Return home'}
              </span>
            </Link>
          </nav>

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
                  <ActionLinkControl
                    destinationType="external"
                    destination={project.repositoryUrl}
                    openInNewTab
                    showExternalIndicator
                    className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[var(--bg-prussian)] px-4 py-2 text-sm font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue)]"
                  >
                    <FolderGit2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>View Source on GitHub</span>
                  </ActionLinkControl>
                ) : null}

                {project.liveUrl ? (
                  <ActionLinkControl
                    destinationType="external"
                    destination={project.liveUrl}
                    openInNewTab
                    showExternalIndicator
                    className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
                  >
                    <span>Open Live Deployment</span>
                  </ActionLinkControl>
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
                {isProjectsEnabled ? (
                  <Link
                    to={{ pathname: '/', hash: '#work' }}
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--accent-blue)] no-underline hover:text-[var(--accent-blue-hover)]"
                  >
                    <span>View all projects</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ) : null}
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
                      <Link
                        to={`/projects/${related.slug}`}
                        className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)] no-underline hover:text-[var(--accent-blue)]"
                      >
                        <span>Read case study</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </article>
    </PortfolioShell>
  );
}
