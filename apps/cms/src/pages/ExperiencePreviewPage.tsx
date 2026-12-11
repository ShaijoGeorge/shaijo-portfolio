import type { ExperienceItem } from '@shaijo-portfolio/content-schema';
import { ExperienceSection } from '@shaijo-portfolio/portfolio-ui';
import { AlertTriangle, ArrowLeft, Edit3, Eye, Loader2, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import {
  buildExperiencePreviewPortfolio,
  parseExperienceRevisionPayload,
} from '../lib/experienceManagement';
import {
  fetchExperienceEditorBundle,
  type ExperienceEditorBundle,
} from '../lib/experienceQueries';
import { classifyContentItem } from '../lib/statusSummary';

type PreviewLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly bundle: ExperienceEditorBundle }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export function ExperiencePreviewPage() {
  const { experienceId } = useParams<{ experienceId: string }>();
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<PreviewLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [layoutVariant, setLayoutVariant] = useState<'timeline' | 'compact'>('timeline');
  const reqIdRef = useRef(0);

  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  const triggerReload = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    if (loadState.phase === 'ready') {
      const payload = loadState.bundle.draftRevision?.payload;
      const roleTitle =
        payload &&
        typeof payload === 'object' &&
        'roleTitle' in payload &&
        typeof (payload as { roleTitle?: unknown }).roleTitle === 'string'
          ? (payload as { roleTitle: string }).roleTitle
          : 'Experience Draft';
      document.title = `Private Draft Preview — ${roleTitle} | Portfolio Studio`;
    }
    return () => {
      document.title = previousTitle;
    };
  }, [loadState]);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId || !experienceId) {
      reqIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++reqIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchExperienceEditorBundle(client, experienceId).then((res) => {
      if (cancelled || reqIdRef.current !== reqId) {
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
  }, [authorizedUserId, client, experienceId, reloadNonce, retryOwnerVerification, status]);

  const previewModel = useMemo(() => {
    if (loadState.phase !== 'ready' || !loadState.bundle.experienceItem) {
      return null;
    }

    const { experienceItem, draftRevision } = loadState.bundle;
    if (!draftRevision) {
      return {
        experience: null,
        issues: ['No draft revision exists for this experience item yet.'],
      };
    }

    const parsed = parseExperienceRevisionPayload(draftRevision, {
      itemId: experienceItem.id,
      sortOrder: experienceItem.draft_sort_order ?? experienceItem.published_sort_order ?? 0,
    });

    const previewExperience: ExperienceItem = parsed.validExperience ?? {
      id: experienceItem.id,
      roleTitle: parsed.roleTitle ?? 'Untitled Draft Role',
      company: parsed.company ?? 'Organization not specified',
      employmentType: parsed.employmentType ?? undefined,
      location: parsed.location ?? 'Location not specified',
      startDate: parsed.startDate ?? undefined,
      endDate: parsed.isCurrent ? undefined : parsed.endDate ?? undefined,
      isCurrent: parsed.isCurrent ?? false,
      periodLabel: parsed.periodLabel ?? 'Period not set',
      summary: parsed.summary ?? 'Summary not provided yet.',
      highlights: [...parsed.highlights],
      stack: [...parsed.stack],
      sortOrder: experienceItem.draft_sort_order ?? 0,
    };

    return {
      experience: previewExperience,
      issues: parsed.validationIssues,
    };
  }, [loadState]);

  const previewPortfolio = useMemo(() => {
    if (!previewModel?.experience) {
      return null;
    }
    return buildExperiencePreviewPortfolio(previewModel.experience);
  }, [previewModel]);

  return (
    <CmsShell pageTitle="Private Experience Preview" sectionBadge="M8.1 · Owner Only">
      <div className="space-y-6">
        {/* Preview Warning & Navigation Header */}
        <section
          aria-label="Private draft preview controls"
          className="rounded-xl border border-prussian bg-prussian px-5 py-5 text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark sm:px-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-1 font-mono-tech text-xs font-semibold text-amber-200">
                <Lock aria-hidden="true" className="h-3.5 w-3.5" />
                Unpublished Draft Preview (Private Owner View Only)
              </span>
              {loadState.phase === 'ready' && loadState.bundle.draftRevision && (
                <span className="font-mono-tech text-xs text-ink-on-dark-muted">
                  Viewing Draft Revision r{loadState.bundle.draftRevision.revision_number}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/experience"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-prussian-elevated px-3 py-1.5 text-xs font-semibold text-ink-on-dark no-underline hover:bg-white/10"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Experience List
              </Link>
              {experienceId && (
                <Link
                  to={`/experience/${experienceId}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                >
                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                  Return to Editor
                </Link>
              )}
            </div>
          </div>

          {loadState.phase === 'ready' && loadState.bundle.experienceItem && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <ProjectLifecycleBadges
                  status={classifyContentItem(loadState.bundle.experienceItem)}
                />
              </div>

              <div className="flex items-center gap-2" role="group" aria-label="Preview layout variant">
                <button
                  type="button"
                  onClick={() => setLayoutVariant('timeline')}
                  aria-pressed={layoutVariant === 'timeline'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    layoutVariant === 'timeline'
                      ? 'border-white bg-white text-prussian'
                      : 'border-white/25 bg-prussian-elevated text-ink-on-dark'
                  }`}
                >
                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                  Timeline Layout
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutVariant('compact')}
                  aria-pressed={layoutVariant === 'compact'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    layoutVariant === 'compact'
                      ? 'border-white bg-white text-prussian'
                      : 'border-white/25 bg-prussian-elevated text-ink-on-dark'
                  }`}
                >
                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                  Compact Layout
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Loading */}
        {loadState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary"
          >
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <span>Rendering private experience draft preview…</span>
          </div>
        )}

        {/* Not Found */}
        {loadState.phase === 'not_found' && (
          <section role="alert" className="rounded-xl border border-border-strong bg-surface p-6 text-sm">
            <h1 className="font-display text-lg font-bold text-ink-primary">
              Experience item not found
            </h1>
            <p className="mt-1 text-ink-secondary">
              No experience record matching <code className="font-mono-tech">{experienceId}</code>{' '}
              was found.
            </p>
          </section>
        )}

        {/* Error */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div>
              <h1 className="font-display text-lg font-bold">Failed to load preview</h1>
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
          </section>
        )}

        {/* Validation Warning */}
        {loadState.phase === 'ready' && previewModel && previewModel.issues.length > 0 && (
          <section
            role="status"
            className="rounded-xl border border-amber-700/30 bg-amber-50 p-4 text-xs text-amber-950 space-y-1"
          >
            <p className="inline-flex items-center gap-1.5 font-semibold">
              <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
              Draft has incomplete or invalid schema fields (previewing with safe fallbacks):
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {previewModel.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Shared Public Renderer */}
        {loadState.phase === 'ready' && previewPortfolio && (
          <div className="overflow-hidden rounded-xl border border-border-strong shadow-[var(--shadow-plate)]">
            <ExperienceSection
              data={previewPortfolio}
              sectionId="experience-preview"
              config={{
                key: 'experience',
                enabled: true,
                order: 0,
                layoutVariant,
              }}
            />
          </div>
        )}
      </div>
    </CmsShell>
  );
}
