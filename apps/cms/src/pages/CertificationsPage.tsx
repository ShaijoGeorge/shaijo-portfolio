import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  Edit3,
  Eye,
  History,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  CertificationRevisionHistoryPanel,
  type CertificationRevisionsLoadState,
} from '../components/certifications/CertificationRevisionHistoryPanel';
import { ArchiveRestoreControl } from '../components/common/ArchiveRestoreControl';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import { useAuth } from '../hooks/useAuth';
import {
  DEFAULT_CERTIFICATION_FILTERS,
  filterCertificationEntries,
  hasActiveCertificationFilters,
  sortCertificationEntries,
  type CmsCertificationFilterState,
  type CmsCertificationListEntry,
  type CmsCertificationPublicationFilter,
  type CmsCertificationSortKey,
  type CmsCertificationVisibilityFilter,
} from '../lib/certificationManagement';
import {
  fetchCmsCertificationRevisionsWithMedia,
  fetchCmsCertificationsList,
} from '../lib/certificationQueries';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import { formatActivityTimestamp } from '../lib/statusSummary';

type CertificationsLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly entries: readonly CmsCertificationListEntry[];
      readonly loadedAt: string;
    }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

function formatPointerSummary(entry: CmsCertificationListEntry): string {
  const draftPart = entry.draftRevision
    ? `Draft r${entry.draftRevision.revision_number}`
    : 'No draft';
  const pubPart = entry.publishedRevision
    ? `Published r${entry.publishedRevision.revision_number}`
    : 'Unpublished';
  return `${draftPart} · ${pubPart}`;
}

export function CertificationsPage() {
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<CertificationsLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [filters, setFilters] = useState<CmsCertificationFilterState>(
    DEFAULT_CERTIFICATION_FILTERS,
  );
  const [sortKey, setSortKey] = useState<CmsCertificationSortKey>('display_order');

  const [selectedCertificationId, setSelectedCertificationId] = useState<string | null>(null);
  const [revisionsState, setRevisionsState] = useState<CertificationRevisionsLoadState>({
    phase: 'loading',
  });
  const [revisionsNonce, setRevisionsNonce] = useState(0);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);

  const listRequestIdRef = useRef(0);
  const revisionsRequestIdRef = useRef(0);

  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  const triggerReload = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  const triggerRevisionReload = useCallback(() => {
    setRevisionsNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId) {
      listRequestIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++listRequestIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchCmsCertificationsList(client).then((result) => {
      if (cancelled || listRequestIdRef.current !== reqId) {
        return;
      }

      if (!result.ok) {
        setLoadState({ phase: 'error', error: result.error });
        if (result.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }

      setLoadState({
        phase: 'ready',
        entries: result.entries,
        loadedAt: result.loadedAt,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, reloadNonce, retryOwnerVerification, status]);

  useEffect(() => {
    if (
      !selectedCertificationId ||
      status !== 'authorized_owner' ||
      !client ||
      !authorizedUserId
    ) {
      revisionsRequestIdRef.current += 1;
      setRevisionsState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++revisionsRequestIdRef.current;
    setRevisionsState({ phase: 'loading' });

    void fetchCmsCertificationRevisionsWithMedia(client, selectedCertificationId).then(
      (result) => {
        if (cancelled || revisionsRequestIdRef.current !== reqId) {
          return;
        }

        if (!result.ok) {
          setRevisionsState({ phase: 'error', error: result.error });
          if (result.error.kind === 'auth_invalid') {
            retryOwnerVerification();
          }
          return;
        }

        setRevisionsState({
          phase: 'ready',
          revisions: result.revisions,
          mediaByRevisionId: result.mediaByRevisionId,
        });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [
    authorizedUserId,
    client,
    retryOwnerVerification,
    revisionsNonce,
    selectedCertificationId,
    status,
  ]);

  const allEntries = loadState.phase === 'ready' ? loadState.entries : [];

  const filteredEntries = useMemo(() => {
    const filtered = filterCertificationEntries(allEntries, filters);
    return sortCertificationEntries(filtered, sortKey);
  }, [allEntries, filters, sortKey]);

  const selectedCertification = useMemo(
    () => allEntries.find((entry) => entry.item.id === selectedCertificationId) ?? null,
    [allEntries, selectedCertificationId],
  );

  useEffect(() => {
    if (loadState.phase === 'ready' && selectedCertificationId && !selectedCertification) {
      setSelectedCertificationId(null);
      setSelectedRevisionId(null);
    }
  }, [loadState.phase, selectedCertification, selectedCertificationId]);

  const stats = useMemo(() => {
    let publishedVisible = 0;
    let pendingDrafts = 0;
    let draftOrHidden = 0;
    let archived = 0;

    for (const entry of allEntries) {
      if (entry.status.primaryStatus === 'archived') {
        archived += 1;
      } else if (entry.status.primaryStatus === 'published_enabled') {
        publishedVisible += 1;
      } else {
        draftOrHidden += 1;
      }
      if (
        entry.status.hasPendingDraftChanges &&
        entry.status.primaryStatus !== 'archived'
      ) {
        pendingDrafts += 1;
      }
    }

    return {
      total: allEntries.length,
      publishedVisible,
      pendingDrafts,
      draftOrHidden,
      archived,
    };
  }, [allEntries]);

  const handleInspectCertification = useCallback((entry: CmsCertificationListEntry) => {
    setSelectedCertificationId((prev) => {
      if (prev === entry.item.id) {
        return null;
      }
      setSelectedRevisionId(entry.item.draft_revision_id ?? entry.item.published_revision_id);
      return entry.item.id;
    });
  }, []);

  const handleCloseHistory = useCallback(() => {
    setSelectedCertificationId(null);
    setSelectedRevisionId(null);
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_CERTIFICATION_FILTERS);
    setSortKey('display_order');
  }, []);

  const activeFiltersApplied = hasActiveCertificationFilters(filters);

  return (
    <CmsShell pageTitle="Certifications" sectionBadge="M8.3 · Certifications">
      <div className="space-y-6">
        {/* Header Plate */}
        <section
          aria-labelledby="certifications-module-heading"
          className="rounded-xl border border-border-strong bg-prussian px-5 py-6 text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark sm:px-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
                <Award aria-hidden="true" className="h-4 w-4" />
                Verified Credentials &amp; Ordering
              </p>
              <h1
                id="certifications-module-heading"
                className="mt-2 font-display text-2xl font-bold sm:text-3xl"
              >
                Certifications Management
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-ink-on-dark-muted">
                Manage credentials, issuing bodies, dates, verification URLs, and ordering through
                immutable revisions. Existing certificate media links are inspected read-only and
                preserved until M9 media workflows.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={triggerReload}
                disabled={loadState.phase === 'loading'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-prussian-elevated px-3.5 py-2 text-xs font-semibold text-ink-on-dark transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${
                    loadState.phase === 'loading' ? 'animate-spin motion-reduce:animate-none' : ''
                  }`}
                />
                Refresh
              </button>
              <Link
                to="/certifications/new"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white no-underline transition-colors hover:bg-accent-hover"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                New Certification
              </Link>
            </div>
          </div>
        </section>

        {/* Loading */}
        {loadState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary shadow-xs"
          >
            <Loader2
              aria-hidden="true"
              className="h-5 w-5 animate-spin text-accent motion-reduce:animate-none"
            />
            <span>Loading owner certifications and revision pointers…</span>
          </div>
        )}

        {/* Error */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
                <div>
                  <h2 className="font-display text-base font-bold">
                    Unable to load certifications
                  </h2>
                  <p className="mt-1">{loadState.error.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={triggerReload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          </section>
        )}

        {/* Ready */}
        {loadState.phase === 'ready' && (
          <>
            {/* Summary Metrics */}
            <section
              aria-label="Certifications catalogue summary"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="rounded-xl border border-border-light bg-surface p-4 shadow-xs">
                <p className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary">
                  Total Certifications
                </p>
                <p className="mt-1.5 font-mono-tech text-2xl font-bold text-ink-primary">
                  {stats.total}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Canonical `certification` records
                </p>
              </div>
              <div className="rounded-xl border border-border-light bg-surface p-4 shadow-xs">
                <p className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary">
                  Live on Portfolio
                </p>
                <p className="mt-1.5 font-mono-tech text-2xl font-bold text-viridian">
                  {stats.publishedVisible}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Publicly enabled revision pointer
                </p>
              </div>
              <div className="rounded-xl border border-border-light bg-surface p-4 shadow-xs">
                <p className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary">
                  Pending Draft Edits
                </p>
                <p className="mt-1.5 font-mono-tech text-2xl font-bold text-ink-primary">
                  {stats.pendingDrafts}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Draft differs from published pointer
                </p>
              </div>
              <div className="rounded-xl border border-border-light bg-surface p-4 shadow-xs">
                <p className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary">
                  Draft / Hidden / Archived
                </p>
                <p className="mt-1.5 font-mono-tech text-2xl font-bold text-ink-primary">
                  {stats.draftOrHidden + stats.archived}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {stats.draftOrHidden} draft/hidden · {stats.archived} archived
                </p>
              </div>
            </section>

            {/* Workspace Snapshot & Reconcile Control */}
            {client && (
              <PublishWorkflowPanel
                mode="workspace"
                client={client}
                onAuthInvalid={retryOwnerVerification}
              />
            )}

            {/* Empty Repository State */}
            {allEntries.length === 0 ? (
              <section
                aria-labelledby="certifications-empty-heading"
                className="rounded-xl border border-border-light bg-surface p-8 text-center shadow-xs space-y-3"
              >
                <h2
                  id="certifications-empty-heading"
                  className="font-display text-lg font-bold text-ink-primary"
                >
                  No certifications recorded yet
                </h2>
                <p className="mx-auto max-w-md text-sm text-ink-secondary">
                  No{' '}
                  <code className="font-mono-tech text-xs">
                    content_type = &apos;certification&apos;
                  </code>{' '}
                  records exist in the studio database yet.
                </p>
                <div>
                  <Link
                    to="/certifications/new"
                    className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    Create First Certification Draft
                  </Link>
                </div>
              </section>
            ) : (
              <>
                {/* Search, Filter & Sort Controls */}
                <section
                  aria-label="Search, filter, and sort certifications"
                  className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-4"
                >
                  <div className="grid gap-4 md:grid-cols-12">
                    <div className="md:col-span-5">
                      <label
                        htmlFor="certifications-search-input"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Search Certifications
                      </label>
                      <div className="relative mt-1.5">
                        <Search
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary"
                        />
                        <input
                          id="certifications-search-input"
                          type="search"
                          placeholder="Search title, issuer, focus, date…"
                          value={filters.search}
                          onChange={(e) =>
                            setFilters((prev) => ({ ...prev, search: e.target.value }))
                          }
                          className="w-full rounded-lg border border-border-strong bg-paper py-2 pr-3 pl-9 text-sm text-ink-primary placeholder:text-ink-tertiary focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-3">
                      <label
                        htmlFor="certifications-status-filter"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Publication Status
                      </label>
                      <select
                        id="certifications-status-filter"
                        value={filters.status}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            status: e.target.value as CmsCertificationPublicationFilter,
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      >
                        <option value="all">All statuses</option>
                        <option value="published_enabled">Published &amp; Enabled</option>
                        <option value="pending_draft">Draft Updates Pending</option>
                        <option value="draft_only">Draft Only</option>
                        <option value="published_disabled">Published · Hidden</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label
                        htmlFor="certifications-visibility-filter"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Visibility
                      </label>
                      <select
                        id="certifications-visibility-filter"
                        value={filters.visibility}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            visibility: e.target.value as CmsCertificationVisibilityFilter,
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      >
                        <option value="all">All visibility</option>
                        <option value="enabled">Enabled</option>
                        <option value="hidden">Hidden</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label
                        htmlFor="certifications-sort-select"
                        className="flex items-center gap-1 font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                        Sort
                      </label>
                      <select
                        id="certifications-sort-select"
                        value={sortKey}
                        onChange={(e) => setSortKey(e.target.value as CmsCertificationSortKey)}
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      >
                        <option value="display_order">Display order</option>
                        <option value="title_asc">Title A–Z</option>
                        <option value="recent">Recently updated</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-light pt-3 text-xs text-ink-secondary">
                    <p>
                      Showing <strong className="text-ink-primary">{filteredEntries.length}</strong>{' '}
                      of <strong className="text-ink-primary">{allEntries.length}</strong>{' '}
                      certifications
                    </p>
                    {activeFiltersApplied && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-paper px-2.5 py-1 font-medium text-ink-primary hover:bg-stone"
                      >
                        <RotateCcw aria-hidden="true" className="h-3 w-3" />
                        Reset filters
                      </button>
                    )}
                  </div>
                </section>

                {/* Filtered Empty State */}
                {filteredEntries.length === 0 ? (
                  <section className="rounded-xl border border-border-light bg-surface p-8 text-center shadow-xs space-y-3">
                    <h2 className="font-display text-lg font-bold text-ink-primary">
                      No matching certifications
                    </h2>
                    <p className="text-sm text-ink-secondary">
                      No certifications match the current search query or filter criteria.
                    </p>
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-stone"
                    >
                      <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                      Clear active filters
                    </button>
                  </section>
                ) : (
                  <section aria-label="Certifications catalogue">
                    <ul className="space-y-4">
                      {filteredEntries.map((entry) => {
                        const isSelected = selectedCertificationId === entry.item.id;
                        const hasValidationIssue =
                          entry.draftInspection !== null &&
                          entry.draftInspection.validationIssues.length > 0;

                        return (
                          <li
                            key={entry.item.id}
                            className={`rounded-xl border bg-surface p-5 shadow-xs transition-colors ${
                              isSelected ? 'border-accent' : 'border-border-light'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-4">
                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h2 className="font-display text-lg font-bold text-ink-primary">
                                    {entry.displayTitle}
                                  </h2>
                                  {entry.hasCredentialUrl && (
                                    <span className="rounded-md border border-viridian/40 bg-viridian/10 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-viridian">
                                      Credential URL
                                    </span>
                                  )}
                                  {entry.hasInlineMedia && (
                                    <span className="rounded-md border border-border-strong bg-paper px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-ink-secondary">
                                      Media ref
                                    </span>
                                  )}
                                  <ProjectLifecycleBadges
                                    status={entry.status}
                                    hasMalformedPayload={hasValidationIssue}
                                  />
                                </div>

                                <p className="text-sm text-ink-secondary">
                                  {[
                                    entry.displayIssuer,
                                    entry.displayDateLabel,
                                    entry.displayFocus,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || 'Missing issuer or focus details'}
                                </p>

                                <div className="flex flex-wrap items-center gap-3 text-xs text-ink-tertiary">
                                  <span className="font-mono-tech">
                                    Order #{entry.effectiveSortOrder}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono-tech">
                                    {formatPointerSummary(entry)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatActivityTimestamp(entry.lastModifiedAt)}</span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  to={`/certifications/${entry.item.id}/edit`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                                >
                                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                                  Edit
                                </Link>
                                <Link
                                  to={`/certifications/${entry.item.id}/preview`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                                >
                                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                                  Preview
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleInspectCertification(entry)}
                                  aria-expanded={isSelected}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                                    isSelected
                                      ? 'border-accent bg-accent text-white'
                                      : 'border-border-strong bg-paper text-ink-primary hover:bg-stone'
                                  }`}
                                >
                                  <History aria-hidden="true" className="h-3.5 w-3.5" />
                                  Inspect revisions
                                </button>
                              </div>
                            </div>

                            {client && (
                              <div className="mt-3 border-t border-border-light pt-3">
                                <ArchiveRestoreControl
                                  contentItemId={entry.item.id}
                                  isArchived={Boolean(entry.item.archived_at)}
                                  itemDescription={`${entry.displayTitle} certification`}
                                  client={client}
                                  onMutated={triggerReload}
                                  onAuthInvalid={retryOwnerVerification}
                                />
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {/* Archived Certifications */}
                {loadState.phase === 'ready' && allEntries.some((entry) => entry.item.archived_at) && (
                  <details className="mt-6 rounded-xl border border-border-light bg-surface p-4">
                    <summary className="cursor-pointer text-sm font-semibold text-ink-secondary">
                      {allEntries.filter((entry) => entry.item.archived_at).length} archived
                    </summary>
                    <ul className="mt-4 space-y-3">
                      {allEntries
                        .filter((entry) => entry.item.archived_at)
                        .map((entry) => (
                          <li
                            key={entry.item.id}
                            className="rounded-lg border border-border-light bg-paper p-4 opacity-60"
                          >
                            <div className="flex items-start justify-between gap-4">
                              <div className="min-w-0 flex-1">
                                <h3 className="font-display text-base font-bold text-ink-primary">
                                  {entry.displayTitle}
                                </h3>
                                <p className="mt-1 text-sm text-ink-secondary">
                                  {[entry.displayIssuer, entry.displayDateLabel, entry.displayFocus]
                                    .filter(Boolean)
                                    .join(' · ') || 'Missing issuer or date'}
                                </p>
                                <p className="mt-2 text-xs text-ink-tertiary">
                                  Archived {formatActivityTimestamp(entry.item.archived_at || '')}
                                </p>
                              </div>
                            </div>

                            {client && (
                              <div className="mt-3 border-t border-border-light pt-3">
                                <ArchiveRestoreControl
                                  contentItemId={entry.item.id}
                                  isArchived={true}
                                  itemDescription={`${entry.displayTitle} certification`}
                                  client={client}
                                  onMutated={triggerReload}
                                  onAuthInvalid={retryOwnerVerification}
                                />
                              </div>
                            )}
                          </li>
                        ))}
                    </ul>
                  </details>
                )}

                {selectedCertification && (
                  <CertificationRevisionHistoryPanel
                    certification={selectedCertification}
                    revisionsState={revisionsState}
                    selectedRevisionId={selectedRevisionId}
                    onSelectRevision={setSelectedRevisionId}
                    onRetryRevisions={triggerRevisionReload}
                    onClose={handleCloseHistory}
                    currentUser={user ? { id: user.id, email: user.email } : null}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </CmsShell>
  );
}
