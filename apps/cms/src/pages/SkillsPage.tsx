import {
  AlertTriangle,
  Edit3,
  Eye,
  FolderKanban,
  History,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ArchiveRestoreControl } from '../components/common/ArchiveRestoreControl';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import {
  SkillCategoryRevisionHistoryPanel,
  type SkillCategoryRevisionsLoadState,
} from '../components/skills/SkillCategoryRevisionHistoryPanel';
import {
  SkillRevisionHistoryPanel,
  type SkillRevisionsLoadState,
} from '../components/skills/SkillRevisionHistoryPanel';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import {
  DEFAULT_SKILL_CATEGORY_FILTERS,
  DEFAULT_SKILL_FILTERS,
  filterSkillCategoryEntries,
  filterSkillEntries,
  sortSkillCategoryEntries,
  sortSkillEntries,
  type CmsSkillCategoryFilterState,
  type CmsSkillCategoryListEntry,
  type CmsSkillFilterState,
  type CmsSkillListEntry,
  type CmsSkillsPublicationFilter,
  type CmsSkillsSortKey,
  type CmsSkillsVisibilityFilter,
} from '../lib/skillsManagement';
import {
  fetchCmsSkillCategoryRevisionsWithMemberships,
  fetchCmsSkillRevisions,
  fetchCmsSkillsWorkspace,
  type CmsSkillsWorkspaceData,
} from '../lib/skillsQueries';
import { formatActivityTimestamp } from '../lib/statusSummary';

type WorkspaceLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly workspace: CmsSkillsWorkspaceData }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

type ActiveTab = 'categories' | 'skills';

export function SkillsPage() {
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<WorkspaceLoadState>({ phase: 'loading' });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [activeTab, setActiveTab] = useState<ActiveTab>('categories');

  const [categoryFilters, setCategoryFilters] = useState<CmsSkillCategoryFilterState>(
    DEFAULT_SKILL_CATEGORY_FILTERS,
  );
  const [categorySort, setCategorySort] = useState<CmsSkillsSortKey>('display_order');

  const [skillFilters, setSkillFilters] = useState<CmsSkillFilterState>(DEFAULT_SKILL_FILTERS);
  const [skillSort, setSkillSort] = useState<CmsSkillsSortKey>('display_order');

  // Revision inspection state (for either Skill or Category)
  const [inspectedCategory, setInspectedCategory] =
    useState<CmsSkillCategoryListEntry | null>(null);
  const [categoryRevisionsState, setCategoryRevisionsState] =
    useState<SkillCategoryRevisionsLoadState>({ phase: 'loading' });
  const [selectedCategoryRevisionId, setSelectedCategoryRevisionId] = useState<string | null>(
    null,
  );

  const [inspectedSkill, setInspectedSkill] = useState<CmsSkillListEntry | null>(null);
  const [skillRevisionsState, setSkillRevisionsState] = useState<SkillRevisionsLoadState>({
    phase: 'loading',
  });
  const [selectedSkillRevisionId, setSelectedSkillRevisionId] = useState<string | null>(null);

  const [revisionRetryNonce, setRevisionRetryNonce] = useState(0);

  const listReqRef = useRef(0);
  const revReqRef = useRef(0);
  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  const triggerReload = useCallback(() => {
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId) {
      listReqRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++listReqRef.current;
    setLoadState({ phase: 'loading' });

    void fetchCmsSkillsWorkspace(client).then((res) => {
      if (cancelled || listReqRef.current !== reqId) {
        return;
      }
      if (!res.ok) {
        setLoadState({ phase: 'error', error: res.error });
        if (res.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }
      setLoadState({ phase: 'ready', workspace: res.data });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, reloadNonce, retryOwnerVerification, status]);

  // Load Category revision history with versioned memberships
  useEffect(() => {
    if (
      !inspectedCategory ||
      status !== 'authorized_owner' ||
      !client ||
      !authorizedUserId ||
      loadState.phase !== 'ready'
    ) {
      return;
    }

    let cancelled = false;
    const reqId = ++revReqRef.current;
    setCategoryRevisionsState({ phase: 'loading' });

    void fetchCmsSkillCategoryRevisionsWithMemberships(
      client,
      inspectedCategory,
      loadState.workspace.skills,
    ).then((res) => {
      if (cancelled || revReqRef.current !== reqId) {
        return;
      }
      if (!res.ok) {
        setCategoryRevisionsState({ phase: 'error', error: res.error });
        if (res.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }
      setCategoryRevisionsState({
        phase: 'ready',
        revisions: res.revisions,
        revisionMembershipsByRevId: res.revisionMembershipsByRevId,
      });
      setSelectedCategoryRevisionId((prev) => {
        if (prev && res.revisions.some((r) => r.id === prev)) {
          return prev;
        }
        return inspectedCategory.item.draft_revision_id ?? res.revisions[0]?.id ?? null;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    authorizedUserId,
    client,
    inspectedCategory,
    loadState,
    retryOwnerVerification,
    revisionRetryNonce,
    status,
  ]);

  // Load Individual Skill revision history
  useEffect(() => {
    if (!inspectedSkill || status !== 'authorized_owner' || !client || !authorizedUserId) {
      return;
    }

    let cancelled = false;
    const reqId = ++revReqRef.current;
    setSkillRevisionsState({ phase: 'loading' });

    void fetchCmsSkillRevisions(client, inspectedSkill.item.id).then((res) => {
      if (cancelled || revReqRef.current !== reqId) {
        return;
      }
      if (!res.ok) {
        setSkillRevisionsState({ phase: 'error', error: res.error });
        if (res.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }
      setSkillRevisionsState({ phase: 'ready', revisions: res.revisions });
      setSelectedSkillRevisionId((prev) => {
        if (prev && res.revisions.some((r) => r.id === prev)) {
          return prev;
        }
        return inspectedSkill.item.draft_revision_id ?? res.revisions[0]?.id ?? null;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    authorizedUserId,
    client,
    inspectedSkill,
    retryOwnerVerification,
    revisionRetryNonce,
    status,
  ]);

  const categories = useMemo(
    () => (loadState.phase === 'ready' ? loadState.workspace.categories : []),
    [loadState],
  );
  const skills = useMemo(
    () => (loadState.phase === 'ready' ? loadState.workspace.skills : []),
    [loadState],
  );

  const visibleCategories = useMemo(
    () =>
      sortSkillCategoryEntries(
        filterSkillCategoryEntries(categories, categoryFilters),
        categorySort,
      ),
    [categories, categoryFilters, categorySort],
  );

  const visibleSkills = useMemo(
    () => sortSkillEntries(filterSkillEntries(skills, skillFilters), skillSort),
    [skillFilters, skillSort, skills],
  );

  const openCategoryRevisions = (cat: CmsSkillCategoryListEntry) => {
    setInspectedSkill(null);
    setInspectedCategory(cat);
    setSelectedCategoryRevisionId(cat.item.draft_revision_id ?? cat.item.published_revision_id);
  };

  const openSkillRevisions = (sk: CmsSkillListEntry) => {
    setInspectedCategory(null);
    setInspectedSkill(sk);
    setSelectedSkillRevisionId(sk.item.draft_revision_id ?? sk.item.published_revision_id);
  };

  const hasActiveCategoryFilters =
    categoryFilters.search.trim().length > 0 ||
    categoryFilters.status !== 'all' ||
    categoryFilters.visibility !== 'all';

  const hasActiveSkillFilters =
    skillFilters.search.trim().length > 0 ||
    skillFilters.categoryId !== 'all' ||
    skillFilters.status !== 'all' ||
    skillFilters.visibility !== 'all';

  return (
    <CmsShell pageTitle="Skills & Categories" sectionBadge="M8.2 · Skills">
      <div className="space-y-6">
        {/* Module Header */}
        <section className="rounded-xl border border-border-light bg-surface px-5 py-6 shadow-xs sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-mono-tech uppercase tracking-[0.14em] text-accent">
                <Wrench aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Skills &amp; Category Membership Registry</span>
              </div>
              <h1 className="font-display text-2xl font-bold text-ink-primary sm:text-3xl">
                Skill Categories &amp; Technical Stack
              </h1>
              <p className="max-w-2xl text-sm text-ink-secondary">
                Manage Skill Categories (`skill_category`), individual Skills (`skill`), and
                ordered draft category memberships without altering published snapshot relationships
                until explicitly published.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/skills/categories/new"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3.5 py-2 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
                New Category
              </Link>
              <Link
                to="/skills/new"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                New Skill
              </Link>
            </div>
          </div>

          {loadState.phase === 'ready' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border-light pt-3 font-mono-tech text-xs text-ink-tertiary">
              <span>
                Showing {categories.length} categor{categories.length === 1 ? 'y' : 'ies'} and{' '}
                {skills.length} skill{skills.length === 1 ? '' : 's'}
              </span>
              <div className="flex items-center gap-3">
                <span>Loaded {formatActivityTimestamp(loadState.workspace.loadedAt)}</span>
                <button
                  type="button"
                  onClick={triggerReload}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-paper px-2.5 py-1 text-ink-primary hover:bg-stone"
                >
                  <RefreshCw aria-hidden="true" className="h-3 w-3" />
                  Refresh
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Workspace Snapshot Coordination */}
        {client && (
          <PublishWorkflowPanel
            mode="workspace"
            client={client}
            onDatabaseMutated={triggerReload}
            onAuthInvalid={retryOwnerVerification}
          />
        )}

        {/* Loading */}
        {loadState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary"
          >
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <span>Loading skill categories, skills, and memberships…</span>
          </div>
        )}

        {/* Query Error */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold">
                  Unable to load skills workspace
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
              Retry loading
            </button>
          </section>
        )}

        {/* Ready */}
        {loadState.phase === 'ready' && (
          <>
            {/* Tabs: Skill Categories vs Individual Skills */}
            <div
              role="tablist"
              aria-label="Skills workspace views"
              className="inline-flex rounded-xl border border-border-strong bg-surface p-1 shadow-xs"
            >
              <button
                type="button"
                role="tab"
                id="tab-categories"
                aria-selected={activeTab === 'categories'}
                aria-controls="panel-categories"
                onClick={() => setActiveTab('categories')}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'categories'
                    ? 'bg-prussian text-ink-on-dark shadow-xs'
                    : 'text-ink-secondary hover:bg-stone hover:text-ink-primary'
                }`}
              >
                <FolderKanban aria-hidden="true" className="h-3.5 w-3.5" />
                Skill Categories ({categories.length})
              </button>
              <button
                type="button"
                role="tab"
                id="tab-skills"
                aria-selected={activeTab === 'skills'}
                aria-controls="panel-skills"
                onClick={() => setActiveTab('skills')}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                  activeTab === 'skills'
                    ? 'bg-prussian text-ink-on-dark shadow-xs'
                    : 'text-ink-secondary hover:bg-stone hover:text-ink-primary'
                }`}
              >
                <Layers aria-hidden="true" className="h-3.5 w-3.5" />
                Individual Skills ({skills.length})
              </button>
            </div>

            {/* Panel 1: Skill Categories */}
            {activeTab === 'categories' && (
              <div
                id="panel-categories"
                role="tabpanel"
                aria-labelledby="tab-categories"
                className="space-y-4"
              >
                <section
                  aria-label="Category filters and sorting"
                  className="grid gap-3 rounded-xl border border-border-light bg-surface p-4 shadow-xs sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="cat-search"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Search Categories
                    </label>
                    <div className="relative mt-1">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary"
                      />
                      <input
                        id="cat-search"
                        type="search"
                        placeholder="Category name, description, or skill…"
                        value={categoryFilters.search}
                        onChange={(e) =>
                          setCategoryFilters((prev) => ({ ...prev, search: e.target.value }))
                        }
                        className="w-full rounded-lg border border-border-strong bg-paper py-2 pl-9 pr-3 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-3">
                    <label
                      htmlFor="cat-status-filter"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Publication State
                    </label>
                    <select
                      id="cat-status-filter"
                      value={categoryFilters.status}
                      onChange={(e) =>
                        setCategoryFilters((prev) => ({
                          ...prev,
                          status: e.target.value as CmsSkillsPublicationFilter,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    >
                      <option value="all">All states</option>
                      <option value="published_enabled">Published &amp; Enabled</option>
                      <option value="pending_draft">Pending Draft Changes</option>
                      <option value="draft_only">Draft Only</option>
                      <option value="published_disabled">Published (Disabled)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="cat-visibility-filter"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Draft Visibility
                    </label>
                    <select
                      id="cat-visibility-filter"
                      value={categoryFilters.visibility}
                      onChange={(e) =>
                        setCategoryFilters((prev) => ({
                          ...prev,
                          visibility: e.target.value as CmsSkillsVisibilityFilter,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    >
                      <option value="all">All</option>
                      <option value="enabled">Enabled</option>
                      <option value="hidden">Hidden</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="cat-sort"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Sort By
                    </label>
                    <select
                      id="cat-sort"
                      value={categorySort}
                      onChange={(e) => setCategorySort(e.target.value as CmsSkillsSortKey)}
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    >
                      <option value="display_order">Display Order</option>
                      <option value="name_asc">Name (A–Z)</option>
                      <option value="recent">Recently Updated</option>
                    </select>
                  </div>

                  {hasActiveCategoryFilters && (
                    <div className="flex justify-end sm:col-span-12">
                      <button
                        type="button"
                        onClick={() => setCategoryFilters(DEFAULT_SKILL_CATEGORY_FILTERS)}
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        Reset category filters
                      </button>
                    </div>
                  )}
                </section>

                {visibleCategories.length === 0 ? (
                  <section className="rounded-xl border border-border-light bg-surface p-8 text-center">
                    <h2 className="font-display text-lg font-bold text-ink-primary">
                      {categories.length === 0
                        ? 'No skill categories created yet'
                        : 'No matching skill categories'}
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {categories.length === 0
                        ? 'Create a Skill Category to organize published technical skills.'
                        : 'Adjust or reset filters to view existing skill categories.'}
                    </p>
                  </section>
                ) : (
                  <ul aria-label="Skill categories" className="space-y-3">
                    {visibleCategories.map((cat) => (
                      <li
                        key={cat.item.id}
                        className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded border border-border-light bg-paper px-2 py-0.5 font-mono-tech text-[11px] text-ink-tertiary">
                                Order #{cat.effectiveSortOrder}
                              </span>
                              <ProjectLifecycleBadges
                                status={cat.status}
                                hasMalformedPayload={
                                  cat.draftInspection
                                    ? cat.draftInspection.validationIssues.length > 0 &&
                                      cat.draftMembers.length > 0
                                    : false
                                }
                              />
                              <span
                                className={`rounded border px-2 py-0.5 font-mono-tech text-[11px] ${
                                  cat.item.draft_is_enabled === true
                                    ? 'border-viridian/30 bg-viridian/10 text-viridian'
                                    : 'border-amber-700/30 bg-amber-50 text-amber-900'
                                }`}
                              >
                                {cat.item.draft_is_enabled === true ? 'Enabled' : 'Hidden'}
                              </span>
                            </div>

                            <h2 className="font-display text-lg font-bold text-ink-primary">
                              {cat.displayName}
                            </h2>
                            {cat.displayDescription && (
                              <p className="text-sm text-ink-secondary">{cat.displayDescription}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openCategoryRevisions(cat)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-stone"
                            >
                              <History aria-hidden="true" className="h-3.5 w-3.5" />
                              Inspect Revisions
                            </button>
                            <Link
                              to={`/skills/categories/${cat.item.id}/preview`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                            >
                              <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian" />
                              Preview Draft
                            </Link>
                            <Link
                              to={`/skills/categories/${cat.item.id}/edit`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                            >
                              <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                              Edit Category
                            </Link>
                          </div>
                        </div>
                        {client && (
                          <div className="mt-2 border-t border-border-light pt-2">
                            <ArchiveRestoreControl
                              contentItemId={cat.item.id}
                              isArchived={Boolean(cat.item.archived_at)}
                              itemDescription={cat.item.draft_slug ?? 'this skill category'}
                              client={client}
                              onMutated={triggerReload}
                              onAuthInvalid={retryOwnerVerification}
                            />
                          </div>
                        )}

                        <div className="space-y-1.5 border-t border-border-light pt-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[11px] text-ink-tertiary">
                            <span>
                              Draft members ({cat.draftMembers.length}):{' '}
                              {cat.draftMembers.length === 0
                                ? 'None assigned'
                                : cat.draftMembers.map((m) => m.skillName).join(' · ')}
                            </span>
                            <span>
                              Draft{' '}
                              {cat.draftRevision ? `r${cat.draftRevision.revision_number}` : '—'} ·
                              Published{' '}
                              {cat.publishedRevision
                                ? `r${cat.publishedRevision.revision_number} (${cat.publishedMembers.length} member${cat.publishedMembers.length === 1 ? '' : 's'})`
                                : 'None'}{' '}
                              · Updated {formatActivityTimestamp(cat.lastModifiedAt)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Panel 2: Individual Skills */}
            {activeTab === 'skills' && (
              <div
                id="panel-skills"
                role="tabpanel"
                aria-labelledby="tab-skills"
                className="space-y-4"
              >
                <section
                  aria-label="Skill filters and sorting"
                  className="grid gap-3 rounded-xl border border-border-light bg-surface p-4 shadow-xs sm:grid-cols-12"
                >
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="skill-search"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Search Skills
                    </label>
                    <div className="relative mt-1">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary"
                      />
                      <input
                        id="skill-search"
                        type="search"
                        placeholder="Skill name, proficiency, category…"
                        value={skillFilters.search}
                        onChange={(e) =>
                          setSkillFilters((prev) => ({ ...prev, search: e.target.value }))
                        }
                        className="w-full rounded-lg border border-border-strong bg-paper py-2 pl-9 pr-3 text-sm text-ink-primary focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-3">
                    <label
                      htmlFor="skill-category-filter"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Category Filter
                    </label>
                    <select
                      id="skill-category-filter"
                      value={skillFilters.categoryId}
                      onChange={(e) =>
                        setSkillFilters((prev) => ({ ...prev, categoryId: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    >
                      <option value="all">All categories</option>
                      {categories.map((cat) => (
                        <option key={cat.item.id} value={cat.item.id}>
                          {cat.displayName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="skill-status-filter"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Status
                    </label>
                    <select
                      id="skill-status-filter"
                      value={skillFilters.status}
                      onChange={(e) =>
                        setSkillFilters((prev) => ({
                          ...prev,
                          status: e.target.value as CmsSkillsPublicationFilter,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    >
                      <option value="all">All states</option>
                      <option value="published_enabled">Published &amp; Enabled</option>
                      <option value="pending_draft">Pending Draft Changes</option>
                      <option value="draft_only">Draft Only</option>
                      <option value="published_disabled">Published (Disabled)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  <div className="sm:col-span-1">
                    <label
                      htmlFor="skill-visibility-filter"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Visibility
                    </label>
                    <select
                      id="skill-visibility-filter"
                      value={skillFilters.visibility}
                      onChange={(e) =>
                        setSkillFilters((prev) => ({
                          ...prev,
                          visibility: e.target.value as CmsSkillsVisibilityFilter,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-2 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    >
                      <option value="all">All</option>
                      <option value="enabled">Enabled</option>
                      <option value="hidden">Hidden</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="skill-sort"
                      className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                    >
                      Sort By
                    </label>
                    <select
                      id="skill-sort"
                      value={skillSort}
                      onChange={(e) => setSkillSort(e.target.value as CmsSkillsSortKey)}
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    >
                      <option value="display_order">Display Order</option>
                      <option value="name_asc">Name (A–Z)</option>
                      <option value="recent">Recently Updated</option>
                    </select>
                  </div>

                  {hasActiveSkillFilters && (
                    <div className="flex justify-end sm:col-span-12">
                      <button
                        type="button"
                        onClick={() => setSkillFilters(DEFAULT_SKILL_FILTERS)}
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        Reset skill filters
                      </button>
                    </div>
                  )}
                </section>

                {visibleSkills.length === 0 ? (
                  <section className="rounded-xl border border-border-light bg-surface p-8 text-center">
                    <h2 className="font-display text-lg font-bold text-ink-primary">
                      {skills.length === 0 ? 'No skills created yet' : 'No matching skills'}
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {skills.length === 0
                        ? 'Create individual Skill records to assign inside Skill Categories.'
                        : 'Adjust or reset filters to view existing skills.'}
                    </p>
                  </section>
                ) : (
                  <ul aria-label="Individual skills" className="space-y-3">
                    {visibleSkills.map((sk) => (
                      <li
                        key={sk.item.id}
                        className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded border border-border-light bg-paper px-2 py-0.5 font-mono-tech text-[11px] text-ink-tertiary">
                                Order #{sk.effectiveSortOrder}
                              </span>
                              <ProjectLifecycleBadges
                                status={sk.status}
                                hasMalformedPayload={
                                  sk.draftInspection
                                    ? sk.draftInspection.validationIssues.length > 0
                                    : false
                                }
                              />
                              <span
                                className={`rounded border px-2 py-0.5 font-mono-tech text-[11px] ${
                                  sk.item.draft_is_enabled === true
                                    ? 'border-viridian/30 bg-viridian/10 text-viridian'
                                    : 'border-amber-700/30 bg-amber-50 text-amber-900'
                                }`}
                              >
                                {sk.item.draft_is_enabled === true ? 'Enabled' : 'Hidden'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-baseline gap-2">
                              <h2 className="font-display text-lg font-bold text-ink-primary">
                                {sk.displayName}
                              </h2>
                              {sk.displayProficiency && (
                                <span className="rounded border border-border-light bg-paper px-2 py-0.5 font-mono-tech text-xs text-ink-secondary">
                                  {sk.displayProficiency}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-ink-secondary">
                              Categories:{' '}
                              {sk.associatedCategoryNames.length > 0
                                ? sk.associatedCategoryNames.join(', ')
                                : 'Unassigned'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openSkillRevisions(sk)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-stone"
                            >
                              <History aria-hidden="true" className="h-3.5 w-3.5" />
                              Inspect Revisions
                            </button>
                            <Link
                              to={`/skills/${sk.item.id}/preview`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                            >
                              <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian" />
                              Preview Draft
                            </Link>
                            <Link
                              to={`/skills/${sk.item.id}/edit`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
                            >
                              <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                              Edit Skill
                            </Link>
                          </div>
                        </div>
                        {client && (
                          <div className="mt-2 border-t border-border-light pt-2">
                            <ArchiveRestoreControl
                              contentItemId={sk.item.id}
                              isArchived={Boolean(sk.item.archived_at)}
                              itemDescription={sk.displayName}
                              client={client}
                              onMutated={triggerReload}
                              onAuthInvalid={retryOwnerVerification}
                            />
                          </div>
                        )}

                        <div className="border-t border-border-light pt-2 font-mono-tech text-[11px] text-ink-tertiary">
                          Draft {sk.draftRevision ? `r${sk.draftRevision.revision_number}` : '—'} ·
                          Published{' '}
                          {sk.publishedRevision ? `r${sk.publishedRevision.revision_number}` : 'None'}{' '}
                          · Updated {formatActivityTimestamp(sk.lastModifiedAt)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Category Revision Inspection Panel */}
            {inspectedCategory && (
              <SkillCategoryRevisionHistoryPanel
                category={inspectedCategory}
                revisionsState={categoryRevisionsState}
                selectedRevisionId={selectedCategoryRevisionId}
                onSelectRevision={setSelectedCategoryRevisionId}
                onRetryRevisions={() => setRevisionRetryNonce((prev) => prev + 1)}
                onClose={() => setInspectedCategory(null)}
                currentUser={user}
              />
            )}

            {/* Individual Skill Revision Inspection Panel */}
            {inspectedSkill && (
              <SkillRevisionHistoryPanel
                skill={inspectedSkill}
                revisionsState={skillRevisionsState}
                selectedRevisionId={selectedSkillRevisionId}
                onSelectRevision={setSelectedSkillRevisionId}
                onRetryRevisions={() => setRevisionRetryNonce((prev) => prev + 1)}
                onClose={() => setInspectedSkill(null)}
                currentUser={user}
              />
            )}
          </>
        )}
      </div>
    </CmsShell>
  );
}
