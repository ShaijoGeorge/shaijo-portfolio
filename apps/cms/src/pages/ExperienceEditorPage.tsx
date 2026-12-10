import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Loader2,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { RepeatableStringListField } from '../components/content/RepeatableStringListField';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import type {
  CmsContentItemRow,
  CmsContentRevisionRow,
  SaveContentDraftError,
} from '../lib/contentQueries';
import {
  buildAndValidateExperienceDraftPayload,
  createEmptyExperienceDraftForm,
  initializeFormFromExperienceDraft,
  type ExperienceDraftFormValues,
  type LegacyExperienceNotice,
} from '../lib/experienceManagement';
import {
  fetchExperienceEditorBundle,
  saveExperienceDraft,
} from '../lib/experienceQueries';
import type { InvokePublishWorkflowOutcome } from '../lib/publishQueries';
import { classifyContentItem } from '../lib/statusSummary';

type EditorLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly experienceItem: CmsContentItemRow | null;
      readonly draftRevision: CmsContentRevisionRow | null;
      readonly publishedRevision: CmsContentRevisionRow | null;
      readonly legacyNotice: LegacyExperienceNotice | null;
    }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface LocationBannerState {
  readonly savedRevisionNumber?: number;
}

export function ExperienceEditorPage() {
  const { experienceId } = useParams<{ experienceId: string }>();
  const isCreateMode = !experienceId;
  const navigate = useNavigate();
  const location = useLocation();
  const { status, client, user, retryOwnerVerification } = useAuth();

  const [loadState, setLoadState] = useState<EditorLoadState>({ phase: 'loading' });
  const [formValues, setFormValues] = useState<ExperienceDraftFormValues>(
    createEmptyExperienceDraftForm,
  );
  const [expectedDraftRevisionId, setExpectedDraftRevisionId] = useState<string | null>(null);
  const [currentDraftRevisionNumber, setCurrentDraftRevisionNumber] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isDirty, setIsDirty] = useState(false);

  const [validationErrors, setValidationErrors] = useState<readonly string[]>([]);
  const [saveError, setSaveError] = useState<SaveContentDraftError | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(() => {
    const state = location.state as LocationBannerState | null;
    if (state && typeof state.savedRevisionNumber === 'number') {
      return `Created new experience draft and saved immutable Revision #${state.savedRevisionNumber}.`;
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
  }, [experienceId]);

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

    void fetchExperienceEditorBundle(client, experienceId ?? null).then((res) => {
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

      const { experienceItem, draftRevision, publishedRevision } = res.data;

      if (!experienceItem) {
        setFormValues(createEmptyExperienceDraftForm());
        setExpectedDraftRevisionId(null);
        setCurrentDraftRevisionNumber(null);
        setIsDirty(false);
        setLoadState({
          phase: 'ready',
          experienceItem: null,
          draftRevision: null,
          publishedRevision: null,
          legacyNotice: null,
        });
        return;
      }

      const { values, legacyNotice } = initializeFormFromExperienceDraft({
        item: experienceItem,
        draftRevision,
      });

      setFormValues(values);
      setExpectedDraftRevisionId(experienceItem.draft_revision_id);
      setCurrentDraftRevisionNumber(draftRevision?.revision_number ?? null);
      setIsDirty(false);
      setLoadState({
        phase: 'ready',
        experienceItem,
        draftRevision,
        publishedRevision,
        legacyNotice,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, experienceId, reloadNonce, retryOwnerVerification, status]);

  const updateField = useCallback(
    <K extends keyof ExperienceDraftFormValues>(key: K, value: ExperienceDraftFormValues[K]) => {
      setIsDirty(true);
      setSavedNotice(null);
      setFormValues((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const handleCurrentRoleToggle = useCallback((checked: boolean) => {
    setIsDirty(true);
    setSavedNotice(null);
    setFormValues((prev) => ({
      ...prev,
      isCurrent: checked,
      endDate: checked ? '' : prev.endDate,
    }));
  }, []);

  const handleSaveDraft = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (
      inFlightSaveRef.current ||
      status !== 'authorized_owner' ||
      !client ||
      loadState.phase !== 'ready'
    ) {
      return;
    }

    if (loadState.experienceItem?.archived_at != null) {
      setSaveError({
        kind: 'validation_error',
        message: 'Archived experience entries cannot be updated.',
      });
      return;
    }

    setSaveError(null);
    setSavedNotice(null);

    const built = buildAndValidateExperienceDraftPayload(
      formValues,
      loadState.experienceItem?.id ?? null,
    );

    if (!built.ok) {
      setValidationErrors(built.issues);
      return;
    }

    setValidationErrors([]);
    inFlightSaveRef.current = true;
    setIsSaving(true);

    try {
      const result = await saveExperienceDraft(client, {
        contentItemId: loadState.experienceItem?.id ?? null,
        expectedDraftRevisionId,
        payload: built.payload,
        draftSortOrder: built.draftSortOrder,
        draftIsEnabled: built.draftIsEnabled,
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
        `Saved immutable draft Revision #${saved.revision_number} for "${built.validatedExperience.roleTitle}". Published content remains untouched.`,
      );

      if (isCreateMode) {
        navigate(`/experience/${saved.content_item_id}/edit`, {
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
    ? 'New Experience Draft'
    : loadState.phase === 'ready' && formValues.roleTitle
      ? `Edit · ${formValues.roleTitle}`
      : 'Edit Experience Draft';

  const isArchived =
    loadState.phase === 'ready' && loadState.experienceItem?.archived_at != null;

  const displayTitleSummary =
    [formValues.roleTitle, formValues.company].filter(Boolean).join(' — ') || undefined;

  return (
    <CmsShell pageTitle={pageTitle} sectionBadge="M8.1 · Experience Editor">
      <div className="space-y-6">
        {/* Top Action & Breadcrumb Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong bg-prussian px-5 py-5 text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark sm:px-6">
          <div className="min-w-0">
            <Link
              to="/experience"
              className="inline-flex items-center gap-1.5 font-mono-tech text-xs text-ink-on-dark-muted no-underline hover:text-white"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Back to Experience
            </Link>
            <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              {isCreateMode ? 'Create Experience Draft' : 'Edit Experience Draft'}
            </h1>
            <p className="mt-1 text-xs text-ink-on-dark-muted">
              Draft saves create immutable revisions without altering public pointers. Use Trusted
              Publishing below to promote revisions and rebuild published snapshots.
            </p>
          </div>

          {!isCreateMode &&
            experienceId &&
            loadState.phase === 'ready' &&
            loadState.experienceItem && (
              <Link
                to={`/experience/${experienceId}/preview`}
                className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-prussian-elevated px-4 py-2 text-xs font-semibold text-ink-on-dark no-underline hover:bg-white/10"
              >
                <Eye aria-hidden="true" className="h-4 w-4 text-viridian-light" />
                Preview Draft
              </Link>
            )}
        </div>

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
            <span>Loading experience draft editor…</span>
          </div>
        )}

        {/* Not Found */}
        {loadState.phase === 'not_found' && (
          <section
            role="alert"
            className="rounded-xl border border-border-strong bg-surface p-6 text-sm text-ink-secondary shadow-xs"
          >
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Experience draft not found
            </h2>
            <p className="mt-1.5">
              No experience item matching <code className="font-mono-tech">{experienceId}</code>{' '}
              exists in this studio database.
            </p>
            <Link
              to="/experience"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark no-underline"
            >
              Return to Experience
            </Link>
          </section>
        )}

        {/* Error */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold">Failed to load experience editor</h2>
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

        {/* Ready */}
        {loadState.phase === 'ready' && (
          <>
            {!isCreateMode && client && loadState.experienceItem && (
              <PublishWorkflowPanel
                mode="experience"
                client={client}
                itemTitle={displayTitleSummary}
                projectItem={loadState.experienceItem}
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
              {/* Pointer Metadata & Feedback */}
              <section
                aria-label="Draft pointer metadata"
                className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {loadState.experienceItem ? (
                      <ProjectLifecycleBadges
                        status={classifyContentItem(loadState.experienceItem)}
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
                        ? `r${loadState.publishedRevision.revision_number}`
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
                      This experience item is archived (<code className="font-mono-tech">archived_at</code>{' '}
                      set). Draft saves and publishing are blocked by database policy.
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

              {/* Role Identity & Timeline Metadata */}
              <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-5">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Role, Organization &amp; Dates
                </h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="exp-role-title"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Role Title *
                    </label>
                    <input
                      id="exp-role-title"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.roleTitle}
                      onChange={(e) => updateField('roleTitle', e.target.value)}
                      placeholder="e.g. Software Engineer"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="exp-company"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Company / Organization *
                    </label>
                    <input
                      id="exp-company"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.company}
                      onChange={(e) => updateField('company', e.target.value)}
                      placeholder="e.g. COFSO Technologies"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="exp-employment-type"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Employment Type (Optional)
                    </label>
                    <input
                      id="exp-employment-type"
                      type="text"
                      disabled={isArchived}
                      value={formValues.employmentType}
                      onChange={(e) => updateField('employmentType', e.target.value)}
                      placeholder="e.g. Full-time"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="exp-location"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Location *
                    </label>
                    <input
                      id="exp-location"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.location}
                      onChange={(e) => updateField('location', e.target.value)}
                      placeholder="e.g. Kochi, India"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="exp-period-label"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Display Period Label *
                    </label>
                    <input
                      id="exp-period-label"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.periodLabel}
                      onChange={(e) => updateField('periodLabel', e.target.value)}
                      placeholder="e.g. September 2024 – October 2026"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="exp-sort-order"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Display Order *
                      </label>
                      <input
                        id="exp-sort-order"
                        type="number"
                        min={0}
                        step={1}
                        required
                        disabled={isArchived}
                        value={formValues.draftSortOrder}
                        onChange={(e) => updateField('draftSortOrder', e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="flex items-end pb-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-primary">
                        <input
                          type="checkbox"
                          disabled={isArchived}
                          checked={formValues.draftIsEnabled}
                          onChange={(e) => updateField('draftIsEnabled', e.target.checked)}
                          className="h-4 w-4 rounded border-border-strong accent-accent"
                        />
                        Enabled when published
                      </label>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="exp-start-date"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Start Date (YYYY-MM or YYYY-MM-DD)
                    </label>
                    <input
                      id="exp-start-date"
                      type="text"
                      disabled={isArchived}
                      value={formValues.startDate}
                      onChange={(e) => updateField('startDate', e.target.value)}
                      placeholder="e.g. 2024-09"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="exp-end-date"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      End Date (YYYY-MM or YYYY-MM-DD)
                    </label>
                    <input
                      id="exp-end-date"
                      type="text"
                      disabled={isArchived || formValues.isCurrent}
                      value={formValues.isCurrent ? '' : formValues.endDate}
                      onChange={(e) => updateField('endDate', e.target.value)}
                      placeholder={
                        formValues.isCurrent ? 'Omitted for current roles' : 'e.g. 2026-10'
                      }
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary disabled:opacity-50 focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink-primary">
                    <input
                      id="exp-is-current"
                      type="checkbox"
                      disabled={isArchived}
                      checked={formValues.isCurrent}
                      onChange={(e) => handleCurrentRoleToggle(e.target.checked)}
                      className="h-4 w-4 rounded border-border-strong accent-accent"
                    />
                    Current role (`isCurrent = true`, clears and omits `endDate`)
                  </label>
                </div>
              </section>

              {/* Role Summary, Highlights & Stack */}
              <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-5">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Summary, Highlights &amp; Stack
                </h2>

                <div>
                  <label
                    htmlFor="exp-summary"
                    className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                  >
                    Role Summary *
                  </label>
                  <textarea
                    id="exp-summary"
                    rows={3}
                    required
                    disabled={isArchived}
                    value={formValues.summary}
                    onChange={(e) => updateField('summary', e.target.value)}
                    placeholder="Concise summary of architectural ownership and scope."
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                  />
                </div>

                <RepeatableStringListField
                  idPrefix="exp-highlight"
                  label="Engineering Highlights *"
                  description="Ordered bullet points rendered in the public timeline and compact views."
                  itemLabel="Highlight"
                  addLabel="Add Highlight"
                  placeholder="Describe verified architectural contribution or delivery scope."
                  items={formValues.highlights}
                  onChange={(next) => updateField('highlights', next)}
                  disabled={isArchived}
                  multiline
                />

                <RepeatableStringListField
                  idPrefix="exp-stack"
                  label="Technology Stack *"
                  description="Ordered stack pills displayed alongside the role."
                  itemLabel="Stack item"
                  addLabel="Add Technology"
                  placeholder="e.g. PHP, Symfony, PostgreSQL"
                  items={formValues.stack}
                  onChange={(next) => updateField('stack', next)}
                  disabled={isArchived}
                />
              </section>

              {/* Save Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-surface p-5 shadow-xs">
                <div className="text-xs text-ink-secondary">
                  {isCreateMode
                    ? 'Creates a new experience item and initial draft revision r1.'
                    : `Expected lock revision: ${
                        expectedDraftRevisionId
                          ? `r${currentDraftRevisionNumber ?? '?'} (${expectedDraftRevisionId.slice(0, 8)}…)`
                          : 'initial draft'
                      }`}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/experience"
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
