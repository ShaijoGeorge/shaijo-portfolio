import type { ProjectItem } from '@shaijo-portfolio/content-schema';
import {
  FeaturedProjectPlate,
  ProjectCaseStudyContent,
  ProjectCatalogueCard,
} from '@shaijo-portfolio/portfolio-ui';
import { AlertTriangle, ArrowLeft, Edit3, Eye, Loader2, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import { parseCmsEnv } from '../lib/env';
import { resolvePublicStorageAssetUrl } from '../lib/projectEditor';
import {
  fetchProjectEditorBundle,
  type ProjectEditorBundle,
} from '../lib/projectEditorQueries';
import { parseProjectRevisionPayload } from '../lib/projectManagement';
import { classifyContentItem } from '../lib/statusSummary';

type PreviewLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly bundle: ProjectEditorBundle }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export function ProjectPreviewPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<PreviewLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [viewMode, setViewMode] = useState<'case_study' | 'cards'>('case_study');
  const [navigationNotice, setNavigationNotice] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  const triggerReload = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    if (loadState.phase === 'ready') {
      const parsedTitle =
        loadState.bundle.draftRevision &&
        typeof loadState.bundle.draftRevision.payload === 'object' &&
        loadState.bundle.draftRevision.payload !== null &&
        'title' in loadState.bundle.draftRevision.payload &&
        typeof (loadState.bundle.draftRevision.payload as { title?: unknown }).title === 'string'
          ? (loadState.bundle.draftRevision.payload as { title: string }).title
          : loadState.bundle.projectItem?.draft_slug ?? 'Project';
      document.title = `Private Draft Preview — ${parsedTitle} | Portfolio Studio`;
    }
    return () => {
      document.title = previousTitle;
    };
  }, [loadState]);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId || !projectId) {
      reqIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const currentReqId = ++reqIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchProjectEditorBundle(client, projectId).then((res) => {
      if (cancelled || reqIdRef.current !== currentReqId) {
        return;
      }

      if (!res.ok) {
        if (res.notFound) {
          setLoadState({ phase: 'not_found' });
          return;
        }
        setLoadState({ phase: 'error', error: res.error });
        if (res.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }

      setLoadState({ phase: 'ready', bundle: res.data });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, projectId, reloadNonce, retryOwnerVerification, status]);

  const previewModel = useMemo(() => {
    if (loadState.phase !== 'ready' || !loadState.bundle.projectItem) {
      return null;
    }

    const { projectItem, draftRevision, linkedMedia, mediaAssets } = loadState.bundle;
    if (!draftRevision) {
      return {
        renderableProject: null,
        validationIssues: ['No draft revision exists for this project yet.'],
        hasStagedMediaNotice: false,
      };
    }

    const parsed = parseProjectRevisionPayload(draftRevision, {
      itemId: projectItem.id,
      slug: projectItem.draft_slug ?? projectItem.published_slug ?? 'draft-preview',
      sortOrder: projectItem.draft_sort_order ?? projectItem.published_sort_order ?? 0,
    });

    const mediaById = new Map(mediaAssets.map((a) => [a.id, a]));
    const coverLink = linkedMedia.find((m) => m.usageRole === 'project_cover');
    const linkedCoverAsset = coverLink ? mediaById.get(coverLink.mediaAssetId) : undefined;
    const hasStagedMediaNotice = linkedMedia.some(
      (link) => mediaById.get(link.mediaAssetId)?.status === 'staged',
    );

    const envResult = parseCmsEnv();
    const supabaseUrl = envResult.ok ? envResult.config.supabaseUrl : undefined;
    let resolvedCoverMedia = parsed.validProject?.coverMedia;

    if (linkedCoverAsset && linkedCoverAsset.status === 'public' && coverLink) {
      const publicUrl = resolvePublicStorageAssetUrl(
        linkedCoverAsset.public_object_path,
        supabaseUrl,
      );
      if (publicUrl) {
        resolvedCoverMedia = {
          id: linkedCoverAsset.id,
          url: publicUrl,
          altText:
            coverLink.altTextOverride.trim() ||
            linkedCoverAsset.default_alt_text ||
            parsed.title ||
            'Project cover image',
          ...(linkedCoverAsset.width ? { width: linkedCoverAsset.width } : {}),
          ...(linkedCoverAsset.height ? { height: linkedCoverAsset.height } : {}),
          ...(linkedCoverAsset.caption ? { caption: linkedCoverAsset.caption } : {}),
        };
      }
    }

    if (parsed.validProject) {
      return {
        renderableProject: {
          ...parsed.validProject,
          ...(resolvedCoverMedia ? { coverMedia: resolvedCoverMedia } : {}),
        } satisfies ProjectItem,
        validationIssues: parsed.validationIssues,
        hasStagedMediaNotice,
      };
    }

    if (parsed.isMalformedJson) {
      return {
        renderableProject: null,
        validationIssues: parsed.validationIssues,
        hasStagedMediaNotice,
      };
    }

    // Safe non-mutating visual fallback solely for incomplete/legacy draft inspection
    const fallbackProject: ProjectItem = {
      id: projectItem.id,
      slug: projectItem.draft_slug ?? projectItem.published_slug ?? 'incomplete-draft',
      title: parsed.title ?? '(Missing title in draft)',
      subtitle: parsed.subtitle ?? '(Missing subtitle in draft)',
      category:
        parsed.category === 'Backend & ERP' ||
        parsed.category === 'Mobile' ||
        parsed.category === 'AI & Web'
          ? parsed.category
          : 'Backend & ERP',
      featured: parsed.featured ?? false,
      sortOrder: projectItem.draft_sort_order ?? 0,
      summary: parsed.summary ?? '(Missing summary in draft)',
      architectureHighlights:
        parsed.architectureHighlights.length > 0
          ? [...parsed.architectureHighlights]
          : ['No architecture highlights recorded in this draft yet.'],
      stack: parsed.stack.length > 0 ? [...parsed.stack] : ['Stack pending'],
      caseStudy: {
        problem: parsed.caseStudyProblem ?? '(Problem narrative missing in draft)',
        solution: parsed.caseStudySolution ?? '(Solution narrative missing in draft)',
        keyMechanisms:
          parsed.caseStudyMechanisms.length > 0
            ? [...parsed.caseStudyMechanisms]
            : [{ label: 'Pending', detail: 'Key mechanisms not yet populated.' }],
      },
      ...(resolvedCoverMedia ? { coverMedia: resolvedCoverMedia } : {}),
    };

    return {
      renderableProject: fallbackProject,
      validationIssues: parsed.validationIssues,
      hasStagedMediaNotice,
    };
  }, [loadState]);

  const handlePreviewNavigate = useCallback((destination: string) => {
    setNavigationNotice(
      `Navigation to "${destination}" is disabled inside Private CMS Draft Preview.`,
    );
  }, []);

  return (
    <CmsShell pageTitle="Private Draft Preview" sectionBadge="M7.4 · Owner Only">
      <div className="space-y-6">
        {/* Top Private Draft Banner */}
        <section
          aria-labelledby="private-preview-heading"
          className="overflow-hidden rounded-xl border border-border-strong bg-prussian px-5 py-5 text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark sm:px-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
                <Lock aria-hidden="true" className="h-4 w-4" />
                Private Draft Preview · Authenticated Owner Only · Not Published
              </p>
              <h1 id="private-preview-heading" className="font-display text-xl font-bold sm:text-2xl">
                {loadState.phase === 'ready' && previewModel?.renderableProject
                  ? previewModel.renderableProject.title
                  : 'Project Draft Preview'}
              </h1>
              {loadState.phase === 'ready' && loadState.bundle.projectItem && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-tech text-xs text-ink-on-dark-muted">
                  <span>
                    Draft Revision{' '}
                    {loadState.bundle.draftRevision
                      ? `#${loadState.bundle.draftRevision.revision_number}`
                      : '—'}
                  </span>
                  <span>
                    Draft slug: {loadState.bundle.projectItem.draft_slug ?? '—'}
                  </span>
                  <span>
                    Published:{' '}
                    {loadState.bundle.publishedRevision
                      ? `r${loadState.bundle.publishedRevision.revision_number} (${loadState.bundle.projectItem.published_slug})`
                      : 'Not published'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {projectId && (
                <Link
                  to={`/projects/${projectId}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                >
                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                  Return to Editor
                </Link>
              )}
              <Link
                to="/projects"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-prussian-elevated px-3.5 py-2 text-xs font-semibold text-ink-on-dark no-underline hover:bg-white/10"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Back to Projects
              </Link>
            </div>
          </div>

          {loadState.phase === 'ready' && loadState.bundle.projectItem && (
            <div className="mt-3">
              <ProjectLifecycleBadges
                status={classifyContentItem(loadState.bundle.projectItem)}
                hasMalformedPayload={(previewModel?.validationIssues.length ?? 0) > 0}
              />
            </div>
          )}
        </section>

        {loadState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary shadow-xs"
          >
            <Loader2
              aria-hidden="true"
              className="h-5 w-5 animate-spin text-accent motion-reduce:animate-none"
            />
            <span>Loading owner-only draft preview…</span>
          </div>
        )}

        {loadState.phase === 'not_found' && (
          <section role="alert" className="rounded-xl border border-border-strong bg-surface p-6 text-sm">
            <h2 className="font-display text-lg font-bold text-ink-primary">Project not found</h2>
            <p className="mt-1 text-ink-secondary">
              Cannot preview unknown project item <code className="font-mono-tech">{projectId}</code>.
            </p>
            <Link
              to="/projects"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark no-underline"
            >
              Return to Projects
            </Link>
          </section>
        )}

        {loadState.phase === 'error' && (
          <section role="alert" className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold">Failed to load draft preview</h2>
                <p className="mt-1">{loadState.error.message}</p>
              </div>
              <button
                type="button"
                onClick={triggerReload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-900 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Retry preview
              </button>
            </div>
          </section>
        )}

        {loadState.phase === 'ready' && previewModel && (
          <>
            {previewModel.validationIssues.length > 0 && (
              <section
                role="status"
                aria-label="Draft validation warnings"
                className="rounded-xl border border-amber-700/30 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5"
              >
                <p className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  This draft has schema validation warnings (not yet publishable):
                </p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {previewModel.validationIssues.slice(0, 6).map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </section>
            )}

            {previewModel.hasStagedMediaNotice && (
              <div
                role="status"
                className="rounded-xl border border-border-strong bg-surface p-3.5 text-xs text-ink-secondary"
              >
                Staged media asset(s) are linked to this draft revision; private staging binaries are
                not directly fetched or promoted in M7.4 preview.
              </div>
            )}

            {navigationNotice && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl border border-accent/30 bg-accent/5 p-3.5 text-xs text-ink-primary"
              >
                {navigationNotice}
              </div>
            )}

            {previewModel.renderableProject ? (
              <div className="space-y-6">
                {/* Preview Surface Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-light bg-surface px-4 py-3 shadow-xs">
                  <span className="inline-flex items-center gap-2 font-mono-tech text-xs text-ink-secondary">
                    <Eye aria-hidden="true" className="h-4 w-4 text-accent" />
                    Shared @shaijo-portfolio/portfolio-ui Preview Renderer
                  </span>
                  <div className="flex items-center gap-2" role="group" aria-label="Preview view mode">
                    <button
                      type="button"
                      aria-pressed={viewMode === 'case_study'}
                      onClick={() => setViewMode('case_study')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        viewMode === 'case_study'
                          ? 'bg-prussian text-ink-on-dark'
                          : 'border border-border-strong bg-paper text-ink-primary hover:bg-stone'
                      }`}
                    >
                      Case Study Page
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === 'cards'}
                      onClick={() => setViewMode('cards')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        viewMode === 'cards'
                          ? 'bg-prussian text-ink-on-dark'
                          : 'border border-border-strong bg-paper text-ink-primary hover:bg-stone'
                      }`}
                    >
                      Plate &amp; Catalogue Card
                    </button>
                  </div>
                </div>

                {/* Rendered Preview Canvas */}
                <div className="rounded-xl border border-border-strong bg-paper p-4 sm:p-8 shadow-xs">
                  {viewMode === 'case_study' ? (
                    <ProjectCaseStudyContent
                      project={previewModel.renderableProject}
                      relatedProjects={[]}
                      onNavigateInternal={handlePreviewNavigate}
                    />
                  ) : (
                    <div className="space-y-8">
                      <div>
                        <p className="mb-3 font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
                          Featured Project Plate Presentation
                        </p>
                        <FeaturedProjectPlate
                          project={previewModel.renderableProject}
                          mediaFirst={false}
                          onNavigateInternal={handlePreviewNavigate}
                        />
                      </div>

                      <div className="max-w-md">
                        <p className="mb-3 font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
                          Catalogue Card Presentation
                        </p>
                        <ProjectCatalogueCard
                          project={previewModel.renderableProject}
                          variant="compact-card"
                          onNavigateInternal={handlePreviewNavigate}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border-light bg-surface p-6 text-sm text-ink-secondary">
                Unable to render visual preview because this draft payload is missing or malformed.
              </div>
            )}
          </>
        )}
      </div>
    </CmsShell>
  );
}
