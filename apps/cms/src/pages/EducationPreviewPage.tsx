import type { EducationItem } from '@shaijo-portfolio/content-schema';
import { EducationSection } from '@shaijo-portfolio/portfolio-ui';
import { AlertTriangle, ArrowLeft, Edit3, Eye, Loader2, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import {
  buildEducationPreviewPortfolio,
  parseEducationRevisionPayload,
} from '../lib/educationManagement';
import {
  fetchEducationEditorBundle,
  type EducationEditorBundle,
} from '../lib/educationQueries';
import { classifyContentItem } from '../lib/statusSummary';

type PreviewLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly bundle: EducationEditorBundle }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export function EducationPreviewPage() {
  const { educationId } = useParams<{ educationId: string }>();
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<PreviewLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [layoutVariant, setLayoutVariant] = useState<'split-card' | 'stacked'>('split-card');
  const reqIdRef = useRef(0);

  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  const triggerReload = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    if (loadState.phase === 'ready') {
      const payload = loadState.bundle.draftRevision?.payload;
      const degree =
        payload &&
        typeof payload === 'object' &&
        'degree' in payload &&
        typeof (payload as { degree?: unknown }).degree === 'string'
          ? (payload as { degree: string }).degree
          : 'Education Draft';
      document.title = `Private Draft Preview — ${degree} | Portfolio Studio`;
    }
    return () => {
      document.title = previousTitle;
    };
  }, [loadState]);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId || !educationId) {
      reqIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++reqIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchEducationEditorBundle(client, educationId).then((res) => {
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
  }, [authorizedUserId, client, educationId, reloadNonce, retryOwnerVerification, status]);

  const previewModel = useMemo(() => {
    if (loadState.phase !== 'ready' || !loadState.bundle.educationItem) {
      return null;
    }

    const { educationItem, draftRevision } = loadState.bundle;
    if (!draftRevision) {
      return {
        education: null,
        issues: ['No draft revision exists for this education item yet.'],
      };
    }

    const parsed = parseEducationRevisionPayload(draftRevision, {
      itemId: educationItem.id,
      sortOrder: educationItem.draft_sort_order ?? educationItem.published_sort_order ?? 0,
    });

    const previewEducation: EducationItem = parsed.validEducation ?? {
      id: educationItem.id,
      degree: parsed.degree ?? 'Untitled Draft Degree',
      institution: parsed.institution ?? 'Institution not specified',
      fieldOfStudy: parsed.fieldOfStudy ?? undefined,
      location: parsed.location ?? 'Location not specified',
      startDate: parsed.startDate ?? undefined,
      endDate: parsed.endDate ?? undefined,
      periodLabel: parsed.periodLabel ?? 'Period not set',
      details: parsed.details ?? undefined,
      sortOrder: educationItem.draft_sort_order ?? 0,
    };

    return {
      education: previewEducation,
      issues: parsed.validationIssues,
    };
  }, [loadState]);

  const previewPortfolio = useMemo(() => {
    if (!previewModel?.education) {
      return null;
    }
    return buildEducationPreviewPortfolio([previewModel.education]);
  }, [previewModel]);

  return (
    <CmsShell pageTitle="Private Education Preview" sectionBadge="M8.3 · Owner Only">
      <div className="space-y-6">
        {/* Preview Controls Header */}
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
                to="/education"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-prussian-elevated px-3 py-1.5 text-xs font-semibold text-ink-on-dark no-underline hover:bg-white/10"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Education List
              </Link>
              {educationId && (
                <Link
                  to={`/education/${educationId}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                >
                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                  Return to Editor
                </Link>
              )}
            </div>
          </div>

          {loadState.phase === 'ready' && loadState.bundle.educationItem && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <ProjectLifecycleBadges
                  status={classifyContentItem(loadState.bundle.educationItem)}
                />
              </div>

              <div className="flex items-center gap-2" role="group" aria-label="Preview layout variant">
                <button
                  type="button"
                  onClick={() => setLayoutVariant('split-card')}
                  aria-pressed={layoutVariant === 'split-card'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    layoutVariant === 'split-card'
                      ? 'border-white bg-white text-prussian'
                      : 'border-white/25 bg-prussian-elevated text-ink-on-dark'
                  }`}
                >
                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                  Split Card Layout
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutVariant('stacked')}
                  aria-pressed={layoutVariant === 'stacked'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    layoutVariant === 'stacked'
                      ? 'border-white bg-white text-prussian'
                      : 'border-white/25 bg-prussian-elevated text-ink-on-dark'
                  }`}
                >
                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                  Stacked Layout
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
            <span>Rendering private education draft preview…</span>
          </div>
        )}

        {/* Not Found */}
        {loadState.phase === 'not_found' && (
          <section role="alert" className="rounded-xl border border-border-strong bg-surface p-6 text-sm">
            <h1 className="font-display text-lg font-bold text-ink-primary">
              Education item not found
            </h1>
            <p className="mt-1 text-ink-secondary">
              No education record matching <code className="font-mono-tech">{educationId}</code>{' '}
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
            <EducationSection
              data={previewPortfolio}
              sectionId="education-preview"
              config={{
                key: 'education',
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
