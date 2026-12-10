import { useEffect } from 'react';
import {
  ProjectCaseStudyContent,
  type InternalLinkRenderProps,
} from '@shaijo-portfolio/portfolio-ui';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { PortfolioShell } from '../components/layout/PortfolioShell';
import { usePublishedProject } from '../hooks/usePublishedProject';
import type { PortfolioDataSource } from '../lib/portfolioSource';
import { applyDocumentMetadata } from '../lib/seoMetadata';
import type { ProjectItem } from '../types/portfolio';
import { NotFoundPage } from './NotFoundPage';

function renderPortfolioLink({
  to,
  className,
  onClick,
  'aria-current': ariaCurrent,
  children,
}: InternalLinkRenderProps) {
  return (
    <Link to={to} className={className} onClick={onClick} aria-current={ariaCurrent}>
      {children}
    </Link>
  );
}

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
  const location = useLocation();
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

  if (state.status === 'redirect') {
    return (
      <Navigate
        to={{ pathname: `/projects/${state.redirectToSlug}`, hash: location.hash }}
        replace
      />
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

          <ProjectCaseStudyContent
            project={project}
            relatedProjects={relatedProjects}
            renderInternalLink={renderPortfolioLink}
            headerAction={
              isProjectsEnabled ? (
                <Link
                  to={{ pathname: '/', hash: '#work' }}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--accent-blue)] no-underline hover:text-[var(--accent-blue-hover)]"
                >
                  <span>View all projects</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              ) : null
            }
          />
        </div>
      </article>
    </PortfolioShell>
  );
}
