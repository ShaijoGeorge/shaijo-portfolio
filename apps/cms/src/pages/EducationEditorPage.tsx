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
  buildAndValidateEducationDraftPayload,
  createEmptyEducationDraftForm,
  initializeFormFromEducationDraft,
  type EducationDraftFormValues,
  type LegacyEducationNotice,
} from '../lib/educationManagement';
import {
  fetchEducationEditorBundle,
  saveEducationDraft,
} from '../lib/educationQueries';
import type { InvokePublishWorkflowOutcome } from '../lib/publishQueries';
import { classifyContentItem } from '../lib/statusSummary';

type EditorLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly educationItem: CmsContentItemRow | null;
      readonly draftRevision: CmsContentRevisionRow | null;
      readonly publishedRevision: CmsContentRevisionRow | null;
      readonly legacyNotice: LegacyEducationNotice | null;
    }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface LocationBannerState {
  readonly savedRevisionNumber?: number;
}

export function EducationEditorPage() {
  const { educationId } = useParams<{ educationId: string }>();
  const isCreateMode = !educationId;
  const navigate = useNavigate();
  const location = useLocation();
  const { status, client, user, retryOwnerVerification } = useAuth();

  const [loadState, setLoadState] = useState<EditorLoadState>({ phase: 'loading' });
  const [formValues, setFormValues] = useState<EducationDraftFormValues>(
    createEmptyEducationDraftForm,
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
      return `Created new education draft and saved immutable Revision #${state.savedRevisionNumber}.`;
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
  }, [educationId]);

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

    void fetchEducationEditorBundle(client, educationId ?? null).then((res) => {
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

      const { educationItem, draftRevision, publishedRevision } = res.data;

      if (!educationItem) {
        setFormValues(createEmptyEducationDraftForm());
        setExpectedDraftRevisionId(null);
        setCurrentDraftRevisionNumber(null);
        setIsDirty(false);
        setLoadState({
          phase: 'ready',
          educationItem: null,
          draftRevision: null,
          publishedRevision: null,
          legacyNotice: null,
        });
        return;
      }

      const initialized = initializeFormFromEducationDraft({
        item: educationItem,
        draftRevision,
      });

      setFormValues(initialized.values);
      setExpectedDraftRevisionId(educationItem.draft_revision_id);
      setCurrentDraftRevisionNumber(draftRevision?.revision_number ?? null);
      setIsDirty(false);
      setLoadState({
        phase: 'ready',
        educationItem,
        draftRevision,
        publishedRevision,
        legacyNotice: initialized.legacyNotice,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, educationId, reloadNonce, retryOwnerVerification, status]);

  const updateField = useCallback(
    <K extends keyof EducationDraftFormValues>(key: K, value: EducationDraftFormValues[K]) => {
      setIsDirty(true);
      setSavedNotice(null);
      setFormValues((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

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

    if (loadState.educationItem?.archived_at != null) {
      setSaveError({
        kind: 'validation_error',
        message: 'Archived education entries cannot be updated.',
      });
      return;
    }

    setSaveError(null);
    setSavedNotice(null);

    const built = buildAndValidateEducationDraftPayload(
      formValues,
      loadState.educationItem?.id ?? null,
    );

    if (!built.ok) {
      setValidationErrors(built.issues);
      return;
    }

    setValidationErrors([]);
    inFlightSaveRef.current = true;
    setIsSaving(true);

    try {
      const result = await saveEducationDraft(client, {
        contentItemId: loadState.educationItem?.id ?? null,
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
        `Saved immutable draft Revision #${saved.revision_number} for "${built.validatedEducation.degree}". Published content remains untouched.`,
      );

      if (isCreateMode) {
        navigate(`/education/${saved.content_item_id}/edit`, {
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
    ? 'New Education Draft'
    : loadState.phase === 'ready' && formValues.degree
      ? `Edit · ${formValues.degree}`
      : 'Edit Education Draft';

  const isArchived =
    loadState.phase === 'ready' && loadState.educationItem?.archived_at != null;

  const displayTitleSummary =
    [formValues.degree, formValues.institution].filter(Boolean).join(' — ') || undefined;

  return (
    <CmsShell pageTitle={pageTitle} sectionBadge="M8.3 · Education Editor">
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong bg-prussian px-5 py-5 text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark sm:px-6">
          <div className="min-w-0">
            <Link
              to="/education"
              className="inline-flex items-center gap-1.5 font-mono-tech text-xs text-ink-on-dark-muted no-underline hover:text-white"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Back to Education
            </Link>
            <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              {isCreateMode ? 'Create Education Draft' : 'Edit Education Draft'}
            </h1>
            <p className="mt-1 text-xs text-ink-on-dark-muted">
              Draft saves create immutable revisions without altering public pointers. Use Trusted
              Publishing below to promote revisions and rebuild published snapshots.
            </p>
          </div>

          {!isCreateMode &&
            educationId &&
            loadState.phase === 'ready' &&
            loadState.educationItem && (
              <Link
                to={`/education/${educationId}/preview`}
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
            <span>Loading education draft editor…</span>
          </div>
        )}

        {/* Not Found */}
        {loadState.phase === 'not_found' && (
          <section
            role="alert"
            className="rounded-xl border border-border-strong bg-surface p-6 text-sm text-ink-secondary shadow-xs"
          >
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Education draft not found
            </h2>
            <p className="mt-1.5">
              No education item matching <code className="font-mono-tech">{educationId}</code>{' '}
              exists in this studio database.
            </p>
            <Link
              to="/education"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark no-underline"
            >
              Return to Education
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
                <h2 className="font-display text-base font-bold">
                  Unable to load education editor
                </h2>
                <p className="mt-1">{loadState.error.message}</p>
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
            {loadState.educationItem && client && (
              <PublishWorkflowPanel
                mode="education"
                client={client}
                itemTitle={displayTitleSummary}
                projectItem={loadState.educationItem}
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
                    {loadState.educationItem ? (
                      <ProjectLifecycleBadges
                        status={classifyContentItem(loadState.educationItem)}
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
                      This education item is archived (<code className="font-mono-tech">archived_at</code>{' '}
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
                      Existing revision uses legacy or incomplete fields:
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

              {/* Qualification, Institution & Timeline */}
              <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-5">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Qualification, Institution &amp; Dates
                </h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edu-degree"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Degree / Qualification *
                    </label>
                    <input
                      id="edu-degree"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.degree}
                      onChange={(e) => updateField('degree', e.target.value)}
                      placeholder="e.g. MSc Advanced Computer Science"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edu-institution"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Institution *
                    </label>
                    <input
                      id="edu-institution"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.institution}
                      onChange={(e) => updateField('institution', e.target.value)}
                      placeholder="e.g. University of Birmingham"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edu-field-of-study"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Field of Study (Optional)
                    </label>
                    <input
                      id="edu-field-of-study"
                      type="text"
                      disabled={isArchived}
                      value={formValues.fieldOfStudy}
                      onChange={(e) => updateField('fieldOfStudy', e.target.value)}
                      placeholder="e.g. Computer Science"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edu-location"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Location *
                    </label>
                    <input
                      id="edu-location"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.location}
                      onChange={(e) => updateField('location', e.target.value)}
                      placeholder="e.g. Birmingham, United Kingdom"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edu-period-label"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Display Period Label *
                    </label>
                    <input
                      id="edu-period-label"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.periodLabel}
                      onChange={(e) => updateField('periodLabel', e.target.value)}
                      placeholder="e.g. 2023 – 2024"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="edu-sort-order"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Display Order *
                      </label>
                      <input
                        id="edu-sort-order"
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
                      htmlFor="edu-start-date"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Start Date (Optional: YYYY / YYYY-MM / YYYY-MM-DD)
                    </label>
                    <input
                      id="edu-start-date"
                      type="text"
                      disabled={isArchived}
                      value={formValues.startDate}
                      onChange={(e) => updateField('startDate', e.target.value)}
                      placeholder="2023 or 2023-09"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edu-end-date"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      End Date (Optional: YYYY / YYYY-MM / YYYY-MM-DD)
                    </label>
                    <input
                      id="edu-end-date"
                      type="text"
                      disabled={isArchived}
                      value={formValues.endDate}
                      onChange={(e) => updateField('endDate', e.target.value)}
                      placeholder="2024 or 2024-09"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="edu-details"
                    className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                  >
                    Additional Academic Details (Optional)
                  </label>
                  <textarea
                    id="edu-details"
                    rows={3}
                    disabled={isArchived}
                    value={formValues.details}
                    onChange={(e) => updateField('details', e.target.value)}
                    placeholder="Optional notes, coursework focus, or dissertation highlights."
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                  />
                </div>
              </section>

              {/* Save Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-surface p-5 shadow-xs">
                <div className="text-xs text-ink-secondary">
                  {isCreateMode
                    ? 'Creates a new education item and initial draft revision r1.'
                    : `Expected lock revision: ${
                        expectedDraftRevisionId
                          ? `r${currentDraftRevisionNumber ?? '?'} (${expectedDraftRevisionId.slice(0, 8)}…)`
                          : 'initial draft'
                      }`}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/education"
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
