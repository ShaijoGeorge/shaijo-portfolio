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
  parseSkillRevisionPayload,
} from '../lib/skillsManagement';
import { fetchCmsSkillsWorkspace, type CmsSkillsWorkspaceData } from '../lib/skillsQueries';
import { classifyContentItem } from '../lib/statusSummary';

type PreviewLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly workspace: CmsSkillsWorkspaceData }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export function SkillPreviewPage() {
  const { skillId } = useParams<{ skillId: string }>();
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
    if (status !== 'authorized_owner' || !client || !authorizedUserId || !skillId) {
      reqIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++reqIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchCmsSkillsWorkspace(client).then((res) => {
      if (cancelled || reqIdRef.current !== reqId) {
        return;
      }

      if (!res.ok) {
        setLoadState({ phase: 'error', error: res.error });
        if (res.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }

      const found = res.data.skills.find((s) => s.item.id === skillId);
      if (!found) {
        setLoadState({ phase: 'not_found' });
        return;
      }

      setLoadState({ phase: 'ready', workspace: res.data });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, reloadNonce, retryOwnerVerification, skillId, status]);

  const previewData = useMemo(() => {
    if (loadState.phase !== 'ready' || !skillId) {
      return null;
    }

    const entry = loadState.workspace.skills.find((s) => s.item.id === skillId);
    if (!entry) {
      return null;
    }

    const parsed = entry.draftRevision
      ? parseSkillRevisionPayload(entry.draftRevision, {
          itemId: entry.item.id,
          sortOrder: entry.item.draft_sort_order ?? entry.item.published_sort_order ?? 0,
        })
      : null;

    const previewSkill: SkillItem = parsed?.validSkill ?? {
      id: entry.item.id,
      name: parsed?.name ?? entry.displayName,
      ...(parsed?.proficiencyLabel ? { proficiencyLabel: parsed.proficiencyLabel } : {}),
      sortOrder: entry.item.draft_sort_order ?? 0,
    };

    const matchingCats = loadState.workspace.categories.filter((cat) =>
      cat.draftMembers.some((m) => m.skillId === entry.item.id),
    );

    const previewCategories: SkillCategoryItem[] =
      matchingCats.length > 0
        ? matchingCats.map((cat) => ({
            id: cat.item.id,
            name: cat.displayName,
            description:
              cat.displayDescription ?? 'Category draft containing this skill.',
            sortOrder: cat.item.draft_sort_order ?? 0,
            skills: cat.draftMembers.map((member, idx) =>
              member.skillId === entry.item.id
                ? { ...previewSkill, sortOrder: idx }
                : {
                    id: member.skillId,
                    name: member.skillName,
                    ...(member.proficiencyLabel
                      ? { proficiencyLabel: member.proficiencyLabel }
                      : {}),
                    sortOrder: idx,
                  },
            ),
          }))
        : [
            {
              id: 'preview-uncategorized',
              name: 'Unassigned Skill Preview Context',
              description:
                'This skill is not yet assigned to any category draft; shown in standalone preview context.',
              sortOrder: 0,
              skills: [previewSkill],
            },
          ];

    return {
      entry,
      issues: parsed?.validationIssues ?? ['Skill has no draft revision payload yet.'],
      portfolio: buildSkillsPreviewPortfolio(previewCategories),
    };
  }, [loadState, skillId]);

  useEffect(() => {
    const previousTitle = document.title;
    if (previewData) {
      document.title = `Private Skill Preview — ${previewData.entry.displayName} | Portfolio Studio`;
    }
    return () => {
      document.title = previousTitle;
    };
  }, [previewData]);

  return (
    <CmsShell pageTitle="Private Skill Draft Preview" sectionBadge="M8.2 · Owner Only">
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
              {previewData?.entry.draftRevision && (
                <span className="font-mono-tech text-xs text-ink-on-dark-muted">
                  Viewing Skill Draft Revision r{previewData.entry.draftRevision.revision_number}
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
              {skillId && (
                <Link
                  to={`/skills/${skillId}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                >
                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                  Return to Editor
                </Link>
              )}
            </div>
          </div>

          {previewData && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <ProjectLifecycleBadges status={classifyContentItem(previewData.entry.item)} />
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
            <span>Rendering private skill draft preview…</span>
          </div>
        )}

        {loadState.phase === 'not_found' && (
          <section role="alert" className="rounded-xl border border-border-strong bg-surface p-6 text-sm">
            <h1 className="font-display text-lg font-bold text-ink-primary">Skill not found</h1>
            <p className="mt-1 text-ink-secondary">
              No skill record matching <code className="font-mono-tech">{skillId}</code> was found.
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

        {loadState.phase === 'ready' && previewData && previewData.issues.length > 0 && (
          <section
            role="status"
            className="rounded-xl border border-amber-700/30 bg-amber-50 p-4 text-xs text-amber-950 space-y-1"
          >
            <p className="inline-flex items-center gap-1.5 font-semibold">
              <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
              Draft has incomplete or invalid schema fields (previewing with safe fallbacks):
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {previewData.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </section>
        )}

        {loadState.phase === 'ready' && previewData && (
          <div className="overflow-hidden rounded-xl border border-border-strong shadow-[var(--shadow-plate)]">
            <SkillsSection
              data={previewData.portfolio}
              sectionId="skill-preview"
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
