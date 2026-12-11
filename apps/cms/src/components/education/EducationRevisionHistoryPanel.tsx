import { AlertTriangle, CheckCircle2, Edit3, Eye } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { CmsDashboardQueryError } from '../../lib/cmsQueries';
import type { CmsContentRevisionRow } from '../../lib/contentQueries';
import {
  buildEducationDraftVsPublishedComparison,
  parseEducationRevisionPayload,
  type CmsEducationListEntry,
} from '../../lib/educationManagement';
import { ContentRevisionListLayout } from '../content/ContentRevisionListLayout';

export type EducationRevisionsLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly revisions: readonly CmsContentRevisionRow[] }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export interface EducationRevisionHistoryPanelProps {
  readonly education: CmsEducationListEntry;
  readonly revisionsState: EducationRevisionsLoadState;
  readonly selectedRevisionId: string | null;
  readonly onSelectRevision: (revisionId: string) => void;
  readonly onRetryRevisions: () => void;
  readonly onClose: () => void;
  readonly currentUser: { readonly id: string; readonly email?: string | null } | null;
}

export function EducationRevisionHistoryPanel({
  education,
  revisionsState,
  selectedRevisionId,
  onSelectRevision,
  onRetryRevisions,
  onClose,
  currentUser,
}: EducationRevisionHistoryPanelProps) {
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
    if (education.item.draft_revision_id) {
      const draft = revisions.find((rev) => rev.id === education.item.draft_revision_id);
      if (draft) {
        return draft;
      }
    }
    return revisions[0];
  }, [education.item.draft_revision_id, revisions, selectedRevisionId]);

  const activeParsed = useMemo(() => {
    if (!activeRevision) {
      return null;
    }
    const isPublishedPtr = activeRevision.id === education.item.published_revision_id;
    const sortOrderForValidation = isPublishedPtr
      ? education.item.published_sort_order ?? education.item.draft_sort_order
      : education.item.draft_sort_order ?? education.item.published_sort_order;

    return parseEducationRevisionPayload(activeRevision, {
      itemId: education.item.id,
      sortOrder: sortOrderForValidation,
    });
  }, [activeRevision, education.item]);

  const comparisonRows = useMemo(() => {
    const draftRev =
      revisions.find((rev) => rev.id === education.item.draft_revision_id) ??
      education.draftRevision;
    const publishedRev =
      revisions.find((rev) => rev.id === education.item.published_revision_id) ??
      education.publishedRevision;

    return buildEducationDraftVsPublishedComparison(
      education.item,
      draftRev,
      publishedRev,
    );
  }, [education, revisions]);

  return (
    <ContentRevisionListLayout
      panelHeading="Immutable Education Revision History"
      title={education.displayDegree}
      subtitle={
        [education.displayInstitution, education.displayPeriodLabel]
          .filter(Boolean)
          .join(' · ') || null
      }
      itemStatus={education.status}
      hasMalformedPayload={
        education.draftInspection
          ? education.draftInspection.validationIssues.length > 0
          : false
      }
      draftRevisionId={education.item.draft_revision_id}
      publishedRevisionId={education.item.published_revision_id}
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
            to={`/education/${education.item.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
          >
            <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
            Edit Draft
          </Link>
          <Link
            to={`/education/${education.item.id}/preview`}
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
            {activeParsed.validEducation ? (
              <div className="flex items-center gap-2 rounded-md border border-viridian/30 bg-viridian/10 px-3 py-2 text-xs font-medium text-viridian">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                Passes canonical `@shaijo-portfolio/content-schema` Education validation.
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
                  Degree / Qualification
                </dt>
                <dd className="mt-0.5 font-semibold text-ink-primary">
                  {activeParsed.degree ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Institution
                </dt>
                <dd className="mt-0.5 text-ink-primary">{activeParsed.institution ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Field of Study
                </dt>
                <dd className="mt-0.5 text-ink-primary">
                  {activeParsed.fieldOfStudy ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Location
                </dt>
                <dd className="mt-0.5 text-ink-primary">{activeParsed.location ?? '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Display Period &amp; Dates
                </dt>
                <dd className="mt-0.5 text-ink-primary">
                  {activeParsed.periodLabel ?? '—'}
                  {(activeParsed.startDate || activeParsed.endDate) && (
                    <span className="ml-1.5 font-mono-tech text-[11px] text-ink-tertiary">
                      ({activeParsed.startDate ?? '?'} → {activeParsed.endDate ?? '?'})
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            {activeParsed.details && (
              <div className="space-y-1 text-xs">
                <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">Details</p>
                <p className="leading-relaxed text-ink-primary">{activeParsed.details}</p>
              </div>
            )}
          </div>
        );
      }}
    />
  );
}
