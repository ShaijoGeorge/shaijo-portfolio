import { AlertTriangle, CheckCircle2, Edit3, Eye } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { CmsDashboardQueryError } from '../../lib/cmsQueries';
import type { CmsContentRevisionRow } from '../../lib/contentQueries';
import {
  buildSkillCategoryDraftVsPublishedComparison,
  parseSkillCategoryRevisionPayload,
  type CmsSkillCategoryListEntry,
  type CmsSkillCategoryMemberSummary,
} from '../../lib/skillsManagement';
import { ContentRevisionListLayout } from '../content/ContentRevisionListLayout';

export type SkillCategoryRevisionsLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly revisions: readonly CmsContentRevisionRow[];
      readonly revisionMembershipsByRevId: ReadonlyMap<
        string,
        readonly CmsSkillCategoryMemberSummary[]
      >;
    }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export interface SkillCategoryRevisionHistoryPanelProps {
  readonly category: CmsSkillCategoryListEntry;
  readonly revisionsState: SkillCategoryRevisionsLoadState;
  readonly selectedRevisionId: string | null;
  readonly onSelectRevision: (revisionId: string) => void;
  readonly onRetryRevisions: () => void;
  readonly onClose: () => void;
  readonly currentUser: { readonly id: string; readonly email?: string | null } | null;
}

export function SkillCategoryRevisionHistoryPanel({
  category,
  revisionsState,
  selectedRevisionId,
  onSelectRevision,
  onRetryRevisions,
  onClose,
  currentUser,
}: SkillCategoryRevisionHistoryPanelProps) {
  const revisions = revisionsState.phase === 'ready' ? revisionsState.revisions : [];

  const activeRevision = useMemo(() => {
    if (revisions.length === 0) {
      return null;
    }
    if (selectedRevisionId) {
      const explicit = revisions.find((rev) => rev.id === selectedRevisionId);
      if (explicit) {
        return explicit;
      }
    }
    if (category.item.draft_revision_id) {
      const draft = revisions.find((rev) => rev.id === category.item.draft_revision_id);
      if (draft) {
        return draft;
      }
    }
    return revisions[0];
  }, [category.item.draft_revision_id, revisions, selectedRevisionId]);

  const activeMembers = useMemo<readonly CmsSkillCategoryMemberSummary[]>(() => {
    if (!activeRevision || revisionsState.phase !== 'ready') {
      return [];
    }
    return revisionsState.revisionMembershipsByRevId.get(activeRevision.id) ?? [];
  }, [activeRevision, revisionsState]);

  const activeParsed = useMemo(() => {
    if (!activeRevision) {
      return null;
    }
    const isPublishedPtr = activeRevision.id === category.item.published_revision_id;
    const sortOrder = isPublishedPtr
      ? category.item.published_sort_order ?? category.item.draft_sort_order
      : category.item.draft_sort_order ?? category.item.published_sort_order;

    return parseSkillCategoryRevisionPayload(activeRevision, {
      itemId: category.item.id,
      sortOrder,
      resolvedSkills: activeMembers.map((member, idx) => ({
        id: member.skillId,
        name: member.skillName,
        ...(member.proficiencyLabel ? { proficiencyLabel: member.proficiencyLabel } : {}),
        sortOrder: idx,
      })),
    });
  }, [activeMembers, activeRevision, category.item]);

  const comparisonRows = useMemo(() => {
    const draftRev =
      revisions.find((rev) => rev.id === category.item.draft_revision_id) ??
      category.draftRevision;
    const publishedRev =
      revisions.find((rev) => rev.id === category.item.published_revision_id) ??
      category.publishedRevision;

    const draftMembersForRev =
      revisionsState.phase === 'ready' && draftRev
        ? revisionsState.revisionMembershipsByRevId.get(draftRev.id) ?? category.draftMembers
        : category.draftMembers;
    const pubMembersForRev =
      revisionsState.phase === 'ready' && publishedRev
        ? revisionsState.revisionMembershipsByRevId.get(publishedRev.id) ??
          category.publishedMembers
        : category.publishedMembers;

    return buildSkillCategoryDraftVsPublishedComparison({
      item: category.item,
      draftRevision: draftRev,
      publishedRevision: publishedRev,
      draftSkillNames: draftMembersForRev.map((m) => m.skillName),
      publishedSkillNames: pubMembersForRev.map((m) => m.skillName),
    });
  }, [category, revisions, revisionsState]);

  return (
    <ContentRevisionListLayout
      panelHeading="Immutable Skill Category Revision History"
      title={category.displayName}
      subtitle={`${category.draftMembers.length} draft skill(s) · ${category.publishedMembers.length} published skill(s)`}
      itemStatus={category.status}
      hasMalformedPayload={
        category.draftInspection ? category.draftInspection.validationIssues.length > 0 : false
      }
      draftRevisionId={category.item.draft_revision_id}
      publishedRevisionId={category.item.published_revision_id}
      revisionsPhase={revisionsState.phase}
      revisionsError={revisionsState.phase === 'error' ? revisionsState.error : undefined}
      revisions={revisions}
      selectedRevisionId={selectedRevisionId}
      activeRevision={activeRevision}
      activeRawPayloadJson={activeParsed?.rawPayloadJson ?? 'null'}
      comparisonRows={comparisonRows}
      onSelectRevision={onSelectRevision}
      onRetryRevisions={onRetryRevisions}
      onClose={onClose}
      currentUser={currentUser}
      headerActions={
        <>
          <Link
            to={`/skills/categories/${category.item.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
          >
            <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
            Edit Draft
          </Link>
          <Link
            to={`/skills/categories/${category.item.id}/preview`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
          >
            <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian" />
            Preview Draft
          </Link>
        </>
      }
      renderRevisionDetails={() => {
        if (!activeParsed) {
          return null;
        }
        return (
          <div className="space-y-4">
            {activeParsed.validCategory ? (
              <div className="flex items-center gap-2 rounded-md border border-viridian/30 bg-viridian/10 px-3 py-2 text-xs font-medium text-viridian">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                Passes canonical `@shaijo-portfolio/content-schema` SkillCategoryItem validation.
              </div>
            ) : (
              <div
                role="status"
                className="rounded-md border border-amber-700/30 bg-amber-50 p-3 text-xs text-amber-950 space-y-1"
              >
                <p className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  Schema / membership notes for this revision:
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {activeParsed.validationIssues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            <dl className="grid gap-3 text-xs">
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Category Name
                </dt>
                <dd className="mt-0.5 font-semibold text-ink-primary">
                  {activeParsed.name ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Description
                </dt>
                <dd className="mt-0.5 leading-relaxed text-ink-primary">
                  {activeParsed.description ?? '—'}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 text-xs">
              <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                Revision Membership Snapshot ({activeMembers.length} ordered skill
                {activeMembers.length === 1 ? '' : 's'})
              </p>
              {activeMembers.length === 0 ? (
                <p className="rounded border border-border-light bg-paper px-3 py-2 text-ink-secondary">
                  No skills recorded for this historical revision.
                </p>
              ) : (
                <ol className="space-y-1.5">
                  {activeMembers.map((member, index) => (
                    <li
                      key={`${member.skillId}-${index}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-border-light bg-paper px-3 py-1.5"
                    >
                      <span className="font-medium text-ink-primary">
                        {index + 1}. {member.skillName}
                        {member.proficiencyLabel && (
                          <span className="ml-1.5 font-mono-tech text-[11px] text-ink-tertiary">
                            ({member.proficiencyLabel})
                          </span>
                        )}
                      </span>
                      {!member.isPublishedAndEnabled && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 font-mono-tech text-[10px] font-medium text-amber-900">
                          {member.isArchived ? 'Archived' : 'Unpublished / Hidden'}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        );
      }}
    />
  );
}
