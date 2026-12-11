import {
  AlertTriangle,
  ArrowUpDown,
  Briefcase,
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
import { ExperienceRevisionHistoryPanel, type ExperienceRevisionsLoadState } from '../components/experience/ExperienceRevisionHistoryPanel';
import { CmsShell } from '../components/layout/CmsShell';
import { ArchiveRestoreControl } from '../components/common/ArchiveRestoreControl';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import {
  DEFAULT_EXPERIENCE_FILTERS,
  filterExperienceEntries,
  hasActiveExperienceFilters,
  sortExperienceEntries,
  type CmsExperienceCurrentFilter,
  type CmsExperienceFilterState,
  type CmsExperienceListEntry,
  type CmsExperiencePublicationFilter,
  type CmsExperienceSortKey,
} from '../lib/experienceManagement';
import {
  fetchCmsExperienceList,
  fetchCmsExperienceRevisions,
} from '../lib/experienceQueries';
import { formatActivityTimestamp } from '../lib/statusSummary';

type ExperienceLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly entries: readonly CmsExperienceListEntry[];
      readonly loadedAt: string;
    }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

function formatPointerSummary(entry: CmsExperienceListEntry): string {
  const draftPart = entry.draftRevision
    ? `Draft r${entry.draftRevision.revision_number}`
    : 'No draft';
  const pubPart = entry.publishedRevision
    ? `Published r${entry.publishedRevision.revision_number}`
    : 'Unpublished';
  return `${draftPart} · ${pubPart}`;
}

export function ExperiencePage() {
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<ExperienceLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [filters, setFilters] = useState<CmsExperienceFilterState>(DEFAULT_EXPERIENCE_FILTERS);
  const [sortKey, setSortKey] = useState<CmsExperienceSortKey>('display_order');

  const [selectedExperienceId, setSelectedExperienceId] = useState<string | null>(null);
  const [revisionsState, setRevisionsState] = useState<ExperienceRevisionsLoadState>({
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

    void fetchCmsExperienceList(client).then((result) => {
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

  const selectedExperience = useMemo(() => {
    if (loadState.phase !== 'ready' || !selectedExperienceId) {
      return null;
    }
    return loadState.entries.find((entry) => entry.item.id === selectedExperienceId) ?? null;
  }, [loadState, selectedExperienceId]);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId || !selectedExperience) {
      revisionsRequestIdRef.current += 1;
      return;
    }

    let cancelled = false;
    const reqId = ++revisionsRequestIdRef.current;
    setRevisionsState({ phase: 'loading' });

    void fetchCmsExperienceRevisions(client, selectedExperience.item.id).then((result) => {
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

      setRevisionsState({ phase: 'ready', revisions: result.revisions });
      setSelectedRevisionId((prev) => {
        if (prev && result.revisions.some((rev) => rev.id === prev)) {
          return prev;
        }
        if (selectedExperience.item.draft_revision_id) {
          const draft = result.revisions.find(
            (rev) => rev.id === selectedExperience.item.draft_revision_id,
          );
          if (draft) {
            return draft.id;
          }
        }
        return result.revisions[0]?.id ?? null;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    authorizedUserId,
    client,
    retryOwnerVerification,
    revisionsNonce,
    selectedExperience,
    status,
  ]);

  const handleInspectExperience = useCallback((entry: CmsExperienceListEntry) => {
    setSelectedExperienceId((prev) => {
      if (prev === entry.item.id) {
        return prev;
      }
      setSelectedRevisionId(entry.item.draft_revision_id ?? null);
      return entry.item.id;
    });
  }, []);

  const handleCloseHistory = useCallback(() => {
    setSelectedExperienceId(null);
    setSelectedRevisionId(null);
  }, []);

  const allEntries = loadState.phase === 'ready' ? loadState.entries : [];

  const filteredAndSortedEntries = useMemo(() => {
    const filtered = filterExperienceEntries(allEntries, filters);
    return sortExperienceEntries(filtered, sortKey);
  }, [allEntries, filters, sortKey]);

  const stats = useMemo(() => {
    let publishedLive = 0;
    let pendingDrafts = 0;
    let draftOrHidden = 0;
    let archived = 0;

    for (const entry of allEntries) {
      if (entry.status.primaryStatus === 'published_enabled') {
        publishedLive += 1;
      } else if (
        entry.status.primaryStatus === 'draft_only' ||
        entry.status.primaryStatus === 'published_disabled'
      ) {
        draftOrHidden += 1;
      } else if (entry.status.primaryStatus === 'archived') {
        archived += 1;
      }
      if (entry.status.hasPendingDraftChanges) {
        pendingDrafts += 1;
      }
    }

    return {
      total: allEntries.length,
      publishedLive,
      pendingDrafts,
      draftOrHidden,
      archived,
    };
  }, [allEntries]);

  const filtersAreActive = hasActiveExperienceFilters(filters);

  return (
    <CmsShell pageTitle="Experience" sectionBadge="M8.1 · Experience & Publishing">
      <div className="space-y-6">
        {/* Module Banner */}
        <section
          aria-labelledby="cms-experience-heading"
          className="overflow-hidden rounded-xl border border-border-strong bg-prussian text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark"
        >
          <div className="px-6 py-6 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
                <Briefcase aria-hidden="true" className="h-4 w-4" />
                Experience Timeline, Drafts &amp; Publishing
              </p>
              <span className="rounded-full border border-white/20 bg-prussian-elevated px-3 py-1 font-mono-tech text-[11px] uppercase tracking-wider text-ink-on-dark-muted">
                M8.1
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h1
                  id="cms-experience-heading"
                  className="font-display text-2xl font-bold sm:text-3xl"
                >
                  Experience
                </h1>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-on-dark-muted">
                  Manage employment timeline entries, immutable{' '}
                  <code className="font-mono-tech text-xs text-ink-on-dark">content_revisions</code>{' '}
                  drafts, private previews, display ordering, and trusted snapshot publishing.
                </p>
              </div>

              <Link
                to="/experience/new"
                className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-accent-hover motion-reduce:transition-none"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                New Experience Draft
              </Link>
            </div>
          </div>
        </section>

        {/* Loading */}
        {loadState.phase === 'loading' && (
          <section
            aria-label="Loading experience entries"
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary shadow-xs"
          >
            <Loader2
              aria-hidden="true"
              className="h-5 w-5 animate-spin text-accent motion-reduce:animate-none"
            />
            <span>Loading experience records and active revision pointers…</span>
          </section>
        )}

        {/* Error */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            aria-labelledby="experience-error-heading"
            className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <h2
                  id="experience-error-heading"
                  className="inline-flex items-center gap-2 font-display text-lg font-bold"
                >
                  <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" />
                  Failed to load Experience entries
                </h2>
                <p>{loadState.error.message}</p>
              </div>
              <button
                type="button"
                onClick={triggerReload}
                className="inline-flex items-center gap-2 rounded-lg bg-red-900 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
                Retry loading experience
              </button>
            </div>
          </section>
        )}

        {/* Ready */}
        {loadState.phase === 'ready' && (
          <>
            {/* Summary Metrics */}
            <section
              aria-label="Experience status summary"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="rounded-xl border border-border-light bg-surface p-4 shadow-xs">
                <p className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary">
                  Total Roles
                </p>
                <p className="mt-1.5 font-mono-tech text-2xl font-bold text-ink-primary">
                  {stats.total}
                </p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  All experience items visible to owner
                </p>
              </div>
              <div className="rounded-xl border border-border-light bg-surface p-4 shadow-xs">
                <p className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary">
                  Published Live
                </p>
                <p className="mt-1.5 font-mono-tech text-2xl font-bold text-ink-primary">
                  {stats.publishedLive}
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
                aria-labelledby="experience-empty-heading"
                className="rounded-xl border border-border-light bg-surface p-8 text-center shadow-xs space-y-3"
              >
                <h2
                  id="experience-empty-heading"
                  className="font-display text-lg font-bold text-ink-primary"
                >
                  No experience entries recorded yet
                </h2>
                <p className="mx-auto max-w-md text-sm text-ink-secondary">
                  No <code className="font-mono-tech text-xs">content_type = &apos;experience&apos;</code>{' '}
                  records exist in the studio database yet.
                </p>
                <div>
                  <Link
                    to="/experience/new"
                    className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    Create First Experience Draft
                  </Link>
                </div>
              </section>
            ) : (
              <>
                {/* Search, Filter & Sort Controls */}
                <section
                  aria-label="Search, filter, and sort experience entries"
                  className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-4"
                >
                  <div className="grid gap-4 md:grid-cols-12">
                    <div className="md:col-span-5">
                      <label
                        htmlFor="experience-search-input"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Search Experience
                      </label>
                      <div className="relative mt-1.5">
                        <Search
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary"
                        />
                        <input
                          id="experience-search-input"
                          type="search"
                          placeholder="Search role, company, location, stack…"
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
                        htmlFor="experience-status-filter"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Lifecycle Status
                      </label>
                      <select
                        id="experience-status-filter"
                        value={filters.status}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            status: e.target.value as CmsExperiencePublicationFilter,
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      >
                        <option value="all">All statuses</option>
                        <option value="published_enabled">Published live</option>
                        <option value="pending_draft">Pending draft changes</option>
                        <option value="draft_only">Draft only</option>
                        <option value="published_disabled">Published · hidden</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label
                        htmlFor="experience-current-filter"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Role State
                      </label>
                      <select
                        id="experience-current-filter"
                        value={filters.currentFilter}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            currentFilter: e.target.value as CmsExperienceCurrentFilter,
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      >
                        <option value="all">All roles</option>
                        <option value="current">Current role</option>
                        <option value="past">Past role</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label
                        htmlFor="experience-sort-select"
                        className="flex items-center gap-1 font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                        Sort By
                      </label>
                      <select
                        id="experience-sort-select"
                        value={sortKey}
                        onChange={(e) => setSortKey(e.target.value as CmsExperienceSortKey)}
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      >
                        <option value="display_order">Display order</option>
                        <option value="recent">Recently updated</option>
                        <option value="role_asc">Role (A–Z)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-light pt-3 text-xs text-ink-secondary">
                    <p>
                      Showing{' '}
                      <strong className="font-mono-tech text-ink-primary">
                        {filteredAndSortedEntries.length}
                      </strong>{' '}
                      of <strong className="font-mono-tech text-ink-primary">{allEntries.length}</strong>{' '}
                      experience entries
                    </p>

                    {filtersAreActive && (
                      <div className="flex flex-wrap items-center gap-2">
                        {filters.search.trim() !== '' && (
                          <button
                            type="button"
                            onClick={() => setFilters((prev) => ({ ...prev, search: '' }))}
                            className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-paper px-2.5 py-1 text-xs font-medium text-ink-primary hover:bg-stone"
                          >
                            Clear search
                          </button>
                        )}
                        {filters.status !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setFilters((prev) => ({ ...prev, status: 'all' }))}
                            className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-paper px-2.5 py-1 text-xs font-medium text-ink-primary hover:bg-stone"
                          >
                            Clear status filter
                          </button>
                        )}
                        {filters.currentFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() =>
                              setFilters((prev) => ({ ...prev, currentFilter: 'all' }))
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-paper px-2.5 py-1 text-xs font-medium text-ink-primary hover:bg-stone"
                          >
                            Clear role filter
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setFilters(DEFAULT_EXPERIENCE_FILTERS)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1 font-semibold text-ink-primary hover:bg-stone"
                        >
                          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                          Reset all filters
                        </button>
                      </div>
                    )}
                  </div>
                </section>

                {/* Filtered Empty State */}
                {filteredAndSortedEntries.length === 0 ? (
                  <section
                    aria-label="No matching experience entries"
                    className="rounded-xl border border-border-light bg-surface p-8 text-center shadow-xs space-y-3"
                  >
                    <p className="font-display text-lg font-bold text-ink-primary">
                      No experience entries match the active filters
                    </p>
                    <p className="text-sm text-ink-secondary">
                      Clear one or more active filters to view all {allEntries.length} recorded roles.
                    </p>
                    <button
                      type="button"
                      onClick={() => setFilters(DEFAULT_EXPERIENCE_FILTERS)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark hover:bg-prussian-elevated"
                    >
                      <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                      Reset all filters
                    </button>
                  </section>
                ) : (
                  <section aria-label="Experience catalogue">
                    <ul className="space-y-3">
                      {filteredAndSortedEntries.map((entry) => {
                        const isSelected = selectedExperience?.item.id === entry.item.id;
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
                                    {entry.displayRoleTitle}
                                  </h2>
                                  {entry.isCurrent === true && (
                                    <span className="rounded-md border border-viridian/40 bg-viridian/10 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-viridian">
                                      Current role
                                    </span>
                                  )}
                                  <ProjectLifecycleBadges
                                    status={entry.status}
                                    hasMalformedPayload={hasValidationIssue}
                                  />
                                </div>

                                <p className="text-sm text-ink-secondary">
                                  {[
                                    entry.displayCompany,
                                    entry.displayLocation,
                                    entry.displayPeriodLabel,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || 'Missing organization or period details'}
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
                                  to={`/experience/${entry.item.id}/edit`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                                >
                                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                                  Edit
                                </Link>
                                <Link
                                  to={`/experience/${entry.item.id}/preview`}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                                >
                                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                                  Preview
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleInspectExperience(entry)}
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
                                  itemDescription={`${entry.displayRoleTitle} at ${entry.displayCompany}`}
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

                {selectedExperience && (
                  <ExperienceRevisionHistoryPanel
                    experience={selectedExperience}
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
