import { PROJECT_CATEGORIES } from '@shaijo-portfolio/content-schema';
import {
  AlertTriangle,
  ArrowUpDown,
  Edit3,
  Eye,
  FolderGit2,
  History,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ArchiveRestoreControl } from '../components/common/ArchiveRestoreControl';
import {
  ProjectRevisionHistoryPanel,
  type ProjectRevisionsLoadState,
} from '../components/projects/ProjectRevisionHistoryPanel';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import {
  DEFAULT_PROJECT_FILTERS,
  filterProjectEntries,
  hasActiveProjectFilters,
  sortProjectEntries,
  type CmsProjectCategoryFilter,
  type CmsProjectFeaturedFilter,
  type CmsProjectFilterState,
  type CmsProjectListEntry,
  type CmsProjectPublicationFilter,
  type CmsProjectSortKey,
} from '../lib/projectManagement';
import {
  fetchCmsProjectRevisions,
  fetchCmsProjectsList,
} from '../lib/projectsQueries';
import { formatActivityTimestamp } from '../lib/statusSummary';

type ProjectsLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly entries: readonly CmsProjectListEntry[];
      readonly loadedAt: string;
    }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface ProjectSummaryStatProps {
  readonly label: string;
  readonly value: number;
  readonly detail: string;
}

function ProjectSummaryStat({ label, value, detail }: ProjectSummaryStatProps) {
  return (
    <div className="rounded-xl border border-border-light bg-surface p-4 shadow-xs">
      <p className="font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary">
        {label}
      </p>
      <p className="mt-1.5 font-mono-tech text-2xl font-bold text-ink-primary">{value}</p>
      <p className="mt-0.5 text-xs text-ink-secondary">{detail}</p>
    </div>
  );
}

function formatPointerRevisionSummary(entry: CmsProjectListEntry): string {
  const draftPart = entry.draftRevision
    ? `Draft r${entry.draftRevision.revision_number}`
    : 'No draft';
  const pubPart = entry.publishedRevision
    ? `Published r${entry.publishedRevision.revision_number}`
    : 'Unpublished';
  return `${draftPart} · ${pubPart}`;
}

export function ProjectsPage() {
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<ProjectsLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [filters, setFilters] = useState<CmsProjectFilterState>(DEFAULT_PROJECT_FILTERS);
  const [sortKey, setSortKey] = useState<CmsProjectSortKey>('display_order');

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [revisionsState, setRevisionsState] = useState<ProjectRevisionsLoadState>({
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
    const currentRequestId = ++listRequestIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchCmsProjectsList(client).then((result) => {
      if (cancelled || listRequestIdRef.current !== currentRequestId) {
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

  const selectedProject = useMemo(() => {
    if (!selectedProjectId || loadState.phase !== 'ready') {
      return null;
    }
    return loadState.entries.find((entry) => entry.item.id === selectedProjectId) ?? null;
  }, [loadState, selectedProjectId]);

  useEffect(() => {
    if (!selectedProject || status !== 'authorized_owner' || !client || !authorizedUserId) {
      revisionsRequestIdRef.current += 1;
      return;
    }

    let cancelled = false;
    const currentRequestId = ++revisionsRequestIdRef.current;
    setRevisionsState({ phase: 'loading' });

    void fetchCmsProjectRevisions(client, selectedProject.item.id).then((result) => {
      if (cancelled || revisionsRequestIdRef.current !== currentRequestId) {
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
        if (selectedProject.item.draft_revision_id) {
          const draft = result.revisions.find(
            (rev) => rev.id === selectedProject.item.draft_revision_id,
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
    selectedProject,
    status,
  ]);

  const handleInspectProject = useCallback((entry: CmsProjectListEntry) => {
    setSelectedProjectId((prev) => {
      if (prev === entry.item.id) {
        return prev;
      }
      setSelectedRevisionId(entry.item.draft_revision_id ?? null);
      return entry.item.id;
    });
  }, []);

  const handleCloseHistory = useCallback(() => {
    setSelectedProjectId(null);
    setSelectedRevisionId(null);
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_PROJECT_FILTERS);
  }, []);

  const allEntries = loadState.phase === 'ready' ? loadState.entries : [];

  const filteredAndSortedEntries = useMemo(() => {
    const filtered = filterProjectEntries(allEntries, filters);
    return sortProjectEntries(filtered, sortKey);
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

  const filtersAreActive = hasActiveProjectFilters(filters);

  return (
    <CmsShell pageTitle="Projects" sectionBadge="M7.5 · Projects & Publishing">
      <div className="space-y-6">
        {/* Module Banner */}
        <section
          aria-labelledby="cms-projects-heading"
          className="overflow-hidden rounded-xl border border-border-strong bg-prussian text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark"
        >
          <div className="px-6 py-6 sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
                <FolderGit2 aria-hidden="true" className="h-4 w-4" />
                Projects Registry, Drafts &amp; Publishing
              </p>
              <span className="rounded-full border border-white/20 bg-prussian-elevated px-3 py-1 font-mono-tech text-[11px] uppercase tracking-wider text-ink-on-dark-muted">
                M7.3–M7.5
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h1
                  id="cms-projects-heading"
                  className="font-display text-2xl font-bold sm:text-3xl"
                >
                  Projects
                </h1>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-on-dark-muted">
                  Create and edit project drafts, inspect immutable{' '}
                  <code className="font-mono-tech text-xs text-ink-on-dark">content_revisions</code>{' '}
                  history, preview drafts privately, and publish validated snapshot builds cleanly.
                </p>
              </div>

              <Link
                to="/projects/new"
                className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-accent-hover motion-reduce:transition-none"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                New Project Draft
              </Link>
            </div>
          </div>
        </section>

        {/* Loading State */}
        {loadState.phase === 'loading' && (
          <section
            aria-label="Loading projects"
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary shadow-xs"
          >
            <Loader2
              aria-hidden="true"
              className="h-5 w-5 animate-spin text-accent motion-reduce:animate-none"
            />
            <span>Loading project records and active revision pointers…</span>
          </section>
        )}

        {/* Error State */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            aria-labelledby="projects-error-heading"
            className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <h2
                  id="projects-error-heading"
                  className="inline-flex items-center gap-2 font-display text-lg font-bold"
                >
                  <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0" />
                  Failed to load Projects
                </h2>
                <p>{loadState.error.message}</p>
              </div>
              <button
                type="button"
                onClick={triggerReload}
                className="inline-flex items-center gap-2 rounded-lg bg-red-900 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
                Retry loading projects
              </button>
            </div>
          </section>
        )}

        {/* Ready State */}
        {loadState.phase === 'ready' && (
          <>
            {/* Summary Metrics */}
            <section
              aria-label="Project status summary"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <ProjectSummaryStat
                label="Total Projects"
                value={stats.total}
                detail="All project items visible to owner"
              />
              <ProjectSummaryStat
                label="Published Live"
                value={stats.publishedLive}
                detail="Publicly enabled revision pointer"
              />
              <ProjectSummaryStat
                label="Pending Draft Edits"
                value={stats.pendingDrafts}
                detail="Draft differs from published pointer"
              />
              <ProjectSummaryStat
                label="Draft / Hidden / Archived"
                value={stats.draftOrHidden + stats.archived}
                detail={`${stats.draftOrHidden} draft/hidden · ${stats.archived} archived`}
              />
            </section>

            {/* Workspace Snapshot Status & Reconcile Control */}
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
                aria-labelledby="projects-empty-heading"
                className="rounded-xl border border-border-light bg-surface p-8 text-center shadow-xs"
              >
                <h2
                  id="projects-empty-heading"
                  className="font-display text-lg font-bold text-ink-primary"
                >
                  No projects recorded yet
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-ink-secondary">
                  The database does not currently contain any{' '}
                  <code className="font-mono-tech text-xs">content_type = &apos;project&apos;</code>{' '}
                  records.
                </p>
              </section>
            ) : (
              <>
                {/* Search, Filter & Sort Controls */}
                <section
                  aria-label="Search, filter, and sort projects"
                  className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-4"
                >
                  <div className="grid gap-4 md:grid-cols-12">
                    {/* Search */}
                    <div className="md:col-span-5">
                      <label
                        htmlFor="projects-search-input"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Search Projects
                      </label>
                      <div className="relative mt-1.5">
                        <Search
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary"
                        />
                        <input
                          id="projects-search-input"
                          type="search"
                          value={filters.search}
                          onChange={(e) =>
                            setFilters((prev) => ({ ...prev, search: e.target.value }))
                          }
                          placeholder="Title, slug, or category…"
                          className="w-full rounded-lg border border-border-strong bg-paper py-2 pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-tertiary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                        />
                      </div>
                    </div>

                    {/* Publication Status Filter */}
                    <div className="md:col-span-3">
                      <label
                        htmlFor="projects-status-filter"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Publication State
                      </label>
                      <select
                        id="projects-status-filter"
                        value={filters.publicationStatus}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            publicationStatus: e.target.value as CmsProjectPublicationFilter,
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      >
                        <option value="all">All states</option>
                        <option value="published_enabled">Published (Live)</option>
                        <option value="pending_draft">Draft changes pending</option>
                        <option value="draft_only">Draft only</option>
                        <option value="published_disabled">Published · Hidden</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>

                    {/* Category Filter */}
                    <div className="md:col-span-2">
                      <label
                        htmlFor="projects-category-filter"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Category
                      </label>
                      <select
                        id="projects-category-filter"
                        value={filters.category}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            category: e.target.value as CmsProjectCategoryFilter,
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      >
                        <option value="all">All categories</option>
                        {PROJECT_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Featured Filter */}
                    <div className="md:col-span-2">
                      <label
                        htmlFor="projects-featured-filter"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Featured
                      </label>
                      <select
                        id="projects-featured-filter"
                        value={filters.featured}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            featured: e.target.value as CmsProjectFeaturedFilter,
                          }))
                        }
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      >
                        <option value="all">All</option>
                        <option value="featured">Featured only</option>
                        <option value="non_featured">Catalogue only</option>
                      </select>
                    </div>
                  </div>

                  {/* Sort & Results Footer Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-light pt-3.5">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
                      <span role="status" aria-live="polite" className="font-mono-tech font-medium text-ink-primary">
                        Showing {filteredAndSortedEntries.length} of {allEntries.length} projects
                      </span>
                      <span className="hidden sm:inline text-ink-tertiary">
                        · Loaded {formatActivityTimestamp(loadState.loadedAt)}
                      </span>
                      {filtersAreActive && (
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-paper px-2.5 py-1 font-mono-tech text-xs font-medium text-ink-primary transition-colors hover:bg-stone motion-reduce:transition-none"
                        >
                          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                          Reset filters
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="projects-sort-select"
                        className="inline-flex items-center gap-1.5 font-mono-tech text-xs text-ink-tertiary"
                      >
                        <ArrowUpDown aria-hidden="true" className="h-3.5 w-3.5" />
                        Sort
                      </label>
                      <select
                        id="projects-sort-select"
                        value={sortKey}
                        onChange={(e) => setSortKey(e.target.value as CmsProjectSortKey)}
                        className="rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      >
                        <option value="display_order">Display order</option>
                        <option value="recent">Recently modified</option>
                        <option value="title_asc">Title (A–Z)</option>
                      </select>
                    </div>
                  </div>
                </section>

                {/* Filtered Empty Results State */}
                {filteredAndSortedEntries.length === 0 ? (
                  <section
                    aria-labelledby="projects-no-matches-heading"
                    className="rounded-xl border border-border-light bg-surface p-8 text-center shadow-xs"
                  >
                    <h2
                      id="projects-no-matches-heading"
                      className="font-display text-lg font-bold text-ink-primary"
                    >
                      No projects match the current filters
                    </h2>
                    <p className="mt-1.5 text-sm text-ink-secondary">
                      Try adjusting your search terms or clearing active publication, category, or
                      featured filters.
                    </p>
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark hover:bg-prussian-elevated"
                      >
                        <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                        Reset filters
                      </button>
                    </div>
                  </section>
                ) : (
                  <section
                    aria-labelledby="projects-list-heading"
                    className="overflow-hidden rounded-xl border border-border-light bg-surface shadow-xs"
                  >
                    <h2 id="projects-list-heading" className="sr-only">
                      Project Catalogue List
                    </h2>

                    {/* Desktop Table Layout */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-border-strong bg-paper font-mono-tech text-[11px] uppercase tracking-[0.1em] text-ink-tertiary">
                            <th scope="col" className="px-5 py-3 font-semibold">
                              Project &amp; Slugs
                            </th>
                            <th scope="col" className="px-4 py-3 font-semibold">
                              Category &amp; Plate
                            </th>
                            <th scope="col" className="px-4 py-3 font-semibold">
                              Publication Status
                            </th>
                            <th scope="col" className="px-4 py-3 font-semibold">
                              Revisions &amp; Updated
                            </th>
                            <th scope="col" className="px-5 py-3 text-right font-semibold">
                              History
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-light">
                          {filteredAndSortedEntries.map((entry) => {
                            const isSelected = selectedProject?.item.id === entry.item.id;
                            const hasMalformedDraft =
                              (entry.draftInspection?.validationIssues.length ?? 0) > 0;

                            return (
                              <tr
                                key={entry.item.id}
                                className={`transition-colors motion-reduce:transition-none ${
                                  isSelected ? 'bg-accent/5' : 'hover:bg-paper/60'
                                }`}
                              >
                                <td className="px-5 py-4 align-top">
                                  <p className="font-display font-bold text-ink-primary break-words">
                                    {entry.displayTitle}
                                  </p>
                                  {entry.publishedTitle &&
                                    entry.publishedTitle !== entry.displayTitle && (
                                      <p className="mt-0.5 text-xs text-ink-secondary break-words">
                                        Live title: {entry.publishedTitle}
                                      </p>
                                    )}
                                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono-tech text-xs text-ink-tertiary">
                                    <span>
                                      draft: <code className="text-ink-secondary">{entry.item.draft_slug ?? '—'}</code>
                                    </span>
                                    <span>
                                      live: <code className="text-ink-secondary">{entry.item.published_slug ?? '—'}</code>
                                    </span>
                                  </div>
                                </td>

                                <td className="px-4 py-4 align-top">
                                  <p className="font-medium text-ink-primary">
                                    {entry.category ?? 'Uncategorized'}
                                  </p>
                                  <div className="mt-1 flex items-center gap-2 text-xs text-ink-secondary">
                                    {entry.featured === true ? (
                                      <span className="inline-flex items-center gap-1 font-medium text-prussian">
                                        <Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-500 text-amber-600" />
                                        Featured
                                      </span>
                                    ) : entry.featured === false ? (
                                      <span>Catalogue</span>
                                    ) : (
                                      <span>—</span>
                                    )}
                                    <span className="font-mono-tech text-ink-tertiary">
                                      · Order #{entry.effectiveSortOrder}
                                    </span>
                                  </div>
                                </td>

                                <td className="px-4 py-4 align-top">
                                  <ProjectLifecycleBadges
                                    status={entry.status}
                                    hasMalformedPayload={hasMalformedDraft}
                                  />
                                </td>

                                <td className="px-4 py-4 align-top text-xs">
                                  <p className="font-mono-tech font-medium text-ink-primary">
                                    {formatPointerRevisionSummary(entry)}
                                  </p>
                                  <p className="mt-1 text-ink-secondary">
                                    {formatActivityTimestamp(entry.lastModifiedAt)}
                                  </p>
                                </td>

                                <td className="px-5 py-4 align-top text-right">
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                    <Link
                                      to={`/projects/${entry.item.id}/edit`}
                                      aria-label={`Edit draft for ${entry.displayTitle}`}
                                      className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                                    >
                                      <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                                      Edit
                                    </Link>
                                    <Link
                                      to={`/projects/${entry.item.id}/preview`}
                                      aria-label={`Preview draft for ${entry.displayTitle}`}
                                      className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                                    >
                                      <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                                      Preview
                                    </Link>
                                    <button
                                      type="button"
                                      onClick={() => handleInspectProject(entry)}
                                      aria-expanded={isSelected}
                                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none ${
                                        isSelected
                                          ? 'border-accent bg-accent text-white'
                                          : 'border-border-strong bg-paper text-ink-primary hover:bg-stone'
                                      }`}
                                    >
                                      <History aria-hidden="true" className="h-3.5 w-3.5" />
                                      Inspect revisions
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Card Layout */}
                    <ul className="divide-y divide-border-light md:hidden">
                      {filteredAndSortedEntries.map((entry) => {
                        const isSelected = selectedProject?.item.id === entry.item.id;
                        const hasMalformedDraft =
                          (entry.draftInspection?.validationIssues.length ?? 0) > 0;

                        return (
                          <li
                            key={entry.item.id}
                            className={`space-y-3 p-4 ${isSelected ? 'bg-accent/5' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-display text-base font-bold text-ink-primary break-words">
                                  {entry.displayTitle}
                                </p>
                                <p className="mt-0.5 font-mono-tech text-xs text-ink-tertiary break-all">
                                  /{entry.displaySlug || 'no-slug'} ·{' '}
                                  {entry.category ?? 'Uncategorized'}
                                </p>
                              </div>
                              <span className="shrink-0 font-mono-tech text-xs text-ink-tertiary">
                                #{entry.effectiveSortOrder}
                              </span>
                            </div>

                            <ProjectLifecycleBadges
                              status={entry.status}
                              hasMalformedPayload={hasMalformedDraft}
                            />

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                              <span className="font-mono-tech">
                                {formatPointerRevisionSummary(entry)}
                              </span>
                              <span>
                                {entry.featured === true ? 'Featured plate' : 'Catalogue'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <span className="text-xs text-ink-tertiary">
                                {formatActivityTimestamp(entry.lastModifiedAt)}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Link
                                  to={`/projects/${entry.item.id}/edit`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-primary no-underline"
                                >
                                  <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                                  Edit
                                </Link>
                                <Link
                                  to={`/projects/${entry.item.id}/preview`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-primary no-underline"
                                >
                                  <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                                  Preview
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleInspectProject(entry)}
                                  aria-expanded={isSelected}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                                    isSelected
                                      ? 'border-accent bg-accent text-white'
                                      : 'border-border-strong bg-paper text-ink-primary'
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
                                  itemDescription={entry.displayTitle}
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

                {/* Selected Project Revision History Panel */}
                {selectedProject && (
                  <ProjectRevisionHistoryPanel
                    project={selectedProject}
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
