import { AlertTriangle, CheckCircle2, Edit3, Eye } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { CmsDashboardQueryError } from '../../lib/cmsQueries';
import type { CmsContentRevisionRow } from '../../lib/contentQueries';
import {
  buildExperienceDraftVsPublishedComparison,
  parseExperienceRevisionPayload,
  type CmsExperienceListEntry,
} from '../../lib/experienceManagement';
import { ContentRevisionListLayout } from '../content/ContentRevisionListLayout';

export type ExperienceRevisionsLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly revisions: readonly CmsContentRevisionRow[] }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export interface ExperienceRevisionHistoryPanelProps {
  readonly experience: CmsExperienceListEntry;
  readonly revisionsState: ExperienceRevisionsLoadState;
  readonly selectedRevisionId: string | null;
  readonly onSelectRevision: (revisionId: string) => void;
  readonly onRetryRevisions: () => void;
  readonly onClose: () => void;
  readonly currentUser: { readonly id: string; readonly email?: string | null } | null;
}

export function ExperienceRevisionHistoryPanel({
  experience,
  revisionsState,
  selectedRevisionId,
  onSelectRevision,
  onRetryRevisions,
  onClose,
  currentUser,
}: ExperienceRevisionHistoryPanelProps) {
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
    if (experience.item.draft_revision_id) {
      const draft = revisions.find((rev) => rev.id === experience.item.draft_revision_id);
      if (draft) {
        return draft;
      }
    }
    return revisions[0];
  }, [experience.item.draft_revision_id, revisions, selectedRevisionId]);

  const activeParsed = useMemo(() => {
    if (!activeRevision) {
      return null;
    }
    const isPublishedPtr = activeRevision.id === experience.item.published_revision_id;
    const sortOrderForValidation = isPublishedPtr
      ? experience.item.published_sort_order ?? experience.item.draft_sort_order
      : experience.item.draft_sort_order ?? experience.item.published_sort_order;

    return parseExperienceRevisionPayload(activeRevision, {
      itemId: experience.item.id,
      sortOrder: sortOrderForValidation,
    });
  }, [activeRevision, experience.item]);

  const comparisonRows = useMemo(() => {
    const draftRev =
      revisions.find((rev) => rev.id === experience.item.draft_revision_id) ??
      experience.draftRevision;
    const publishedRev =
      revisions.find((rev) => rev.id === experience.item.published_revision_id) ??
      experience.publishedRevision;

    return buildExperienceDraftVsPublishedComparison(
      experience.item,
      draftRev,
      publishedRev,
    );
  }, [experience, revisions]);

  return (
    <ContentRevisionListLayout
      panelHeading="Immutable Experience Revision History"
      title={experience.displayRoleTitle}
      subtitle={
        experience.displayCompany
          ? `${experience.displayCompany} · ${experience.displayPeriodLabel ?? 'No period'}`
          : experience.displayPeriodLabel
      }
      itemStatus={experience.status}
      hasMalformedPayload={
        experience.draftInspection
          ? experience.draftInspection.validationIssues.length > 0
          : false
      }
      draftRevisionId={experience.item.draft_revision_id}
      publishedRevisionId={experience.item.published_revision_id}
      revisionsPhase={revisionsState.phase}
      revisionsError={
        revisionsState.phase === 'error' ? revisionsState.error : undefined
      }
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
            to={`/experience/${experience.item.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
          >
            <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
            Edit Draft
          </Link>
          <Link
            to={`/experience/${experience.item.id}/preview`}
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
            {activeParsed.validExperience ? (
              <div className="flex items-center gap-2 rounded-md border border-viridian/30 bg-viridian/10 px-3 py-2 text-xs font-medium text-viridian">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                Passes canonical `@shaijo-portfolio/content-schema` Experience validation.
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
                  Role Title
                </dt>
                <dd className="mt-0.5 font-semibold text-ink-primary">
                  {activeParsed.roleTitle ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Company &amp; Type
                </dt>
                <dd className="mt-0.5 text-ink-primary">
                  {[activeParsed.company, activeParsed.employmentType]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Location
                </dt>
                <dd className="mt-0.5 text-ink-primary">{activeParsed.location ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Period &amp; Dates
                </dt>
                <dd className="mt-0.5 text-ink-primary">
                  {activeParsed.periodLabel ?? '—'}
                  {(activeParsed.startDate || activeParsed.endDate || activeParsed.isCurrent) && (
                    <span className="ml-1.5 font-mono-tech text-[11px] text-ink-tertiary">
                      ({activeParsed.startDate ?? '?'} →{' '}
                      {activeParsed.isCurrent ? 'Current' : activeParsed.endDate ?? '?'})
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="space-y-1 text-xs">
              <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">Summary</p>
              <p className="leading-relaxed text-ink-primary">{activeParsed.summary ?? '—'}</p>
            </div>

            {activeParsed.highlights.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Highlights ({activeParsed.highlights.length})
                </p>
                <ul className="list-disc pl-5 space-y-1 text-ink-secondary">
                  {activeParsed.highlights.map((hl) => (
                    <li key={hl}>{hl}</li>
                  ))}
                </ul>
              </div>
            )}

            {activeParsed.stack.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">Stack</p>
                <div className="flex flex-wrap gap-1.5">
                  {activeParsed.stack.map((tech) => (
                    <span
                      key={tech}
                      className="rounded border border-border-light bg-surface px-2 py-0.5 font-mono-tech text-[11px] text-ink-primary"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      }}
    />
  );
}
