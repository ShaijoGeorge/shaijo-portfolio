import type { SkillCategoryItem, SkillItem } from '@shaijo-portfolio/content-schema';
import { SkillsSection } from '@shaijo-portfolio/portfolio-ui';
import { AlertTriangle, ArrowLeft, Edit3, Eye, Loader2, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import {
  buildSkillsPreviewPortfolio,
  parseSkillCategoryRevisionPayload,
} from '../lib/skillsManagement';
import {
  fetchSkillCategoryEditorBundle,
  type SkillCategoryEditorBundle,
} from '../lib/skillsQueries';
import { classifyContentItem } from '../lib/statusSummary';

type PreviewLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly bundle: SkillCategoryEditorBundle }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export function SkillCategoryPreviewPage() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<PreviewLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [layoutVariant, setLayoutVariant] = useState<'three-column' | 'compact'>('three-column');
  const reqIdRef = useRef(0);

  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  const triggerReload = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId || !categoryId) {
      reqIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++reqIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchSkillCategoryEditorBundle(client, categoryId).then((res) => {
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
  }, [authorizedUserId, categoryId, client, reloadNonce, retryOwnerVerification, status]);

  const previewModel = useMemo(() => {
    if (loadState.phase !== 'ready' || !loadState.bundle.categoryItem) {
      return null;
    }

    const { categoryItem, draftRevision, draftMemberSkillIds, allSkills } = loadState.bundle;
    const skillById = new Map(allSkills.map((s) => [s.item.id, s]));

    const warnings: string[] = [];
    const resolvedSkills: SkillItem[] = draftMemberSkillIds.map((sid, idx) => {
      const entry = skillById.get(sid);
      if (!entry) {
        warnings.push(`Referenced skill ${sid} is missing or inaccessible.`);
        return {
          id: sid,
          name: `Missing Skill (${sid.slice(0, 8)}…)`,
          sortOrder: idx,
        };
      }
      if (entry.item.archived_at !== null) {
        warnings.push(`Member skill "${entry.displayName}" is archived and cannot be published.`);
      } else if (!entry.item.published_revision_id || entry.item.published_is_enabled !== true) {
        warnings.push(
          `Member skill "${entry.displayName}" is unpublished or hidden (must be published & visible before publishing this category).`,
        );
      }

      return {
        id: entry.item.id,
        name: entry.displayName,
        ...(entry.displayProficiency ? { proficiencyLabel: entry.displayProficiency } : {}),
        sortOrder: idx,
      };
    });

    if (!draftRevision) {
      return {
        categories: [] as SkillCategoryItem[],
        issues: ['No draft revision exists for this category yet.', ...warnings],
      };
    }

    const parsed = parseSkillCategoryRevisionPayload(draftRevision, {
      itemId: categoryItem.id,
      sortOrder: categoryItem.draft_sort_order ?? categoryItem.published_sort_order ?? 0,
      resolvedSkills,
    });

    const previewCategory: SkillCategoryItem = parsed.validCategory ?? {
      id: categoryItem.id,
      name: parsed.name ?? 'Untitled Draft Category',
      description: parsed.description ?? 'Description not provided yet.',
      sortOrder: categoryItem.draft_sort_order ?? 0,
      skills: resolvedSkills,
    };

    const categoriesForPreview =
      previewCategory.skills.length > 0 ? [previewCategory] : ([] as SkillCategoryItem[]);

    return {
      categories: categoriesForPreview,
      draftTitle: previewCategory.name,
      isEmptyCategory: resolvedSkills.length === 0,
      issues: [...parsed.validationIssues, ...warnings],
    };
  }, [loadState]);

  const previewPortfolio = useMemo(() => {
    if (!previewModel) {
      return null;
    }
    return buildSkillsPreviewPortfolio(previewModel.categories);
  }, [previewModel]);

  useEffect(() => {
    const previousTitle = document.title;
    if (previewModel?.draftTitle) {
      document.title = `Private Category Preview — ${previewModel.draftTitle} | Portfolio Studio`;
    }
    return () => {
      document.title = previousTitle;
    };
  }, [previewModel]);

  return (
    <CmsShell pageTitle="Private Skill Category Preview" sectionBadge="M8.2 · Owner Only">
      <div className="space-y-6">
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
                  Viewing Category Draft Revision r{loadState.bundle.draftRevision.revision_number}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/skills"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-prussian-elevated px-3 py-1.5 text-xs font-semibold text-ink-on-dark no-underline hover:bg-white/10"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Skills Workspace
              </Link>
              {categoryId && (
                <Link
                  to={`/skills/categories/${categoryId}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                >
                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                  Return to Editor
                </Link>
              )}
            </div>
          </div>

          {loadState.phase === 'ready' && loadState.bundle.categoryItem && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <ProjectLifecycleBadges
                  status={classifyContentItem(loadState.bundle.categoryItem)}
                />
              </div>

              <div className="flex items-center gap-2" role="group" aria-label="Preview layout variant">
                <button
                  type="button"
                  onClick={() => setLayoutVariant('three-column')}
                  aria-pressed={layoutVariant === 'three-column'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    layoutVariant === 'three-column'
                      ? 'border-white bg-white text-prussian'
                      : 'border-white/25 bg-prussian-elevated text-ink-on-dark'
                  }`}
                >
                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                  Three-Column Layout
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

        {loadState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary"
          >
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <span>Rendering private skill category preview…</span>
          </div>
        )}

        {loadState.phase === 'not_found' && (
          <section role="alert" className="rounded-xl border border-border-strong bg-surface p-6 text-sm">
            <h1 className="font-display text-lg font-bold text-ink-primary">
              Skill category not found
            </h1>
            <p className="mt-1 text-ink-secondary">
              No category matching <code className="font-mono-tech">{categoryId}</code> was found.
            </p>
          </section>
        )}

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

        {loadState.phase === 'ready' && previewModel && previewModel.issues.length > 0 && (
          <section
            role="status"
            className="rounded-xl border border-amber-700/30 bg-amber-50 p-4 text-xs text-amber-950 space-y-1"
          >
            <p className="inline-flex items-center gap-1.5 font-semibold">
              <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
              Publish-readiness &amp; schema notices for this category draft:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {previewModel.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </section>
        )}

        {loadState.phase === 'ready' && previewPortfolio && (
          <div className="overflow-hidden rounded-xl border border-border-strong shadow-[var(--shadow-plate)]">
            <SkillsSection
              data={previewPortfolio}
              sectionId="skill-category-preview"
              config={{
                key: 'skills',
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
