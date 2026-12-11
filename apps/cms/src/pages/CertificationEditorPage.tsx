import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Eye,
  FileImage,
  Loader2,
  Lock,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import { useAuth } from '../hooks/useAuth';
import {
  buildAndValidateCertificationDraftPayload,
  createEmptyCertificationDraftForm,
  initializeFormFromCertificationDraft,
  type CertificationDraftFormValues,
  type LegacyCertificationNotice,
  type ReadOnlyCertificateMediaSummary,
} from '../lib/certificationManagement';
import {
  fetchCertificationEditorBundle,
  saveCertificationDraft,
} from '../lib/certificationQueries';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import type {
  CmsContentItemRow,
  CmsContentRevisionRow,
  SaveContentDraftError,
} from '../lib/contentQueries';
import type { InvokePublishWorkflowOutcome } from '../lib/publishQueries';
import { classifyContentItem } from '../lib/statusSummary';

type EditorLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly certificationItem: CmsContentItemRow | null;
      readonly draftRevision: CmsContentRevisionRow | null;
      readonly publishedRevision: CmsContentRevisionRow | null;
      readonly draftReadOnlyMedia: readonly ReadOnlyCertificateMediaSummary[];
      readonly legacyNotice: LegacyCertificationNotice | null;
    }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface LocationBannerState {
  readonly savedRevisionNumber?: number;
}

export function CertificationEditorPage() {
  const { certificationId } = useParams<{ certificationId: string }>();
  const isCreateMode = !certificationId;
  const navigate = useNavigate();
  const location = useLocation();
  const { status, client, user, retryOwnerVerification } = useAuth();

  const [loadState, setLoadState] = useState<EditorLoadState>({ phase: 'loading' });
  const [formValues, setFormValues] = useState<CertificationDraftFormValues>(
    createEmptyCertificationDraftForm,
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
      return `Created new certification draft and saved immutable Revision #${state.savedRevisionNumber}.`;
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
  }, [certificationId]);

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

    void fetchCertificationEditorBundle(client, certificationId ?? null).then((res) => {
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
        certificationItem,
        draftRevision,
        publishedRevision,
        draftRevisionMediaLinks,
        draftReadOnlyMedia,
      } = res.data;

      if (!certificationItem) {
        setFormValues(createEmptyCertificationDraftForm());
        setExpectedDraftRevisionId(null);
        setCurrentDraftRevisionNumber(null);
        setIsDirty(false);
        setLoadState({
          phase: 'ready',
          certificationItem: null,
          draftRevision: null,
          publishedRevision: null,
          draftReadOnlyMedia: [],
          legacyNotice: null,
        });
        return;
      }

      const initialized = initializeFormFromCertificationDraft({
        item: certificationItem,
        draftRevision,
        revisionMediaLinks: draftRevisionMediaLinks,
      });

      setFormValues(initialized.values);
      setExpectedDraftRevisionId(certificationItem.draft_revision_id);
      setCurrentDraftRevisionNumber(draftRevision?.revision_number ?? null);
      setIsDirty(false);
      setLoadState({
        phase: 'ready',
        certificationItem,
        draftRevision,
        publishedRevision,
        draftReadOnlyMedia,
        legacyNotice: initialized.legacyNotice,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, certificationId, client, reloadNonce, retryOwnerVerification, status]);

  const updateField = useCallback(
    <K extends keyof CertificationDraftFormValues>(
      key: K,
      value: CertificationDraftFormValues[K],
    ) => {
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

    if (loadState.certificationItem?.archived_at != null) {
      setSaveError({
        kind: 'validation_error',
        message: 'Archived certifications cannot be updated.',
      });
      return;
    }

    setSaveError(null);
    setSavedNotice(null);

    const built = buildAndValidateCertificationDraftPayload(
      formValues,
      loadState.certificationItem?.id ?? null,
    );

    if (!built.ok) {
      setValidationErrors(built.issues);
      return;
    }

    setValidationErrors([]);
    inFlightSaveRef.current = true;
    setIsSaving(true);

    try {
      const result = await saveCertificationDraft(client, {
        contentItemId: loadState.certificationItem?.id ?? null,
        expectedDraftRevisionId,
        payload: built.payload,
        draftSortOrder: built.draftSortOrder,
        draftIsEnabled: built.draftIsEnabled,
        preservedMediaLinks: built.preservedMediaLinks,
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
        `Saved immutable draft Revision #${saved.revision_number} for "${built.validatedCertification.title}". Published content remains untouched.`,
      );

      if (isCreateMode) {
        navigate(`/certifications/${saved.content_item_id}/edit`, {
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
    ? 'New Certification Draft'
    : loadState.phase === 'ready' && formValues.title
      ? `Edit · ${formValues.title}`
      : 'Edit Certification Draft';

  const isArchived =
    loadState.phase === 'ready' && loadState.certificationItem?.archived_at != null;

  const displayTitleSummary =
    [formValues.title, formValues.issuer].filter(Boolean).join(' — ') || undefined;

  return (
    <CmsShell pageTitle={pageTitle} sectionBadge="M8.3 · Certification Editor">
      <div className="space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong bg-prussian px-5 py-5 text-ink-on-dark shadow-[var(--shadow-plate)] drafting-grid-dark sm:px-6">
          <div className="min-w-0">
            <Link
              to="/certifications"
              className="inline-flex items-center gap-1.5 font-mono-tech text-xs text-ink-on-dark-muted no-underline hover:text-white"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Back to Certifications
            </Link>
            <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
              {isCreateMode ? 'Create Certification Draft' : 'Edit Certification Draft'}
            </h1>
            <p className="mt-1 text-xs text-ink-on-dark-muted">
              Draft saves create immutable revisions without altering public pointers. Use Trusted
              Publishing below to promote revisions and rebuild published snapshots.
            </p>
          </div>

          {!isCreateMode &&
            certificationId &&
            loadState.phase === 'ready' &&
            loadState.certificationItem && (
              <Link
                to={`/certifications/${certificationId}/preview`}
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
            <span>Loading certification draft editor…</span>
          </div>
        )}

        {/* Not Found */}
        {loadState.phase === 'not_found' && (
          <section
            role="alert"
            className="rounded-xl border border-border-strong bg-surface p-6 text-sm text-ink-secondary shadow-xs"
          >
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Certification draft not found
            </h2>
            <p className="mt-1.5">
              No certification item matching{' '}
              <code className="font-mono-tech">{certificationId}</code> exists in this studio
              database.
            </p>
            <Link
              to="/certifications"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark no-underline"
            >
              Return to Certifications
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
                  Unable to load certification editor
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
            {loadState.certificationItem && client && (
              <PublishWorkflowPanel
                mode="certification"
                client={client}
                itemTitle={displayTitleSummary}
                projectItem={loadState.certificationItem}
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
                    {loadState.certificationItem ? (
                      <ProjectLifecycleBadges
                        status={classifyContentItem(loadState.certificationItem)}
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
                      This certification item is archived (
                      <code className="font-mono-tech">archived_at</code> set). Draft saves and
                      publishing are blocked by database policy.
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

              {/* Credential Details */}
              <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-5">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Credential Identity, Dates &amp; Focus
                </h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="cert-title"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Certification Title *
                    </label>
                    <input
                      id="cert-title"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.title}
                      onChange={(e) => updateField('title', e.target.value)}
                      placeholder="e.g. Microsoft Certified: Azure Fundamentals"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cert-issuer"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Issuing Organization *
                    </label>
                    <input
                      id="cert-issuer"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.issuer}
                      onChange={(e) => updateField('issuer', e.target.value)}
                      placeholder="e.g. Microsoft"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cert-display-date"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Display Date Label *
                    </label>
                    <input
                      id="cert-display-date"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.displayDate}
                      onChange={(e) => updateField('displayDate', e.target.value)}
                      placeholder="e.g. October 2023"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cert-issue-date"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Issue Date (Optional: YYYY / YYYY-MM / YYYY-MM-DD)
                    </label>
                    <input
                      id="cert-issue-date"
                      type="text"
                      disabled={isArchived}
                      value={formValues.issueDate}
                      onChange={(e) => updateField('issueDate', e.target.value)}
                      placeholder="2023-10 or 2023-10-15"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cert-credential-url"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Credential Verification URL (Optional)
                    </label>
                    <input
                      id="cert-credential-url"
                      type="url"
                      disabled={isArchived}
                      value={formValues.credentialUrl}
                      onChange={(e) => updateField('credentialUrl', e.target.value)}
                      placeholder="https://learn.microsoft.com/..."
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="cert-sort-order"
                        className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                      >
                        Display Order *
                      </label>
                      <input
                        id="cert-sort-order"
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
                </div>

                <div>
                  <label
                    htmlFor="cert-focus"
                    className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                  >
                    Focus / Competency Summary *
                  </label>
                  <textarea
                    id="cert-focus"
                    rows={3}
                    required
                    disabled={isArchived}
                    value={formValues.focus}
                    onChange={(e) => updateField('focus', e.target.value)}
                    placeholder="Concise summary of architectural, cloud, security, or language competencies covered."
                    className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                  />
                </div>
              </section>

              {/* M9 Boundary: Read-Only Existing Certificate Media Section */}
              <section
                aria-label="Certificate media boundary"
                className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="inline-flex items-center gap-2 font-display text-lg font-bold text-ink-primary">
                    <FileImage aria-hidden="true" className="h-4 w-4 text-accent" />
                    Certificate Media (Read-Only · M9 Deferred)
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-paper px-2.5 py-0.5 font-mono-tech text-[11px] text-ink-secondary">
                    <Lock aria-hidden="true" className="h-3 w-3" />
                    Upload / Promote / Delete handled in M9
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-ink-secondary">
                  Media upload, promotion to public storage, and deletion belong to Milestone 9
                  (Media Library). Any existing{' '}
                  <code className="font-mono-tech">content_revision_media</code> links and valid
                  inline <code className="font-mono-tech">media</code> metadata shown below are
                  automatically preserved whenever you save a new certification draft revision.
                </p>

                {loadState.draftReadOnlyMedia.length === 0 && !formValues.preservedInlineMedia ? (
                  <p className="rounded-lg border border-border-light bg-paper px-4 py-3 text-xs text-ink-tertiary">
                    No certificate media attachments or inline media metadata exist on this
                    certification draft.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {loadState.draftReadOnlyMedia.map((media) => (
                      <div
                        key={`${media.mediaAssetId}-${media.usageRole}-${media.sortOrder}`}
                        className="rounded-lg border border-border-light bg-paper px-4 py-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink-primary">
                            {media.originalFilename ?? media.mediaAssetId}
                          </span>
                          <span className="rounded border border-border-strong bg-surface px-2 py-0.5 font-mono-tech text-[10px] uppercase text-ink-secondary">
                            Preserved · {media.usageRole} · {media.status ?? 'unknown'}
                          </span>
                        </div>
                        <p className="font-mono-tech text-[11px] text-ink-tertiary">
                          Asset ID: {media.mediaAssetId}
                          {media.mimeType ? ` · ${media.mimeType}` : ''}
                          {media.width && media.height ? ` · ${media.width}×${media.height}` : ''}
                        </p>
                        {(media.altTextOverride || media.defaultAltText) && (
                          <p className="text-ink-secondary">
                            Alt text: {media.altTextOverride ?? media.defaultAltText}
                          </p>
                        )}
                        {media.publicObjectPath ? (
                          <p className="font-mono-tech text-[11px] text-viridian break-all">
                            Public path: {media.publicObjectPath}
                          </p>
                        ) : media.stagingPresent ? (
                          <p className="text-amber-900">
                            Staged upload attached (staging path hidden; awaits M9 promotion to
                            public storage).
                          </p>
                        ) : null}
                      </div>
                    ))}

                    {formValues.preservedInlineMedia && (
                      <div className="rounded-lg border border-border-light bg-paper px-4 py-3 text-xs space-y-1">
                        <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                          Preserved Inline Payload Media Reference
                        </p>
                        <p className="text-ink-primary">
                          Alt text: {formValues.preservedInlineMedia.altText}
                        </p>
                        <p className="font-mono-tech text-[11px] text-ink-secondary break-all">
                          Ref ID: {formValues.preservedInlineMedia.id} · URL:{' '}
                          {formValues.preservedInlineMedia.url}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Save Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-surface p-5 shadow-xs">
                <div className="text-xs text-ink-secondary">
                  {isCreateMode
                    ? 'Creates a new certification item and initial draft revision r1.'
                    : `Expected lock revision: ${
                        expectedDraftRevisionId
                          ? `r${currentDraftRevisionNumber ?? '?'} (${expectedDraftRevisionId.slice(0, 8)}…)`
                          : 'initial draft'
                      }`}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/certifications"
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
