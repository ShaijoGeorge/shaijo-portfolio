import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectRelationshipsEditor } from '../components/projects/ProjectRelationshipsEditor';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import type { InvokePublishWorkflowOutcome } from '../lib/publishQueries';
import {
  SUPPORTED_DIAGRAM_KEYS,
  SUPPORTED_PROJECT_CATEGORIES,
  SUPPORTED_PROJECT_TYPES,
  buildAndValidateProjectDraftPayload,
  createEmptyProjectDraftForm,
  initializeFormFromProjectDraft,
  type CmsMediaAssetOption,
  type CmsSkillOption,
  type LegacyPayloadNotice,
  type ProjectDraftFormValues,
} from '../lib/projectEditor';
import {
  fetchProjectEditorBundle,
  saveProjectDraft,
  type SaveProjectDraftError,
} from '../lib/projectEditorQueries';
import { classifyContentItem } from '../lib/statusSummary';
import type { CmsProjectItemRow, CmsProjectRevisionRow } from '../lib/projectManagement';

type EditorLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly projectItem: CmsProjectItemRow | null;
      readonly draftRevision: CmsProjectRevisionRow | null;
      readonly publishedRevision: CmsProjectRevisionRow | null;
      readonly availableSkills: readonly CmsSkillOption[];
      readonly mediaAssets: readonly CmsMediaAssetOption[];
      readonly legacyNotice: LegacyPayloadNotice | null;
    }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface LocationBannerState {
  readonly savedRevisionNumber?: number;
}

export function ProjectEditorPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const isCreateMode = !projectId;
  const navigate = useNavigate();
  const location = useLocation();
  const { status, client, user, retryOwnerVerification } = useAuth();

  const [loadState, setLoadState] = useState<EditorLoadState>({ phase: 'loading' });
  const [formValues, setFormValues] = useState<ProjectDraftFormValues>(createEmptyProjectDraftForm);
  const [expectedDraftRevisionId, setExpectedDraftRevisionId] = useState<string | null>(null);
  const [currentDraftRevisionNumber, setCurrentDraftRevisionNumber] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isDirty, setIsDirty] = useState(false);

  const [validationErrors, setValidationErrors] = useState<readonly string[]>([]);
  const [saveError, setSaveError] = useState<SaveProjectDraftError | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(() => {
    const state = location.state as LocationBannerState | null;
    if (state && typeof state.savedRevisionNumber === 'number') {
      return `Created new project draft and saved immutable Revision #${state.savedRevisionNumber}.`;
    }
    return null;
  });
  const [isSaving, setIsSaving] = useState(false);
  const [publishOutcome, setPublishOutcome] =
    useState<InvokePublishWorkflowOutcome | null>(null);

  const loadRequestIdRef = useRef(0);
  const inFlightSaveRef = useRef(false);
  const authorizedUserId = status === 'authorized_owner' ? user?.id ?? null : null;

  useEffect(() => {
    setPublishOutcome(null);
  }, [projectId]);

  const triggerReload = useCallback(() => {
    setSaveError(null);
    setValidationErrors([]);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !authorizedUserId) {
      loadRequestIdRef.current += 1;
      setLoadState({ phase: 'loading' });
      return;
    }

    let cancelled = false;
    const reqId = ++loadRequestIdRef.current;
    setLoadState({ phase: 'loading' });

    void fetchProjectEditorBundle(client, projectId ?? null).then((res) => {
      if (cancelled || loadRequestIdRef.current !== reqId) {
        return;
      }

      if (!res.ok) {
        if (res.notFound) {
          setLoadState({ phase: 'not_found' });
          return;
        }
        setLoadState({ phase: 'error', error: res.error });
        if (res.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }

      const {
        projectItem,
        draftRevision,
        publishedRevision,
        linkedSkillIds,
        linkedMedia,
        availableSkills,
        mediaAssets,
      } = res.data;

      if (!projectItem) {
        setFormValues(createEmptyProjectDraftForm());
        setExpectedDraftRevisionId(null);
        setCurrentDraftRevisionNumber(null);
        setIsDirty(false);
        setLoadState({
          phase: 'ready',
          projectItem: null,
          draftRevision: null,
          publishedRevision: null,
          availableSkills,
          mediaAssets,
          legacyNotice: null,
        });
        return;
      }

      const { values, legacyNotice } = initializeFormFromProjectDraft({
        item: projectItem,
        draftRevision,
        linkedSkillIds,
        linkedMedia,
      });

      setFormValues(values);
      setExpectedDraftRevisionId(projectItem.draft_revision_id);
      setCurrentDraftRevisionNumber(draftRevision?.revision_number ?? null);
      setIsDirty(false);
      setLoadState({
        phase: 'ready',
        projectItem,
        draftRevision,
        publishedRevision,
        availableSkills,
        mediaAssets,
        legacyNotice,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, projectId, reloadNonce, retryOwnerVerification, status]);

  const updateField = useCallback(
    <K extends keyof ProjectDraftFormValues>(key: K, value: ProjectDraftFormValues[K]) => {
      setIsDirty(true);
      setSavedNotice(null);
      setFormValues((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const handleSaveDraft = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!client || loadState.phase !== 'ready' || inFlightSaveRef.current) {
      return;
    }

    if (loadState.projectItem?.archived_at) {
      return;
    }

    setValidationErrors([]);
    setSaveError(null);
    setSavedNotice(null);

    const validationTargetId = loadState.projectItem?.id ?? 'new-project-draft';
    const built = buildAndValidateProjectDraftPayload(formValues, validationTargetId);
    if (!built.ok) {
      setValidationErrors(built.issues);
      return;
    }

    inFlightSaveRef.current = true;
    setIsSaving(true);

    try {
      const result = await saveProjectDraft(client, {
        contentItemId: loadState.projectItem?.id ?? null,
        expectedDraftRevisionId,
        payload: built.payload,
        draftSlug: built.draftSlug,
        draftSortOrder: built.draftSortOrder,
        draftIsEnabled: built.draftIsEnabled,
        skillItemIds: formValues.selectedSkillIds,
        mediaLinks: formValues.mediaLinks,
      });

      if (!result.ok) {
        setSaveError(result.error);
        if (result.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }

      const saved = result.data;
      setExpectedDraftRevisionId(saved.revision_id);
      setCurrentDraftRevisionNumber(saved.revision_number);
      setIsDirty(false);
      setValidationErrors([]);
      setSaveError(null);
      setSavedNotice(
        `Saved immutable draft Revision #${saved.revision_number} (${saved.draft_slug ?? built.draftSlug}). Published content remains untouched.`,
      );

      if (isCreateMode) {
        navigate(`/projects/${saved.content_item_id}/edit`, {
          replace: true,
          state: { savedRevisionNumber: saved.revision_number },
        });
      }
    } finally {
      inFlightSaveRef.current = false;
      setIsSaving(false);
    }
  };

  const pageTitle = isCreateMode
    ? 'New Project Draft'
    : loadState.phase === 'ready' && formValues.title
      ? `Edit · ${formValues.title}`
      : 'Edit Project Draft';

  const isArchived =
    loadState.phase === 'ready' && loadState.projectItem?.archived_at != null;

  return (
    <CmsShell pageTitle={pageTitle} sectionBadge="M7.5 · Editor & Publishing">
      <div className="space-y-6">
        {/* Top Action & Breadcrumb Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong bg-prussian px-5 py-5 text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark sm:px-6">
          <div className="min-w-0">
            <Link
              to="/projects"
              className="inline-flex items-center gap-1.5 font-mono-tech text-xs text-ink-on-dark-muted no-underline hover:text-white"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Back to Projects
            </Link>
            <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              {isCreateMode ? 'Create Project Draft' : 'Edit Project Draft'}
            </h1>
            <p className="mt-1 text-xs text-ink-on-dark-muted">
              Draft saves create immutable revisions without altering public pointers. Use Trusted
              Publishing below to promote revisions and rebuild published snapshots.
            </p>
          </div>

          {!isCreateMode && projectId && loadState.phase === 'ready' && loadState.projectItem && (
            <Link
              to={`/projects/${projectId}/preview`}
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-prussian-elevated px-4 py-2 text-xs font-semibold text-ink-on-dark no-underline hover:bg-white/10"
            >
              <Eye aria-hidden="true" className="h-4 w-4 text-viridian-light" />
              Preview Draft
            </Link>
          )}
        </div>

        {/* Loading State */}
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
            <span>Loading draft editor and relationship catalogs…</span>
          </div>
        )}

        {/* Not Found State */}
        {loadState.phase === 'not_found' && (
          <section
            role="alert"
            className="rounded-xl border border-border-strong bg-surface p-6 text-sm text-ink-secondary shadow-xs"
          >
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Project draft not found
            </h2>
            <p className="mt-1.5">
              No project item matching <code className="font-mono-tech">{projectId}</code> exists
              in this studio database.
            </p>
            <Link
              to="/projects"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark no-underline"
            >
              Return to Projects
            </Link>
          </section>
        )}

        {/* Query Error State */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold">Failed to load project editor</h2>
                <p className="mt-1">{loadState.error.message}</p>
              </div>
              <button
                type="button"
                onClick={triggerReload}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
              >
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Retry loading editor
              </button>
            </div>
          </section>
        )}

        {/* Ready Form */}
        {loadState.phase === 'ready' && (
          <>
            {!isCreateMode && client && loadState.projectItem && (
              <PublishWorkflowPanel
                mode="project"
                client={client}
                projectItem={loadState.projectItem}
                draftRevision={loadState.draftRevision}
                publishedRevision={loadState.publishedRevision}
                currentDraftRevisionId={expectedDraftRevisionId}
                currentDraftRevisionNumber={currentDraftRevisionNumber}
                isDirty={isDirty}
                hasLegacyIssues={Boolean(loadState.legacyNotice?.hasLegacyIssues)}
                externalOutcome={publishOutcome}
                onOutcomeChange={setPublishOutcome}
                onDatabaseMutated={triggerReload}
                onAuthInvalid={retryOwnerVerification}
              />
            )}

            <form onSubmit={handleSaveDraft} noValidate className="space-y-6">
            {/* Pointer Metadata Status Card */}
            <section
              aria-label="Draft pointer metadata"
              className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {loadState.projectItem ? (
                    <ProjectLifecycleBadges
                      status={classifyContentItem(loadState.projectItem)}
                      hasMalformedPayload={loadState.legacyNotice?.hasLegacyIssues}
                    />
                  ) : (
                    <span className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 font-mono-tech text-xs font-semibold text-accent">
                      Unsaved New Draft
                    </span>
                  )}
                  {isDirty && (
                    <span className="rounded-full border border-amber-700/30 bg-amber-50 px-2.5 py-0.5 font-mono-tech text-xs font-medium text-amber-900">
                      Unsaved changes
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 font-mono-tech text-xs text-ink-secondary">
                  <span>
                    Draft revision:{' '}
                    {currentDraftRevisionNumber !== null
                      ? `r${currentDraftRevisionNumber}`
                      : 'None yet'}
                  </span>
                  <span>
                    Published revision:{' '}
                    {loadState.publishedRevision
                      ? `r${loadState.publishedRevision.revision_number} (${loadState.projectItem?.published_slug ?? '—'})`
                      : 'Not published'}
                  </span>
                </div>
              </div>

              {isArchived && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-lg border border-border-strong bg-stone p-3.5 text-xs text-ink-primary"
                >
                  <Archive aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    This project item is archived (<code className="font-mono-tech">archived_at</code>{' '}
                    set). Draft saves are blocked by database policy.
                  </span>
                </div>
              )}

              {loadState.legacyNotice?.hasLegacyIssues && (
                <div
                  role="status"
                  className="rounded-lg border border-amber-700/30 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5"
                >
                  <p className="inline-flex items-center gap-1.5 font-semibold">
                    <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                    Existing revision uses legacy or incomplete fields (preserved read-only on load):
                  </p>
                  {loadState.legacyNotice.extraLegacyKeys.length > 0 && (
                    <p>
                      Extra unrecognized keys present in stored revision:{' '}
                      <code className="font-mono-tech">
                        {loadState.legacyNotice.extraLegacyKeys.join(', ')}
                      </code>
                    </p>
                  )}
                  <ul className="list-disc space-y-0.5 pl-5">
                    {loadState.legacyNotice.validationIssues.slice(0, 6).map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              {savedNotice && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-viridian/30 bg-viridian/10 p-3.5 text-xs font-medium text-viridian"
                >
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                    {savedNotice}
                  </span>
                  {loadState.projectItem && isDirty && (
                    <span className="text-ink-secondary">Additional unsaved edits pending.</span>
                  )}
                </div>
              )}

              {saveError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300 bg-red-50 p-4 text-xs text-red-900 space-y-2"
                >
                  <p className="font-semibold">
                    {saveError.kind === 'stale_conflict'
                      ? 'Stale Draft Revision Conflict'
                      : 'Failed to save draft'}
                  </p>
                  <p>{saveError.message}</p>
                  {saveError.kind === 'stale_conflict' && (
                    <button
                      type="button"
                      onClick={triggerReload}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-900 px-3 py-1.5 font-semibold text-white hover:bg-red-800"
                    >
                      <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                      Reload latest draft
                    </button>
                  )}
                </div>
              )}

              {validationErrors.length > 0 && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300 bg-red-50 p-4 text-xs text-red-900 space-y-1.5"
                >
                  <p className="font-semibold">
                    Fix the following schema validation issues before saving:
                  </p>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {validationErrors.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Section 1: Identity, Routing & Draft Metadata */}
            <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-4">
              <h2 className="font-display text-lg font-bold text-ink-primary">
                Identity &amp; Draft Pointer Metadata
              </h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="editor-project-title"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Title *
                  </label>
                  <input
                    id="editor-project-title"
                    type="text"
                    required
                    disabled={isArchived}
                    value={formValues.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-slug"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Draft Slug *
                  </label>
                  <input
                    id="editor-project-slug"
                    type="text"
                    required
                    disabled={isArchived}
                    value={formValues.draftSlug}
                    onChange={(e) => updateField('draftSlug', e.target.value)}
                    placeholder="lowercase-hyphenated-slug"
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="editor-project-subtitle"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Subtitle *
                  </label>
                  <input
                    id="editor-project-subtitle"
                    type="text"
                    required
                    disabled={isArchived}
                    value={formValues.subtitle}
                    onChange={(e) => updateField('subtitle', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-category"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Category *
                  </label>
                  <select
                    id="editor-project-category"
                    disabled={isArchived}
                    value={formValues.category}
                    onChange={(e) =>
                      updateField('category', e.target.value as ProjectDraftFormValues['category'])
                    }
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  >
                    {SUPPORTED_PROJECT_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="editor-project-type"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Project Type (optional)
                  </label>
                  <select
                    id="editor-project-type"
                    disabled={isArchived}
                    value={formValues.projectType}
                    onChange={(e) =>
                      updateField(
                        'projectType',
                        e.target.value as ProjectDraftFormValues['projectType'],
                      )
                    }
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  >
                    <option value="">Not specified</option>
                    {SUPPORTED_PROJECT_TYPES.map((typeVal) => (
                      <option key={typeVal} value={typeVal}>
                        {typeVal}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="editor-project-role"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Role (optional)
                  </label>
                  <input
                    id="editor-project-role"
                    type="text"
                    disabled={isArchived}
                    value={formValues.role}
                    onChange={(e) => updateField('role', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-period"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Period Label (optional)
                  </label>
                  <input
                    id="editor-project-period"
                    type="text"
                    disabled={isArchived}
                    value={formValues.periodLabel}
                    onChange={(e) => updateField('periodLabel', e.target.value)}
                    placeholder="e.g. 2024 – 2025"
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-start-date"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Start Date (YYYY-MM optional)
                  </label>
                  <input
                    id="editor-project-start-date"
                    type="text"
                    disabled={isArchived}
                    value={formValues.startDate}
                    onChange={(e) => updateField('startDate', e.target.value)}
                    placeholder="2024-09"
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-end-date"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    End Date (YYYY-MM optional)
                  </label>
                  <input
                    id="editor-project-end-date"
                    type="text"
                    disabled={isArchived}
                    value={formValues.endDate}
                    onChange={(e) => updateField('endDate', e.target.value)}
                    placeholder="2025-06"
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-sort-order"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Draft Display Order *
                  </label>
                  <input
                    id="editor-project-sort-order"
                    type="number"
                    min={0}
                    step={1}
                    disabled={isArchived}
                    value={formValues.draftSortOrder}
                    onChange={(e) => updateField('draftSortOrder', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div className="flex flex-col justify-end gap-2 pt-2">
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-ink-primary">
                    <input
                      type="checkbox"
                      disabled={isArchived}
                      checked={formValues.featured}
                      onChange={(e) => updateField('featured', e.target.checked)}
                      className="h-4 w-4 rounded border-border-strong text-accent focus:ring-accent"
                    />
                    Featured architectural plate
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="checkbox"
                      disabled={isArchived}
                      checked={formValues.draftIsEnabled}
                      onChange={(e) => updateField('draftIsEnabled', e.target.checked)}
                      className="h-4 w-4 rounded border-border-strong text-accent focus:ring-accent"
                    />
                    Draft visibility enabled (`draft_is_enabled` only)
                  </label>
                </div>
              </div>
            </section>

            {/* Section 2: Summary, Highlights & Authoritative Stack */}
            <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-5">
              <h2 className="font-display text-lg font-bold text-ink-primary">
                Architecture Overview &amp; Technology Stack
              </h2>

              <div>
                <label
                  htmlFor="editor-project-summary"
                  className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                >
                  Executive Summary *
                </label>
                <textarea
                  id="editor-project-summary"
                  rows={3}
                  required
                  disabled={isArchived}
                  value={formValues.summary}
                  onChange={(e) => updateField('summary', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
              </div>

              {/* Architecture Highlights */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Architecture Highlights *
                  </span>
                  <button
                    type="button"
                    disabled={isArchived}
                    onClick={() =>
                      updateField('architectureHighlights', [
                        ...formValues.architectureHighlights,
                        '',
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-paper px-2.5 py-1 text-xs font-semibold text-ink-primary hover:bg-stone disabled:opacity-50"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    Add highlight
                  </button>
                </div>
                {formValues.architectureHighlights.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Architecture highlight ${idx + 1}`}
                      disabled={isArchived}
                      value={item}
                      onChange={(e) => {
                        const next = [...formValues.architectureHighlights];
                        next[idx] = e.target.value;
                        updateField('architectureHighlights', next);
                      }}
                      className="flex-1 rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                    />
                    {formValues.architectureHighlights.length > 1 && (
                      <button
                        type="button"
                        disabled={isArchived}
                        aria-label={`Remove highlight ${idx + 1}`}
                        onClick={() =>
                          updateField(
                            'architectureHighlights',
                            formValues.architectureHighlights.filter((_, i) => i !== idx),
                          )
                        }
                        className="rounded-lg border border-red-300 bg-red-50 p-2 text-red-900 hover:bg-red-100 disabled:opacity-50"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Authoritative Stack */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Authoritative Project Stack Labels (`ProjectItem.stack`) *
                  </span>
                  <button
                    type="button"
                    disabled={isArchived}
                    onClick={() => updateField('stack', [...formValues.stack, ''])}
                    className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-paper px-2.5 py-1 text-xs font-semibold text-ink-primary hover:bg-stone disabled:opacity-50"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    Add technology
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {formValues.stack.map((tech, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Stack label ${idx + 1}`}
                        disabled={isArchived}
                        value={tech}
                        onChange={(e) => {
                          const next = [...formValues.stack];
                          next[idx] = e.target.value;
                          updateField('stack', next);
                        }}
                        className="flex-1 rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-xs text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      />
                      {formValues.stack.length > 1 && (
                        <button
                          type="button"
                          disabled={isArchived}
                          aria-label={`Remove stack label ${idx + 1}`}
                          onClick={() =>
                            updateField(
                              'stack',
                              formValues.stack.filter((_, i) => i !== idx),
                            )
                          }
                          className="rounded-lg border border-red-300 bg-red-50 p-2 text-red-900 hover:bg-red-100 disabled:opacity-50"
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Section 3: Case Study Details */}
            <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-4">
              <h2 className="font-display text-lg font-bold text-ink-primary">
                Case Study Narrative
              </h2>

              <div>
                <label
                  htmlFor="editor-project-problem"
                  className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                >
                  Engineering Problem *
                </label>
                <textarea
                  id="editor-project-problem"
                  rows={3}
                  required
                  disabled={isArchived}
                  value={formValues.caseStudyProblem}
                  onChange={(e) => updateField('caseStudyProblem', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
              </div>

              <div>
                <label
                  htmlFor="editor-project-solution"
                  className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                >
                  System Architecture &amp; Solution *
                </label>
                <textarea
                  id="editor-project-solution"
                  rows={3}
                  required
                  disabled={isArchived}
                  value={formValues.caseStudySolution}
                  onChange={(e) => updateField('caseStudySolution', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Key Mechanisms *
                  </span>
                  <button
                    type="button"
                    disabled={isArchived}
                    onClick={() =>
                      updateField('caseStudyMechanisms', [
                        ...formValues.caseStudyMechanisms,
                        { label: '', detail: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-paper px-2.5 py-1 text-xs font-semibold text-ink-primary hover:bg-stone disabled:opacity-50"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    Add mechanism
                  </button>
                </div>

                {formValues.caseStudyMechanisms.map((mech, idx) => (
                  <div
                    key={idx}
                    className="grid gap-3 rounded-lg border border-border-light bg-paper p-3.5 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-4">
                      <label className="block font-mono-tech text-[11px] uppercase text-ink-tertiary">
                        Label
                      </label>
                      <input
                        type="text"
                        aria-label={`Mechanism ${idx + 1} label`}
                        disabled={isArchived}
                        value={mech.label}
                        onChange={(e) => {
                          const next = [...formValues.caseStudyMechanisms];
                          next[idx] = { ...next[idx], label: e.target.value };
                          updateField('caseStudyMechanisms', next);
                        }}
                        className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label className="block font-mono-tech text-[11px] uppercase text-ink-tertiary">
                        Detail
                      </label>
                      <input
                        type="text"
                        aria-label={`Mechanism ${idx + 1} detail`}
                        disabled={isArchived}
                        value={mech.detail}
                        onChange={(e) => {
                          const next = [...formValues.caseStudyMechanisms];
                          next[idx] = { ...next[idx], detail: e.target.value };
                          updateField('caseStudyMechanisms', next);
                        }}
                        className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                      />
                    </div>
                    <div className="flex items-end justify-end sm:col-span-1">
                      {formValues.caseStudyMechanisms.length > 1 && (
                        <button
                          type="button"
                          disabled={isArchived}
                          aria-label={`Remove mechanism ${idx + 1}`}
                          onClick={() =>
                            updateField(
                              'caseStudyMechanisms',
                              formValues.caseStudyMechanisms.filter((_, i) => i !== idx),
                            )
                          }
                          className="rounded-lg border border-red-300 bg-red-50 p-2 text-red-900 hover:bg-red-100 disabled:opacity-50"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Section 4: Visuals, Links & SEO */}
            <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-4">
              <h2 className="font-display text-lg font-bold text-ink-primary">
                Links, Visual Metadata &amp; SEO (Optional)
              </h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="editor-project-repo-url"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Repository URL (https:)
                  </label>
                  <input
                    id="editor-project-repo-url"
                    type="url"
                    disabled={isArchived}
                    value={formValues.repositoryUrl}
                    onChange={(e) => updateField('repositoryUrl', e.target.value)}
                    placeholder="https://github.com/..."
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-xs text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-live-url"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Live Deployment URL (https:)
                  </label>
                  <input
                    id="editor-project-live-url"
                    type="url"
                    disabled={isArchived}
                    value={formValues.liveUrl}
                    onChange={(e) => updateField('liveUrl', e.target.value)}
                    placeholder="https://..."
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-xs text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editor-project-diagram"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    Architecture Diagram Component
                  </label>
                  <select
                    id="editor-project-diagram"
                    disabled={isArchived}
                    value={formValues.diagramKey}
                    onChange={(e) =>
                      updateField(
                        'diagramKey',
                        e.target.value as ProjectDraftFormValues['diagramKey'],
                      )
                    }
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  >
                    <option value="">None</option>
                    {SUPPORTED_DIAGRAM_KEYS.map((diag) => (
                      <option key={diag} value={diag}>
                        {diag}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="editor-project-seo-title"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    SEO Title Override
                  </label>
                  <input
                    id="editor-project-seo-title"
                    type="text"
                    disabled={isArchived}
                    value={formValues.seoTitle}
                    onChange={(e) => updateField('seoTitle', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="editor-project-seo-description"
                    className="block font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary"
                  >
                    SEO Description Override
                  </label>
                  <input
                    id="editor-project-seo-description"
                    type="text"
                    disabled={isArchived}
                    value={formValues.seoDescription}
                    onChange={(e) => updateField('seoDescription', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>
              </div>

              {/* Cover Media Metadata Fields */}
              <div className="rounded-lg border border-border-light bg-paper p-4 space-y-3">
                <p className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
                  Inline Cover Media Reference (`payload.coverMedia` — optional)
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="editor-cover-id"
                      className="block font-mono-tech text-[11px] text-ink-tertiary"
                    >
                      Media ID
                    </label>
                    <input
                      id="editor-cover-id"
                      type="text"
                      disabled={isArchived}
                      value={formValues.coverMedia.id}
                      onChange={(e) =>
                        updateField('coverMedia', {
                          ...formValues.coverMedia,
                          id: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 font-mono-tech text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="editor-cover-url"
                      className="block font-mono-tech text-[11px] text-ink-tertiary"
                    >
                      Image URL (safe `https:` or `/assets/...`)
                    </label>
                    <input
                      id="editor-cover-url"
                      type="text"
                      disabled={isArchived}
                      value={formValues.coverMedia.url}
                      onChange={(e) =>
                        updateField('coverMedia', {
                          ...formValues.coverMedia,
                          url: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 font-mono-tech text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="editor-cover-alt"
                      className="block font-mono-tech text-[11px] text-ink-tertiary"
                    >
                      Alt Text
                    </label>
                    <input
                      id="editor-cover-alt"
                      type="text"
                      disabled={isArchived}
                      value={formValues.coverMedia.altText}
                      onChange={(e) =>
                        updateField('coverMedia', {
                          ...formValues.coverMedia,
                          altText: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="editor-cover-caption"
                      className="block font-mono-tech text-[11px] text-ink-tertiary"
                    >
                      Caption
                    </label>
                    <input
                      id="editor-cover-caption"
                      type="text"
                      disabled={isArchived}
                      value={formValues.coverMedia.caption}
                      onChange={(e) =>
                        updateField('coverMedia', {
                          ...formValues.coverMedia,
                          caption: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Section 5: Relationships */}
            <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-4">
              <h2 className="font-display text-lg font-bold text-ink-primary">
                Revision Relationships
              </h2>

              <ProjectRelationshipsEditor
                availableSkills={loadState.availableSkills}
                selectedSkillIds={formValues.selectedSkillIds}
                onChangeSelectedSkillIds={(next) => updateField('selectedSkillIds', next)}
                mediaAssets={loadState.mediaAssets}
                mediaLinks={formValues.mediaLinks}
                onChangeMediaLinks={(next) => updateField('mediaLinks', next)}
                disabled={isArchived}
              />
            </section>

            {/* Persistent Bottom Save Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-surface p-5 shadow-xs">
              <div className="text-xs text-ink-secondary">
                {isCreateMode
                  ? 'Creates a new project item and initial draft revision r1.'
                  : `Expected lock revision: ${expectedDraftRevisionId ? `r${currentDraftRevisionNumber ?? '?'} (${expectedDraftRevisionId.slice(0, 8)}…)` : 'initial draft'}`}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/projects"
                  className="rounded-lg border border-border-strong bg-paper px-4 py-2 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
                >
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={isSaving || isArchived}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save aria-hidden="true" className="h-4 w-4" />
                  )}
                  {isSaving ? 'Saving draft revision…' : 'Save Draft Revision'}
                </button>
              </div>
            </div>
          </form>
          </>
        )}
      </div>
    </CmsShell>
  );
}
