import { AlertTriangle, CheckCircle2, Edit3, Eye } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { CmsDashboardQueryError } from '../../lib/cmsQueries';
import type { CmsContentRevisionRow } from '../../lib/contentQueries';
import {
  buildSkillDraftVsPublishedComparison,
  parseSkillRevisionPayload,
  type CmsSkillListEntry,
} from '../../lib/skillsManagement';
import { ContentRevisionListLayout } from '../content/ContentRevisionListLayout';

export type SkillRevisionsLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly revisions: readonly CmsContentRevisionRow[] }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export interface SkillRevisionHistoryPanelProps {
  readonly skill: CmsSkillListEntry;
  readonly revisionsState: SkillRevisionsLoadState;
  readonly selectedRevisionId: string | null;
  readonly onSelectRevision: (revisionId: string) => void;
  readonly onRetryRevisions: () => void;
  readonly onClose: () => void;
  readonly currentUser: { readonly id: string; readonly email?: string | null } | null;
}

export function SkillRevisionHistoryPanel({
  skill,
  revisionsState,
  selectedRevisionId,
  onSelectRevision,
  onRetryRevisions,
  onClose,
  currentUser,
}: SkillRevisionHistoryPanelProps) {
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
    if (skill.item.draft_revision_id) {
      const draft = revisions.find((rev) => rev.id === skill.item.draft_revision_id);
      if (draft) {
        return draft;
      }
    }
    return revisions[0];
  }, [revisions, selectedRevisionId, skill.item.draft_revision_id]);

  const activeParsed = useMemo(() => {
    if (!activeRevision) {
      return null;
    }
    const isPublishedPtr = activeRevision.id === skill.item.published_revision_id;
    const sortOrder = isPublishedPtr
      ? skill.item.published_sort_order ?? skill.item.draft_sort_order
      : skill.item.draft_sort_order ?? skill.item.published_sort_order;

    return parseSkillRevisionPayload(activeRevision, {
      itemId: skill.item.id,
      sortOrder,
    });
  }, [activeRevision, skill.item]);

  const comparisonRows = useMemo(() => {
    const draftRev =
      revisions.find((rev) => rev.id === skill.item.draft_revision_id) ?? skill.draftRevision;
    const publishedRev =
      revisions.find((rev) => rev.id === skill.item.published_revision_id) ??
      skill.publishedRevision;

    return buildSkillDraftVsPublishedComparison(skill.item, draftRev, publishedRev);
  }, [revisions, skill]);

  return (
    <ContentRevisionListLayout
      panelHeading="Immutable Skill Revision History"
      title={skill.displayName}
      subtitle={skill.displayProficiency ? `Proficiency: ${skill.displayProficiency}` : null}
      itemStatus={skill.status}
      hasMalformedPayload={
        skill.draftInspection ? skill.draftInspection.validationIssues.length > 0 : false
      }
      draftRevisionId={skill.item.draft_revision_id}
      publishedRevisionId={skill.item.published_revision_id}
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
            to={`/skills/${skill.item.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
          >
            <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
            Edit Draft
          </Link>
          <Link
            to={`/skills/${skill.item.id}/preview`}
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
            {activeParsed.validSkill ? (
              <div className="flex items-center gap-2 rounded-md border border-viridian/30 bg-viridian/10 px-3 py-2 text-xs font-medium text-viridian">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                Passes canonical `@shaijo-portfolio/content-schema` SkillItem validation.
              </div>
            ) : (
              <div
                role="status"
                className="rounded-md border border-amber-700/30 bg-amber-50 p-3 text-xs text-amber-950 space-y-1"
              >
                <p className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  Schema validation warnings on this revision:
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {activeParsed.validationIssues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            <dl className="grid gap-3 sm:grid-cols-2 text-xs">
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Skill Name
                </dt>
                <dd className="mt-0.5 font-semibold text-ink-primary">
                  {activeParsed.name ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Proficiency Label
                </dt>
                <dd className="mt-0.5 text-ink-primary">
                  {activeParsed.proficiencyLabel ?? 'Not specified'}
                </dd>
              </div>
            </dl>
          </div>
        );
      }}
    />
  );
}
