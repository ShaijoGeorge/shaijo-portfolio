import { isSafeUrl } from '@shaijo-portfolio/content-schema';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  GitCompare,
  History,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { CmsDashboardQueryError } from '../../lib/cmsQueries';
import {
  buildDraftVsPublishedComparison,
  formatRevisionAuthor,
  parseProjectRevisionPayload,
  type CmsProjectListEntry,
  type CmsProjectRevisionRow,
} from '../../lib/projectManagement';
import { formatActivityTimestamp } from '../../lib/statusSummary';
import { ProjectLifecycleBadges, RevisionPointerBadges } from './ProjectStatusBadge';

export type ProjectRevisionsLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly revisions: readonly CmsProjectRevisionRow[] }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export interface ProjectRevisionHistoryPanelProps {
  readonly project: CmsProjectListEntry;
  readonly revisionsState: ProjectRevisionsLoadState;
  readonly selectedRevisionId: string | null;
  readonly onSelectRevision: (revisionId: string) => void;
  readonly onRetryRevisions: () => void;
  readonly onClose: () => void;
  readonly currentUser: { readonly id: string; readonly email?: string | null } | null;
}

export function ProjectRevisionHistoryPanel({
  project,
  revisionsState,
  selectedRevisionId,
  onSelectRevision,
  onRetryRevisions,
  onClose,
  currentUser,
}: ProjectRevisionHistoryPanelProps) {
  const [showRawJson, setShowRawJson] = useState(false);

  const revisions =
    revisionsState.phase === 'ready' ? revisionsState.revisions : [];

  const activeRevision = useMemo(() => {
    if (revisions.length === 0) {
      return null;
    }
    if (selectedRevisionId) {
      const explicitMatch = revisions.find((rev) => rev.id === selectedRevisionId);
      if (explicitMatch) {
        return explicitMatch;
      }
    }
    if (project.item.draft_revision_id) {
      const draftMatch = revisions.find((rev) => rev.id === project.item.draft_revision_id);
      if (draftMatch) {
        return draftMatch;
      }
    }
    return revisions[0];
  }, [project.item.draft_revision_id, revisions, selectedRevisionId]);

  const activeParsed = useMemo(() => {
    if (!activeRevision) {
      return null;
    }
    const isDraftPtr = activeRevision.id === project.item.draft_revision_id;
    const isPublishedPtr = activeRevision.id === project.item.published_revision_id;
    const slugForValidation = isPublishedPtr
      ? project.item.published_slug ?? project.item.draft_slug
      : isDraftPtr
        ? project.item.draft_slug ?? project.item.published_slug
        : project.item.draft_slug ?? project.item.published_slug;
    const sortOrderForValidation = isPublishedPtr
      ? project.item.published_sort_order ?? project.item.draft_sort_order
      : project.item.draft_sort_order ?? project.item.published_sort_order;

    return parseProjectRevisionPayload(activeRevision, {
      itemId: project.item.id,
      slug: slugForValidation,
      sortOrder: sortOrderForValidation,
    });
  }, [activeRevision, project.item]);

  const draftRevInHistory = useMemo(
    () =>
      revisions.find((rev) => rev.id === project.item.draft_revision_id) ??
      project.draftRevision,
    [project.draftRevision, project.item.draft_revision_id, revisions],
  );

  const publishedRevInHistory = useMemo(
    () =>
      revisions.find((rev) => rev.id === project.item.published_revision_id) ??
      project.publishedRevision,
    [project.item.published_revision_id, project.publishedRevision, revisions],
  );

  const comparisonRows = useMemo(() => {
    if (!publishedRevInHistory && !draftRevInHistory) {
      return [];
    }
    return buildDraftVsPublishedComparison(
      project.item,
      draftRevInHistory,
      publishedRevInHistory,
    );
  }, [draftRevInHistory, project.item, publishedRevInHistory]);

  return (
    <section
      aria-labelledby="revision-history-heading"
      className="overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[var(--shadow-plate)]"
    >
      {/* Panel Header */}
      <div className="bg-prussian px-5 py-5 text-ink-on-dark drafting-grid-dark sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
              <History aria-hidden="true" className="h-4 w-4" />
              Read-Only Revision History
            </p>
            <h2
              id="revision-history-heading"
              className="mt-1.5 font-display text-xl font-bold break-words sm:text-2xl"
            >
              {project.displayTitle}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-tech text-xs text-ink-on-dark-muted">
              <span>Item ID: {project.item.id}</span>
              <span>Draft slug: {project.item.draft_slug ?? '—'}</span>
              <span>Published slug: {project.item.published_slug ?? 'Not published'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={`/projects/${project.item.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
            >
              <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
              Edit draft
            </Link>
            <Link
              to={`/projects/${project.item.id}/preview`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-prussian-elevated px-3 py-1.5 text-xs font-semibold text-ink-on-dark no-underline hover:bg-white/10"
            >
              <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian-light" />
              Preview
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close revision history"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/25 bg-prussian-elevated px-3 py-1.5 text-xs font-semibold text-ink-on-dark transition-colors hover:bg-white/10 motion-reduce:transition-none"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
              Close history
            </button>
          </div>
        </div>

        <div className="mt-3">
          <ProjectLifecycleBadges status={project.status} />
        </div>
      </div>

      <div className="space-y-6 p-5 sm:p-6">
        {/* Loading state */}
        {revisionsState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-lg border border-border-light bg-paper px-4 py-6 text-sm text-ink-secondary"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-accent motion-reduce:animate-none" />
            <span>Loading immutable revision history for {project.displayTitle}…</span>
          </div>
        )}

        {/* Error state */}
        {revisionsState.phase === 'error' && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold">Unable to load project revision history</p>
                <p>{revisionsState.error.message}</p>
              </div>
              <button
                type="button"
                onClick={onRetryRevisions}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Retry revisions
              </button>
            </div>
          </div>
        )}

        {/* Empty history */}
        {revisionsState.phase === 'ready' && revisions.length === 0 && (
          <div className="rounded-lg border border-border-light bg-paper p-5 text-sm text-ink-secondary">
            <p className="font-semibold text-ink-primary">No saved revisions found</p>
            <p className="mt-1">
              This project item does not currently have any rows recorded in{' '}
              <code className="font-mono-tech text-xs">content_revisions</code>.
            </p>
          </div>
        )}

        {/* Populated Revision Browser + Inspector */}
        {revisionsState.phase === 'ready' && revisions.length > 0 && activeRevision && activeParsed && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Revision selector column */}
              <div className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono-tech text-xs uppercase tracking-[0.12em] text-ink-tertiary">
                    Recorded Revisions ({revisions.length})
                  </h3>
                  <span className="font-mono-tech text-[11px] text-ink-tertiary">
                    Newest first
                  </span>
                </div>

                <ul className="space-y-2.5" aria-label="Project revisions list">
                  {revisions.map((rev) => {
                    const isDraftPointer = rev.id === project.item.draft_revision_id;
                    const isPublishedPointer = rev.id === project.item.published_revision_id;
                    const isSelected = rev.id === activeRevision.id;
                    const parsedRow = parseProjectRevisionPayload(rev, {
                      itemId: project.item.id,
                      slug: project.displaySlug || null,
                      sortOrder: project.effectiveSortOrder,
                    });

                    return (
                      <li key={rev.id}>
                        <button
                          type="button"
                          onClick={() => onSelectRevision(rev.id)}
                          aria-pressed={isSelected}
                          className={`w-full rounded-lg border p-3.5 text-left transition-colors motion-reduce:transition-none ${
                            isSelected
                              ? 'border-accent bg-accent/5 ring-1 ring-accent'
                              : 'border-border-light bg-paper hover:border-border-strong hover:bg-surface'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono-tech text-sm font-semibold text-ink-primary">
                              Revision #{rev.revision_number}
                            </span>
                            <RevisionPointerBadges
                              isDraftPointer={isDraftPointer}
                              isPublishedPointer={isPublishedPointer}
                            />
                          </div>

                          <p className="mt-1.5 text-sm font-medium text-ink-primary break-words">
                            {parsedRow.title ?? '(Title missing in revision payload)'}
                          </p>

                          <div className="mt-2 space-y-1 text-xs text-ink-secondary">
                            <p className="flex items-center gap-1.5">
                              <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" />
                              <span>{formatActivityTimestamp(rev.created_at)}</span>
                            </p>
                            <p className="font-mono-tech text-[11px] text-ink-tertiary break-all">
                              Author: {formatRevisionAuthor(rev.created_by, currentUser)}
                            </p>
                            <p className="font-mono-tech text-[11px] text-ink-tertiary break-all">
                              ID: {rev.id}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Selected revision read-only inspector */}
              <div className="space-y-4 lg:col-span-7">
                <div className="rounded-lg border border-border-light bg-paper p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-light pb-4">
                    <div>
                      <p className="font-mono-tech text-xs uppercase tracking-[0.12em] text-ink-tertiary">
                        Selected Revision Payload (Read-Only)
                      </p>
                      <h3 className="mt-1 font-display text-lg font-bold text-ink-primary">
                        Revision #{activeRevision.revision_number} Snapshot
                      </h3>
                      <p className="mt-1 font-mono-tech text-xs text-ink-secondary">
                        Created {formatActivityTimestamp(activeRevision.created_at)} · Schema v
                        {activeRevision.schema_version} ·{' '}
                        {formatRevisionAuthor(activeRevision.created_by, currentUser)}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <RevisionPointerBadges
                        isDraftPointer={activeRevision.id === project.item.draft_revision_id}
                        isPublishedPointer={activeRevision.id === project.item.published_revision_id}
                      />
                      <button
                        type="button"
                        onClick={() => setShowRawJson((prev) => !prev)}
                        className="font-mono-tech text-xs font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
                      >
                        {showRawJson ? 'Hide raw JSONB' : 'View raw JSONB'}
                      </button>
                    </div>
                  </div>

                  {/* Validation / Malformed Payload Notice */}
                  {activeParsed.validationIssues.length > 0 && (
                    <div
                      role="status"
                      className="mt-4 rounded-lg border border-amber-700/30 bg-amber-50 p-3.5 text-xs text-amber-950"
                    >
                      <p className="inline-flex items-center gap-1.5 font-semibold">
                        <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {activeParsed.isMalformedJson
                          ? 'Malformed revision payload — displaying raw JSON safely.'
                          : 'This historical revision does not satisfy every current ProjectItem schema rule:'}
                      </p>
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                        {activeParsed.validationIssues.slice(0, 6).map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeParsed.validProject && (
                    <div className="mt-4 flex items-center gap-2 font-mono-tech text-xs text-viridian">
                      <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                      <span>Matches shared @shaijo-portfolio/content-schema ProjectItem contract</span>
                    </div>
                  )}

                  {/* Structured Read-Only Fields */}
                  {!activeParsed.isMalformedJson && (
                    <div className="mt-4 space-y-4 text-sm">
                      <dl className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <dt className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Title
                          </dt>
                          <dd className="mt-0.5 font-semibold text-ink-primary break-words">
                            {activeParsed.title ?? '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Category &amp; Type
                          </dt>
                          <dd className="mt-0.5 text-ink-primary">
                            {activeParsed.category ?? '—'}
                            {activeParsed.projectType ? ` · ${activeParsed.projectType}` : ''}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Subtitle
                          </dt>
                          <dd className="mt-0.5 text-ink-secondary break-words">
                            {activeParsed.subtitle ?? '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Featured Plate
                          </dt>
                          <dd className="mt-0.5 text-ink-primary">
                            {activeParsed.featured === true
                              ? 'Yes (Featured)'
                              : activeParsed.featured === false
                                ? 'No (Catalogue)'
                                : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Role &amp; Period
                          </dt>
                          <dd className="mt-0.5 text-ink-primary break-words">
                            {[activeParsed.role, activeParsed.periodLabel]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </dd>
                        </div>
                      </dl>

                      <div>
                        <h4 className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                          Summary
                        </h4>
                        <p className="mt-1 leading-relaxed text-ink-secondary break-words">
                          {activeParsed.summary ?? '—'}
                        </p>
                      </div>

                      {activeParsed.stack.length > 0 && (
                        <div>
                          <h4 className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Stack Labels ({activeParsed.stack.length})
                          </h4>
                          <ul className="mt-1.5 flex flex-wrap gap-1.5">
                            {activeParsed.stack.map((tech) => (
                              <li
                                key={tech}
                                className="rounded-md border border-border-light bg-surface px-2.5 py-0.5 font-mono-tech text-xs text-ink-primary"
                              >
                                {tech}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeParsed.architectureHighlights.length > 0 && (
                        <div>
                          <h4 className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Architecture Highlights
                          </h4>
                          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-secondary">
                            {activeParsed.architectureHighlights.map((highlight) => (
                              <li key={highlight} className="break-words">
                                {highlight}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(activeParsed.caseStudyProblem ||
                        activeParsed.caseStudySolution ||
                        activeParsed.caseStudyMechanisms.length > 0) && (
                        <div className="space-y-2.5 rounded-lg border border-border-light bg-surface p-3.5">
                          <h4 className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                            Case Study Narrative
                          </h4>
                          {activeParsed.caseStudyProblem && (
                            <div>
                              <span className="font-semibold text-ink-primary">Problem: </span>
                              <span className="text-ink-secondary break-words">
                                {activeParsed.caseStudyProblem}
                              </span>
                            </div>
                          )}
                          {activeParsed.caseStudySolution && (
                            <div>
                              <span className="font-semibold text-ink-primary">Solution: </span>
                              <span className="text-ink-secondary break-words">
                                {activeParsed.caseStudySolution}
                              </span>
                            </div>
                          )}
                          {activeParsed.caseStudyMechanisms.length > 0 && (
                            <ul className="space-y-1 border-t border-border-light pt-2 text-xs text-ink-secondary">
                              {activeParsed.caseStudyMechanisms.map((mech) => (
                                <li key={`${mech.label}-${mech.detail}`} className="break-words">
                                  <strong className="text-ink-primary">{mech.label}:</strong>{' '}
                                  {mech.detail}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      {(activeParsed.repositoryUrl ||
                        activeParsed.liveUrl ||
                        activeParsed.diagramKey ||
                        activeParsed.coverMediaUrl) && (
                        <dl className="grid gap-2.5 border-t border-border-light pt-3 text-xs sm:grid-cols-2">
                          {activeParsed.repositoryUrl && (
                            <div>
                              <dt className="font-mono-tech uppercase text-ink-tertiary">
                                Repository URL
                              </dt>
                              <dd className="mt-0.5 break-all">
                                {isSafeUrl(activeParsed.repositoryUrl) ? (
                                  <a
                                    href={activeParsed.repositoryUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-accent underline underline-offset-2"
                                  >
                                    {activeParsed.repositoryUrl}
                                    <ExternalLink aria-hidden="true" className="h-3 w-3" />
                                  </a>
                                ) : (
                                  <span className="text-ink-secondary">
                                    {activeParsed.repositoryUrl} (unsafe URL suppressed)
                                  </span>
                                )}
                              </dd>
                            </div>
                          )}
                          {activeParsed.liveUrl && (
                            <div>
                              <dt className="font-mono-tech uppercase text-ink-tertiary">
                                Live URL
                              </dt>
                              <dd className="mt-0.5 break-all">
                                {isSafeUrl(activeParsed.liveUrl) ? (
                                  <a
                                    href={activeParsed.liveUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-accent underline underline-offset-2"
                                  >
                                    {activeParsed.liveUrl}
                                    <ExternalLink aria-hidden="true" className="h-3 w-3" />
                                  </a>
                                ) : (
                                  <span className="text-ink-secondary">
                                    {activeParsed.liveUrl} (unsafe URL suppressed)
                                  </span>
                                )}
                              </dd>
                            </div>
                          )}
                          {activeParsed.diagramKey && (
                            <div>
                              <dt className="font-mono-tech uppercase text-ink-tertiary">
                                Diagram Key
                              </dt>
                              <dd className="mt-0.5 font-mono-tech text-ink-primary">
                                {activeParsed.diagramKey}
                              </dd>
                            </div>
                          )}
                          {activeParsed.coverMediaUrl && (
                            <div>
                              <dt className="font-mono-tech uppercase text-ink-tertiary">
                                Cover Media Path
                              </dt>
                              <dd className="mt-0.5 font-mono-tech text-ink-primary break-all">
                                {activeParsed.coverMediaUrl}
                              </dd>
                            </div>
                          )}
                        </dl>
                      )}
                    </div>
                  )}

                  {(showRawJson || activeParsed.isMalformedJson) && (
                    <div className="mt-4">
                      <h4 className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                        Raw Revision JSONB Payload
                      </h4>
                      <pre className="mt-1.5 max-h-72 overflow-auto rounded-lg border border-border-light bg-surface p-3 font-mono-tech text-xs text-ink-primary">
                        {activeParsed.rawPayloadJson}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Read-only Draft vs Published Comparison */}
            {comparisonRows.length > 0 && (
              <div className="rounded-lg border border-border-light bg-paper p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.12em] text-ink-tertiary">
                    <GitCompare aria-hidden="true" className="h-4 w-4 text-accent" />
                    Current Draft vs Published Pointer Comparison
                  </h3>
                  <span className="font-mono-tech text-[11px] text-ink-tertiary">
                    Read-only field comparison
                  </span>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border-strong text-ink-tertiary font-mono-tech uppercase">
                        <th className="py-2 pr-3 font-semibold">Field</th>
                        <th className="py-2 pr-3 font-semibold">Published</th>
                        <th className="py-2 pr-3 font-semibold">Draft</th>
                        <th className="py-2 font-semibold">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-light">
                      {comparisonRows.map((row) => (
                        <tr key={row.label} className={row.isDifferent ? 'bg-amber-50/50' : ''}>
                          <td className="py-2 pr-3 font-semibold text-ink-primary whitespace-nowrap">
                            {row.label}
                          </td>
                          <td className="py-2 pr-3 text-ink-secondary break-words max-w-xs">
                            {row.publishedValue}
                          </td>
                          <td className="py-2 pr-3 text-ink-secondary break-words max-w-xs">
                            {row.draftValue}
                          </td>
                          <td className="py-2 whitespace-nowrap font-mono-tech">
                            {row.isDifferent ? (
                              <span className="text-amber-900 font-semibold">Differs</span>
                            ) : (
                              <span className="text-viridian">In sync</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
