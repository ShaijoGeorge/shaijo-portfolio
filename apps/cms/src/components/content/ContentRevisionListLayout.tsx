import {
  AlertTriangle,
  Clock,
  GitCompare,
  History,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { CmsDashboardQueryError } from '../../lib/cmsQueries';
import type { CmsContentRevisionRow } from '../../lib/contentQueries';
import { formatRevisionAuthor } from '../../lib/projectManagement';
import { formatActivityTimestamp, type ClassifiedContentItem } from '../../lib/statusSummary';
import {
  ProjectLifecycleBadges,
  RevisionPointerBadges,
} from '../projects/ProjectStatusBadge';

export interface RevisionComparisonRow {
  readonly label: string;
  readonly publishedValue: string;
  readonly draftValue: string;
  readonly differs: boolean;
}

export interface ContentRevisionListLayoutProps<TRev extends CmsContentRevisionRow> {
  readonly panelHeading: string;
  readonly title: string;
  readonly subtitle?: string | null;
  readonly itemStatus: ClassifiedContentItem;
  readonly hasMalformedPayload?: boolean;
  readonly draftRevisionId: string | null;
  readonly publishedRevisionId: string | null;
  readonly revisionsPhase: 'loading' | 'ready' | 'error';
  readonly revisionsError?: CmsDashboardQueryError;
  readonly revisions: readonly TRev[];
  readonly selectedRevisionId: string | null;
  readonly activeRevision: TRev | null;
  readonly activeRawPayloadJson: string;
  readonly comparisonRows: readonly RevisionComparisonRow[];
  readonly headerActions?: ReactNode;
  readonly onSelectRevision: (revisionId: string) => void;
  readonly onRetryRevisions: () => void;
  readonly onClose: () => void;
  readonly currentUser: { readonly id: string; readonly email?: string | null } | null;
  readonly renderRevisionDetails: (revision: TRev) => ReactNode;
}

export function ContentRevisionListLayout<TRev extends CmsContentRevisionRow>({
  panelHeading,
  title,
  subtitle,
  itemStatus,
  hasMalformedPayload = false,
  draftRevisionId,
  publishedRevisionId,
  revisionsPhase,
  revisionsError,
  revisions,
  selectedRevisionId,
  activeRevision,
  activeRawPayloadJson,
  comparisonRows,
  headerActions,
  onSelectRevision,
  onRetryRevisions,
  onClose,
  currentUser,
  renderRevisionDetails,
}: ContentRevisionListLayoutProps<TRev>) {
  const [showRawJson, setShowRawJson] = useState(false);

  return (
    <section
      aria-labelledby="content-revision-panel-heading"
      className="rounded-xl border border-border-strong bg-surface p-5 shadow-[var(--shadow-plate)] sm:p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-light pb-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs uppercase tracking-[0.12em] text-accent">
              <History aria-hidden="true" className="h-3.5 w-3.5" />
              {panelHeading}
            </span>
            <ProjectLifecycleBadges
              status={itemStatus}
              hasMalformedPayload={hasMalformedPayload}
            />
          </div>
          <h2
            id="content-revision-panel-heading"
            className="font-display text-xl font-bold text-ink-primary sm:text-2xl"
          >
            {title}
          </h2>
          {subtitle && <p className="text-sm text-ink-secondary">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerActions}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-stone"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
            Close history
          </button>
        </div>
      </div>

      {/* Loading */}
      {revisionsPhase === 'loading' && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-3 rounded-lg border border-border-light bg-paper px-4 py-8 text-sm text-ink-secondary"
        >
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin text-accent motion-reduce:animate-none"
          />
          <span>Loading immutable revision history…</span>
        </div>
      )}

      {/* Error */}
      {revisionsPhase === 'error' && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Unable to load revision history</p>
              <p className="mt-0.5 text-xs">
                {revisionsError?.message ?? 'Unexpected error loading revisions.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryRevisions}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Retry loading revisions
          </button>
        </div>
      )}

      {/* Ready */}
      {revisionsPhase === 'ready' && (
        <>
          {revisions.length === 0 ? (
            <div className="rounded-lg border border-border-light bg-paper p-6 text-center text-sm text-ink-secondary">
              No immutable revisions recorded for this content item yet.
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Revision selector list */}
              <div className="lg:col-span-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono-tech text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
                    Revisions ({revisions.length})
                  </h3>
                  <span className="text-[11px] text-ink-tertiary">Newest first</span>
                </div>

                <ul className="space-y-2">
                  {revisions.map((rev) => {
                    const isDraftPtr = rev.id === draftRevisionId;
                    const isPublishedPtr = rev.id === publishedRevisionId;
                    const isSelected = activeRevision?.id === rev.id || rev.id === selectedRevisionId;

                    return (
                      <li key={rev.id}>
                        <button
                          type="button"
                          onClick={() => onSelectRevision(rev.id)}
                          aria-pressed={isSelected}
                          className={`w-full rounded-lg border p-3 text-left transition-colors ${
                            isSelected
                              ? 'border-accent bg-accent/10'
                              : 'border-border-light bg-paper hover:border-border-strong hover:bg-stone'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono-tech text-sm font-bold text-ink-primary">
                              Revision #{rev.revision_number}
                            </span>
                            <span className="font-mono-tech text-[11px] text-ink-tertiary">
                              v{rev.schema_version}
                            </span>
                          </div>
                          <div className="mt-2">
                            <RevisionPointerBadges
                              isDraftPointer={isDraftPtr}
                              isPublishedPointer={isPublishedPtr}
                            />
                          </div>
                          <p className="mt-2 flex items-center gap-1 text-[11px] text-ink-secondary">
                            <Clock aria-hidden="true" className="h-3 w-3 shrink-0" />
                            {formatActivityTimestamp(rev.created_at)}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-ink-tertiary">
                            {formatRevisionAuthor(rev.created_by, currentUser)}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Detail inspection column */}
              <div className="lg:col-span-8 space-y-5">
                {comparisonRows.length > 0 && (
                  <section
                    aria-label="Published vs Draft comparison"
                    className="rounded-lg border border-border-light bg-paper p-4 space-y-3"
                  >
                    <h3 className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
                      <GitCompare aria-hidden="true" className="h-3.5 w-3.5" />
                      Published Pointer vs. Draft Pointer
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border-light text-ink-tertiary">
                            <th className="py-1.5 pr-3 font-medium">Field</th>
                            <th className="py-1.5 pr-3 font-medium">Published</th>
                            <th className="py-1.5 font-medium">Draft</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-light/60">
                          {comparisonRows.map((row) => (
                            <tr key={row.label} className={row.differs ? 'bg-amber-50/70' : undefined}>
                              <td className="py-2 pr-3 font-mono-tech font-semibold text-ink-primary whitespace-nowrap">
                                {row.label}
                              </td>
                              <td className="py-2 pr-3 text-ink-secondary break-words">
                                {row.publishedValue}
                              </td>
                              <td className="py-2 font-medium text-ink-primary break-words">
                                {row.draftValue}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {activeRevision && (
                  <div className="rounded-lg border border-border-light bg-paper p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light pb-3">
                      <div className="space-y-1">
                        <h3 className="font-display text-lg font-bold text-ink-primary">
                          Inspecting Revision #{activeRevision.revision_number}
                        </h3>
                        <p className="font-mono-tech text-[11px] text-ink-tertiary">
                          ID {activeRevision.id} · Schema v{activeRevision.schema_version}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowRawJson((prev) => !prev)}
                        className="rounded-md border border-border-strong bg-surface px-2.5 py-1 font-mono-tech text-[11px] font-semibold text-ink-primary hover:bg-stone"
                      >
                        {showRawJson ? 'Hide raw JSON' : 'Show raw JSON'}
                      </button>
                    </div>

                    {renderRevisionDetails(activeRevision)}

                    {showRawJson && (
                      <div className="space-y-1.5">
                        <p className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                          Raw Stored JSON Payload
                        </p>
                        <pre className="max-h-72 overflow-auto rounded-lg border border-border-strong bg-prussian p-3 font-mono-tech text-xs text-ink-on-dark">
                          {activeRawPayloadJson}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
