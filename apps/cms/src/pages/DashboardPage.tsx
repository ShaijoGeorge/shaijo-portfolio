import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Database,
  EyeOff,
  FileEdit,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CmsShell } from '../components/layout/CmsShell';
import { useAuth } from '../hooks/useAuth';
import {
  fetchCmsDashboardData,
  type CmsDashboardData,
  type CmsDashboardQueryError,
} from '../lib/cmsQueries';
import {
  formatActivityTimestamp,
  formatByteSize,
  type CmsMediaStatus,
} from '../lib/statusSummary';

type DashboardLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly data: CmsDashboardData }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface MetricCardProps {
  readonly label: string;
  readonly value: number;
  readonly description: string;
  readonly icon: React.ReactNode;
  readonly accentBorderClass?: string;
}

function MetricCard({
  label,
  value,
  description,
  icon,
  accentBorderClass = 'border-border-light',
}: MetricCardProps) {
  return (
    <article
      className={`rounded-xl border ${accentBorderClass} bg-surface p-5 shadow-xs`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="font-mono-tech text-xs uppercase tracking-[0.12em] text-ink-tertiary">
          {label}
        </span>
        <span aria-hidden="true" className="text-ink-secondary">
          {icon}
        </span>
      </div>
      <p className="mt-3 font-display text-3xl font-bold tracking-tight text-ink-primary font-mono-tech">
        {value}
      </p>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{description}</p>
    </article>
  );
}

const MEDIA_BADGE_LABELS: Readonly<Record<CmsMediaStatus, string>> = {
  public: 'Public',
  staged: 'Staged',
  promoting: 'Promoting',
  archived: 'Archived',
  pending_deletion: 'Pending deletion',
  deleted: 'Deleted',
};

export function DashboardPage() {
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<DashboardLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestIdRef = useRef(0);

  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  const triggerRetry = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId) {
      requestIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const currentRequestId = ++requestIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchCmsDashboardData(client).then((result) => {
      if (cancelled || requestIdRef.current !== currentRequestId) {
        return;
      }

      if (!result.ok) {
        setLoadState({ phase: 'error', error: result.error });
        if (result.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }

      setLoadState({ phase: 'ready', data: result.data });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, reloadNonce, retryOwnerVerification, status]);

  return (
    <CmsShell pageTitle="Dashboard Overview" sectionBadge="Read-Only M6.4">
      <div className="space-y-6">
        {/* Hero overview header */}
        <section
          aria-labelledby="cms-dashboard-heading"
          className="overflow-hidden rounded-xl border border-border-strong bg-prussian text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark"
        >
          <div className="px-6 py-7 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
                <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                Authorized Owner Read Overview
              </p>
              <span className="rounded-full border border-white/20 bg-prussian-elevated px-3 py-1 font-mono-tech text-[11px] uppercase tracking-wider text-ink-on-dark-muted">
                Read-only · M6.4
              </span>
            </div>

            <h1 id="cms-dashboard-heading" className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              Portfolio Studio Overview
            </h1>
            <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-ink-on-dark-muted">
              Live owner-only read summary sourced directly from PostgreSQL tables protected by Row
              Level Security. Editing, media uploads, and publishing controls arrive in M7–M9.
            </p>
          </div>
        </section>

        {/* Session & Read Status Bar */}
        <section
          aria-labelledby="cms-system-status-heading"
          className="rounded-xl border border-border-light bg-surface p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2
                id="cms-system-status-heading"
                className="font-mono-tech text-xs uppercase tracking-[0.14em] text-ink-tertiary"
              >
                Session &amp; Read Status
              </h2>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-secondary">
                <span className="inline-flex items-center gap-2 font-medium text-ink-primary">
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-viridian" />
                  Owner session active ({user?.email ?? 'Verified owner'})
                </span>
                <span className="inline-flex items-center gap-2">
                  <Database aria-hidden="true" className="h-4 w-4 text-ink-tertiary" />
                  {loadState.phase === 'loading' && 'Querying CMS tables…'}
                  {loadState.phase === 'ready' &&
                    `Overview loaded (${formatActivityTimestamp(loadState.data.loadedAt)})`}
                  {loadState.phase === 'error' && 'Overview query failed'}
                </span>
              </div>
            </div>

            {loadState.phase !== 'loading' && (
              <button
                type="button"
                onClick={triggerRetry}
                className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-paper px-3.5 py-2 text-xs font-semibold text-ink-primary transition-colors hover:bg-stone cursor-pointer motion-reduce:transition-none"
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Refresh overview
              </button>
            )}
          </div>
        </section>

        {/* Loading state */}
        {loadState.phase === 'loading' && (
          <section
            role="status"
            aria-live="polite"
            className="rounded-xl border border-border-strong bg-surface p-8 text-center shadow-xs"
          >
            <Loader2
              aria-hidden="true"
              className="mx-auto h-7 w-7 animate-spin text-accent motion-reduce:animate-none"
            />
            <h2 className="mt-3 font-display text-lg font-semibold text-ink-primary">
              Loading CMS overview…
            </h2>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Fetching owner-authorized content items, media summaries, and recent activity.
            </p>
          </section>
        )}

        {/* Error state — never shows fabricated zero counts */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            aria-labelledby="cms-dashboard-error-heading"
            className="rounded-xl border border-red-300 bg-surface p-6 shadow-[var(--shadow-plate)] sm:p-8"
          >
            <div className="flex items-start gap-3 text-red-700">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h2 id="cms-dashboard-error-heading" className="font-display text-lg font-semibold">
                  Unable to load CMS overview
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                  {loadState.error.message}
                </p>
                <p className="mt-1 font-mono-tech text-xs text-ink-tertiary">
                  Error category: {loadState.error.kind} · Partial or zero counts were omitted.
                </p>
              </div>
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={triggerRetry}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover cursor-pointer motion-reduce:transition-none"
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
                Retry overview query
              </button>
            </div>
          </section>
        )}

        {/* Populated or verified empty database state */}
        {loadState.phase === 'ready' && (
          <>
            {loadState.data.isEmpty && (
              <section
                aria-labelledby="cms-empty-db-heading"
                className="rounded-xl border border-border-strong bg-surface p-5 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  <FolderOpen aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
                  <div>
                    <h2 id="cms-empty-db-heading" className="font-display text-base font-semibold text-ink-primary">
                      No CMS records stored yet
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      The connected database returned zero content items, media assets, and audit
                      events. Seed data or M7/M8/M9 draft entries will appear here once present.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Content Status Metrics */}
            <section aria-labelledby="cms-content-status-heading" className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="cms-content-status-heading"
                  className="font-display text-xl font-semibold text-ink-primary"
                >
                  Content Lifecycle Summary
                </h2>
                <span className="font-mono-tech text-xs text-ink-tertiary">
                  Derived from published pointers, draft pointers, visibility, and archival columns
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <MetricCard
                  label="Total Content Items"
                  value={loadState.data.contentSummary.totalItems}
                  description="All non-archived and archived records tracked in content_items."
                  icon={<Layers className="h-4 w-4" />}
                />
                <MetricCard
                  label="Published & Enabled"
                  value={loadState.data.contentSummary.publishedEnabledCount}
                  description={`${loadState.data.contentSummary.publishedInSyncCount} in sync · ${loadState.data.contentSummary.publishedWithPendingDraftCount} published items with pending draft changes`}
                  icon={<CheckCircle2 className="h-4 w-4 text-viridian" />}
                  accentBorderClass="border-viridian/40"
                />
                <MetricCard
                  label="Pending Draft Changes"
                  value={loadState.data.contentSummary.publishedWithPendingDraftCount}
                  description="Published items whose draft revision, slug, sort order, or visibility differs."
                  icon={<FileEdit className="h-4 w-4 text-accent" />}
                  accentBorderClass="border-accent/40"
                />
                <MetricCard
                  label="Draft Only"
                  value={loadState.data.contentSummary.draftOnlyCount}
                  description="Items with draft revisions that have never been published."
                  icon={<FileText className="h-4 w-4" />}
                />
                <MetricCard
                  label="Published (Disabled)"
                  value={loadState.data.contentSummary.publishedDisabledCount}
                  description="Items with a published revision pointer where public visibility is disabled."
                  icon={<EyeOff className="h-4 w-4" />}
                />
                <MetricCard
                  label="Archived"
                  value={loadState.data.contentSummary.archivedCount}
                  description="Items marked archived and excluded from public delivery."
                  icon={<Archive className="h-4 w-4" />}
                />
              </div>
            </section>

            {/* Content Type Breakdown (all 13 verified schema types) */}
            <section
              aria-labelledby="cms-content-type-heading"
              className="rounded-xl border border-border-light bg-surface shadow-xs"
            >
              <div className="border-b border-border-light px-5 py-4 sm:px-6">
                <h2
                  id="cms-content-type-heading"
                  className="font-display text-lg font-semibold text-ink-primary"
                >
                  Content Breakdown by Schema Type
                </h2>
                <p className="mt-1 text-xs text-ink-secondary">
                  All 13 verified database content types with live, pending-draft, draft-only, disabled, and archived counts.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-border-light bg-paper/70 font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                      <th scope="col" className="px-5 py-3">Content Type</th>
                      <th scope="col" className="px-3 py-3 text-right">Total</th>
                      <th scope="col" className="px-3 py-3 text-right">Published</th>
                      <th scope="col" className="px-3 py-3 text-right">Pending Draft</th>
                      <th scope="col" className="px-3 py-3 text-right">Draft Only</th>
                      <th scope="col" className="px-3 py-3 text-right">Disabled</th>
                      <th scope="col" className="px-5 py-3 text-right">Archived</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-light font-mono-tech text-xs">
                    {loadState.data.contentSummary.byContentType.map((entry) => (
                      <tr
                        key={entry.contentType}
                        className={entry.total === 0 ? 'text-ink-tertiary' : 'text-ink-primary'}
                      >
                        <td className="px-5 py-3 font-sans text-sm font-medium">
                          <span>{entry.label}</span>
                          {entry.total === 0 && (
                            <span className="ml-2 rounded border border-border-light bg-paper px-1.5 py-0.5 font-mono-tech text-[10px] uppercase tracking-wide text-ink-tertiary">
                              0 items
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold">{entry.total}</td>
                        <td className="px-3 py-3 text-right">{entry.publishedEnabled}</td>
                        <td className="px-3 py-3 text-right">{entry.publishedWithPendingDraft}</td>
                        <td className="px-3 py-3 text-right">{entry.draftOnly}</td>
                        <td className="px-3 py-3 text-right">{entry.publishedDisabled}</td>
                        <td className="px-5 py-3 text-right">{entry.archived}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Media Overview + Recent Activity two-column grid */}
            <div className="grid gap-6 lg:grid-cols-2">
              <section
                aria-labelledby="cms-media-overview-heading"
                className="rounded-xl border border-border-light bg-surface p-5 shadow-xs sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2
                      id="cms-media-overview-heading"
                      className="font-display text-lg font-semibold text-ink-primary"
                    >
                      Media Library Overview
                    </h2>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Counts and sizes by lifecycle status. Storage paths stay private in M6.4.
                    </p>
                  </div>
                  <ImageIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-secondary" />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-border-light bg-paper p-4">
                  <div>
                    <p className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                      Total Assets
                    </p>
                    <p className="mt-1 font-display text-2xl font-bold text-ink-primary font-mono-tech">
                      {loadState.data.mediaSummary.totalAssets}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                      Combined Size
                    </p>
                    <p className="mt-1 font-display text-2xl font-bold text-ink-primary font-mono-tech">
                      {formatByteSize(loadState.data.mediaSummary.totalBytes)}
                    </p>
                  </div>
                </div>

                <ul className="mt-4 divide-y divide-border-light">
                  {loadState.data.mediaSummary.byStatus.map((item) => (
                    <li
                      key={item.status}
                      className="flex items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-ink-primary">{item.label}</p>
                        <p className="font-mono-tech text-[11px] text-ink-tertiary">
                          Status: {MEDIA_BADGE_LABELS[item.status]} · {formatByteSize(item.totalBytes)}
                        </p>
                      </div>
                      <span className="rounded-md border border-border-light bg-paper px-2.5 py-1 font-mono-tech text-xs font-semibold text-ink-primary">
                        {item.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section
                aria-labelledby="cms-recent-activity-heading"
                className="rounded-xl border border-border-light bg-surface p-5 shadow-xs sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2
                      id="cms-recent-activity-heading"
                      className="font-display text-lg font-semibold text-ink-primary"
                    >
                      Recent Activity
                    </h2>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Latest 10 audit events and saved content revisions (safe metadata only).
                    </p>
                  </div>
                  <Clock aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-secondary" />
                </div>

                {loadState.data.recentActivity.length === 0 ? (
                  <div className="mt-5 rounded-lg border border-dashed border-border-strong bg-paper p-5 text-center text-sm text-ink-secondary">
                    No recent audit events or revisions recorded yet.
                  </div>
                ) : (
                  <ul className="mt-4 divide-y divide-border-light">
                    {loadState.data.recentActivity.map((entry) => (
                      <li key={entry.id} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium text-ink-primary">
                            {entry.actionLabel}
                          </span>
                          <span className="rounded border border-border-light bg-paper px-2 py-0.5 font-mono-tech text-[10px] uppercase tracking-wider text-ink-tertiary">
                            {entry.source === 'audit_event' ? 'Audit event' : 'Revision'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary">{entry.targetLabel}</p>
                        <time
                          dateTime={entry.createdAt}
                          className="mt-1 block font-mono-tech text-[11px] text-ink-tertiary"
                        >
                          {entry.formattedTimestamp}
                        </time>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </CmsShell>
  );
}
