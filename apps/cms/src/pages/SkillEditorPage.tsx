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
import type { InvokePublishWorkflowOutcome } from '../lib/publishQueries';
import {
  buildAndValidateSkillDraftPayload,
  createEmptySkillDraftForm,
  initializeFormFromSkillDraft,
  type LegacySkillsNotice,
  type SkillDraftFormValues,
} from '../lib/skillsManagement';
import { fetchSkillEditorBundle, saveSkillDraft } from '../lib/skillsQueries';
import { classifyContentItem } from '../lib/statusSummary';

type EditorLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly skillItem: CmsContentItemRow | null;
      readonly draftRevision: CmsContentRevisionRow | null;
      readonly publishedRevision: CmsContentRevisionRow | null;
      readonly associatedCategories: readonly {
        readonly id: string;
        readonly name: string;
        readonly isPublished: boolean;
      }[];
      readonly legacyNotice: LegacySkillsNotice | null;
    }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface LocationBannerState {
  readonly savedRevisionNumber?: number;
}

export function SkillEditorPage() {
  const { skillId } = useParams<{ skillId: string }>();
  const isCreateMode = !skillId;
  const navigate = useNavigate();
  const location = useLocation();
  const { status, client, user, retryOwnerVerification } = useAuth();

  const [loadState, setLoadState] = useState<EditorLoadState>({ phase: 'loading' });
  const [formValues, setFormValues] = useState<SkillDraftFormValues>(createEmptySkillDraftForm);
  const [expectedDraftRevisionId, setExpectedDraftRevisionId] = useState<string | null>(null);
  const [currentDraftRevisionNumber, setCurrentDraftRevisionNumber] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isDirty, setIsDirty] = useState(false);

  const [validationErrors, setValidationErrors] = useState<readonly string[]>([]);
  const [saveError, setSaveError] = useState<SaveContentDraftError | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(() => {
    const state = location.state as LocationBannerState | null;
    if (state && typeof state.savedRevisionNumber === 'number') {
      return `Created new skill draft and saved immutable Revision #${state.savedRevisionNumber}.`;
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
  }, [skillId]);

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

    void fetchSkillEditorBundle(client, skillId ?? null).then((res) => {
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

      const { skillItem, draftRevision, publishedRevision, associatedCategories } = res.data;

      if (!skillItem) {
        setFormValues(createEmptySkillDraftForm());
        setExpectedDraftRevisionId(null);
        setCurrentDraftRevisionNumber(null);
        setIsDirty(false);
        setLoadState({
          phase: 'ready',
          skillItem: null,
          draftRevision: null,
          publishedRevision: null,
          associatedCategories: [],
          legacyNotice: null,
        });
        return;
      }

      const init = initializeFormFromSkillDraft({
        item: skillItem,
        draftRevision,
      });

      setFormValues(init.values);
      setExpectedDraftRevisionId(skillItem.draft_revision_id);
      setCurrentDraftRevisionNumber(draftRevision?.revision_number ?? null);
      setIsDirty(false);
      setLoadState({
        phase: 'ready',
        skillItem,
        draftRevision,
        publishedRevision,
        associatedCategories,
        legacyNotice: init.legacyNotice,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, client, reloadNonce, retryOwnerVerification, skillId, status]);

  const updateField = <K extends keyof SkillDraftFormValues>(
    key: K,
    value: SkillDraftFormValues[K],
  ) => {
    setIsDirty(true);
    setSavedNotice(null);
    setFormValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleSaveDraft = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlightSaveRef.current || !client) {
      return;
    }

    setSaveError(null);
    setSavedNotice(null);

    const validated = buildAndValidateSkillDraftPayload(formValues, skillId ?? null);
    if (!validated.ok) {
      setValidationErrors(validated.issues);
      return;
    }

    setValidationErrors([]);
    inFlightSaveRef.current = true;
    setIsSaving(true);

    try {
      const saveRes = await saveSkillDraft(client, {
        contentItemId: skillId ?? null,
        expectedDraftRevisionId,
        payload: validated.payload,
        draftSortOrder: validated.draftSortOrder,
        draftIsEnabled: validated.draftIsEnabled,
      });

      if (!saveRes.ok) {
        setSaveError(saveRes.error);
        if (saveRes.error.kind === 'auth_invalid') {
          retryOwnerVerification();
        }
        return;
      }

      const saved = saveRes.data;
      setExpectedDraftRevisionId(saved.revision_id);
      setCurrentDraftRevisionNumber(saved.revision_number);
      setIsDirty(false);
      setSavedNotice(
        `Saved immutable draft Revision #${saved.revision_number}. Published portfolio remains untouched until published.`,
      );

      if (isCreateMode) {
        navigate(`/skills/${saved.content_item_id}/edit`, {
          replace: true,
          state: { savedRevisionNumber: saved.revision_number } satisfies LocationBannerState,
        });
      } else {
        setReloadNonce((prev) => prev + 1);
      }
    } finally {
      inFlightSaveRef.current = false;
      setIsSaving(false);
    }
  };

  const isArchived =
    loadState.phase === 'ready' && loadState.skillItem?.archived_at != null;

  return (
    <CmsShell
      pageTitle={isCreateMode ? 'New Skill Draft' : 'Edit Skill Draft'}
      sectionBadge="M8.2 · Skills"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Top Bar */}
        <section className="rounded-xl border border-border-light bg-surface px-5 py-5 shadow-xs sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <Link
                to="/skills"
                className="inline-flex items-center gap-1.5 font-mono-tech text-xs text-ink-secondary no-underline hover:text-accent"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                Back to Skills Workspace
              </Link>
              <h1 className="font-display text-2xl font-bold text-ink-primary">
                {isCreateMode
                  ? 'Create Skill Draft'
                  : formValues.name.trim() || 'Edit Skill Draft'}
              </h1>
            </div>

            {!isCreateMode && skillId && (
              <Link
                to={`/skills/${skillId}/preview`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3.5 py-2 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
              >
                <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian" />
                Private Draft Preview
              </Link>
            )}
          </div>
        </section>

        {/* Loading */}
        {loadState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary"
          >
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <span>Loading skill draft editor…</span>
          </div>
        )}

        {/* Not Found */}
        {loadState.phase === 'not_found' && (
          <section role="alert" className="rounded-xl border border-border-strong bg-surface p-6 text-sm">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Skill record not found
            </h2>
            <p className="mt-1 text-ink-secondary">
              No skill content item matching <code className="font-mono-tech">{skillId}</code>{' '}
              exists or you do not have access.
            </p>
          </section>
        )}

        {/* Error */}
        {loadState.phase === 'error' && (
          <section
            role="alert"
            className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div>
              <h2 className="font-display text-lg font-bold">Failed to load skill editor</h2>
              <p className="mt-1">{loadState.error.message}</p>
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
            {!isCreateMode && client && loadState.skillItem && (
              <PublishWorkflowPanel
                mode="skill"
                client={client}
                itemTitle={formValues.name.trim() || 'Skill'}
                projectItem={loadState.skillItem}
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
              {/* Pointer Status & Feedback */}
              <section
                aria-label="Draft pointer metadata"
                className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {loadState.skillItem ? (
                      <ProjectLifecycleBadges
                        status={classifyContentItem(loadState.skillItem)}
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

                {loadState.associatedCategories.length > 0 && (
                  <p className="text-xs text-ink-secondary">
                    Assigned to categories (managed via Skill Category Editor):{' '}
                    <span className="font-medium text-ink-primary">
                      {loadState.associatedCategories.map((c) => c.name).join(', ')}
                    </span>
                  </p>
                )}

                {isArchived && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-lg border border-border-strong bg-stone p-3.5 text-xs text-ink-primary"
                  >
                    <Archive aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      This skill item is archived (<code className="font-mono-tech">archived_at</code>{' '}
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
                        Extra unrecognized keys:{' '}
                        <code className="font-mono-tech">
                          {loadState.legacyNotice.extraLegacyKeys.join(', ')}
                        </code>
                      </p>
                    )}
                    <ul className="list-disc space-y-0.5 pl-5">
                      {loadState.legacyNotice.validationIssues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {savedNotice && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-2 rounded-lg border border-viridian/30 bg-viridian/10 p-3.5 text-xs font-medium text-viridian"
                  >
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span>{savedNotice}</span>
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
                        : 'Failed to save skill draft'}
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

              {/* Canonical Skill Fields */}
              <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-5">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Canonical Skill Fields
                </h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="skill-name"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Skill Name *
                    </label>
                    <input
                      id="skill-name"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.name}
                      onChange={(e) => updateField('name', e.target.value)}
                      placeholder="e.g. TypeScript"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="skill-proficiency"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Proficiency Label (Optional)
                    </label>
                    <input
                      id="skill-proficiency"
                      type="text"
                      disabled={isArchived}
                      value={formValues.proficiencyLabel}
                      onChange={(e) => updateField('proficiencyLabel', e.target.value)}
                      placeholder="Leave blank to omit from public badge"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="skill-sort-order"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Display Sort Order *
                    </label>
                    <input
                      id="skill-sort-order"
                      type="number"
                      min={0}
                      step={1}
                      disabled={isArchived}
                      value={formValues.draftSortOrder}
                      onChange={(e) => updateField('draftSortOrder', e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="flex items-end pb-2">
                    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink-primary">
                      <input
                        id="skill-draft-enabled"
                        type="checkbox"
                        disabled={isArchived}
                        checked={formValues.draftIsEnabled}
                        onChange={(e) => updateField('draftIsEnabled', e.target.checked)}
                        className="h-4 w-4 rounded border-border-strong accent-accent"
                      />
                      Enabled in public portfolio (`draft_is_enabled`)
                    </label>
                  </div>
                </div>
              </section>

              {/* Save Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-surface p-5 shadow-xs">
                <div className="text-xs text-ink-secondary">
                  {isCreateMode
                    ? 'Creates a new skill item and initial draft revision r1.'
                    : `Expected lock revision: ${
                        expectedDraftRevisionId
                          ? `r${currentDraftRevisionNumber ?? '?'} (${expectedDraftRevisionId.slice(0, 8)}…)`
                          : 'initial draft'
                      }`}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/skills"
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
                    {isSaving ? 'Saving skill draft…' : 'Save Skill Draft Revision'}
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
