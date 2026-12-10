import type { SkillItem } from '@shaijo-portfolio/content-schema';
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { ProjectLifecycleBadges } from '../components/projects/ProjectStatusBadge';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import { CategoryMembershipSelector } from '../components/skills/CategoryMembershipSelector';
import { useAuth } from '../hooks/useAuth';
import type { CmsDashboardQueryError } from '../lib/cmsQueries';
import type {
  CmsContentItemRow,
  CmsContentRevisionRow,
  SaveContentDraftError,
} from '../lib/contentQueries';
import type { InvokePublishWorkflowOutcome } from '../lib/publishQueries';
import {
  buildAndValidateSkillCategoryDraftPayload,
  createEmptySkillCategoryDraftForm,
  initializeFormFromSkillCategoryDraft,
  type CmsSkillListEntry,
  type LegacySkillsNotice,
  type SkillCategoryDraftFormValues,
} from '../lib/skillsManagement';
import {
  fetchSkillCategoryEditorBundle,
  saveSkillCategoryDraft,
} from '../lib/skillsQueries';
import { classifyContentItem } from '../lib/statusSummary';

type EditorLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly categoryItem: CmsContentItemRow | null;
      readonly draftRevision: CmsContentRevisionRow | null;
      readonly publishedRevision: CmsContentRevisionRow | null;
      readonly allSkills: readonly CmsSkillListEntry[];
      readonly legacyNotice: LegacySkillsNotice | null;
    }
  | { readonly phase: 'not_found' }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

interface LocationBannerState {
  readonly savedRevisionNumber?: number;
}

export function SkillCategoryEditorPage() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const isCreateMode = !categoryId;
  const navigate = useNavigate();
  const location = useLocation();
  const { status, client, user, retryOwnerVerification } = useAuth();

  const [loadState, setLoadState] = useState<EditorLoadState>({ phase: 'loading' });
  const [formValues, setFormValues] = useState<SkillCategoryDraftFormValues>(
    createEmptySkillCategoryDraftForm,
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
      return `Created new category draft and saved immutable Revision #${state.savedRevisionNumber}.`;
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
  }, [categoryId]);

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

    void fetchSkillCategoryEditorBundle(client, categoryId ?? null).then((res) => {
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
        categoryItem,
        draftRevision,
        publishedRevision,
        draftMemberSkillIds,
        allSkills,
      } = res.data;

      if (!categoryItem) {
        setFormValues(createEmptySkillCategoryDraftForm());
        setExpectedDraftRevisionId(null);
        setCurrentDraftRevisionNumber(null);
        setIsDirty(false);
        setLoadState({
          phase: 'ready',
          categoryItem: null,
          draftRevision: null,
          publishedRevision: null,
          allSkills,
          legacyNotice: null,
        });
        return;
      }

      const skillById = new Map(allSkills.map((s) => [s.item.id, s]));
      const resolvedDraftSkills: SkillItem[] = draftMemberSkillIds.map((sid, idx) => {
        const entry = skillById.get(sid);
        return {
          id: sid,
          name: entry?.displayName ?? `Skill (${sid.slice(0, 8)})`,
          ...(entry?.displayProficiency ? { proficiencyLabel: entry.displayProficiency } : {}),
          sortOrder: idx,
        };
      });

      const init = initializeFormFromSkillCategoryDraft({
        item: categoryItem,
        draftRevision,
        draftSkillIds: draftMemberSkillIds,
        resolvedDraftSkills,
      });

      setFormValues(init.values);
      setExpectedDraftRevisionId(categoryItem.draft_revision_id);
      setCurrentDraftRevisionNumber(draftRevision?.revision_number ?? null);
      setIsDirty(false);
      setLoadState({
        phase: 'ready',
        categoryItem,
        draftRevision,
        publishedRevision,
        allSkills,
        legacyNotice: init.legacyNotice,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [authorizedUserId, categoryId, client, reloadNonce, retryOwnerVerification, status]);

  const allSkills = useMemo(
    () => (loadState.phase === 'ready' ? loadState.allSkills : []),
    [loadState],
  );

  const selectedSkillObjects = useMemo<SkillItem[]>(() => {
    const byId = new Map(allSkills.map((s) => [s.item.id, s]));
    return formValues.selectedSkillIds.map((sid, idx) => {
      const entry = byId.get(sid);
      return {
        id: sid,
        name: entry?.displayName ?? `Missing (${sid.slice(0, 8)})`,
        ...(entry?.displayProficiency ? { proficiencyLabel: entry.displayProficiency } : {}),
        sortOrder: idx,
      };
    });
  }, [allSkills, formValues.selectedSkillIds]);

  const updateField = <K extends keyof SkillCategoryDraftFormValues>(
    key: K,
    value: SkillCategoryDraftFormValues[K],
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

    const validated = buildAndValidateSkillCategoryDraftPayload(formValues, {
      contentItemId: categoryId ?? null,
      selectedSkills: selectedSkillObjects,
    });
    if (!validated.ok) {
      setValidationErrors(validated.issues);
      return;
    }

    setValidationErrors([]);
    inFlightSaveRef.current = true;
    setIsSaving(true);

    try {
      const saveRes = await saveSkillCategoryDraft(client, {
        contentItemId: categoryId ?? null,
        expectedDraftRevisionId,
        payload: validated.payload,
        draftSortOrder: validated.draftSortOrder,
        draftIsEnabled: validated.draftIsEnabled,
        skillItemIds: validated.skillItemIds,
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
        `Saved immutable draft Revision #${saved.revision_number} with ${validated.skillItemIds.length} ordered skill link(s). Published category memberships remain untouched until published.`,
      );

      if (isCreateMode) {
        navigate(`/skills/categories/${saved.content_item_id}/edit`, {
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
    loadState.phase === 'ready' && loadState.categoryItem?.archived_at != null;

  return (
    <CmsShell
      pageTitle={isCreateMode ? 'New Skill Category Draft' : 'Edit Skill Category Draft'}
      sectionBadge="M8.2 · Skills"
    >
      <div className="mx-auto max-w-4xl space-y-6">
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
                  ? 'Create Skill Category Draft'
                  : formValues.name.trim() || 'Edit Skill Category Draft'}
              </h1>
            </div>

            {!isCreateMode && categoryId && (
              <Link
                to={`/skills/categories/${categoryId}/preview`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3.5 py-2 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
              >
                <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian" />
                Private Draft Preview
              </Link>
            )}
          </div>
        </section>

        {loadState.phase === 'loading' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-border-light bg-surface px-6 py-10 text-sm text-ink-secondary"
          >
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-accent" />
            <span>Loading skill category editor and skill pool…</span>
          </div>
        )}

        {loadState.phase === 'not_found' && (
          <section role="alert" className="rounded-xl border border-border-strong bg-surface p-6 text-sm">
            <h2 className="font-display text-lg font-bold text-ink-primary">
              Skill category not found
            </h2>
            <p className="mt-1 text-ink-secondary">
              No category matching <code className="font-mono-tech">{categoryId}</code> exists or
              you do not have access.
            </p>
          </section>
        )}

        {loadState.phase === 'error' && (
          <section
            role="alert"
            className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900"
          >
            <div>
              <h2 className="font-display text-lg font-bold">Failed to load category editor</h2>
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

        {loadState.phase === 'ready' && (
          <>
            {!isCreateMode && client && loadState.categoryItem && (
              <PublishWorkflowPanel
                mode="skill_category"
                client={client}
                itemTitle={formValues.name.trim() || 'Skill Category'}
                projectItem={loadState.categoryItem}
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
              {/* Pointer Status & Alerts */}
              <section
                aria-label="Draft pointer metadata"
                className="rounded-xl border border-border-light bg-surface p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {loadState.categoryItem ? (
                      <ProjectLifecycleBadges
                        status={classifyContentItem(loadState.categoryItem)}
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
                      This category is archived (<code className="font-mono-tech">archived_at</code>{' '}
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
                        : 'Failed to save category draft'}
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

              {/* Category Metadata */}
              <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs space-y-5">
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Category Metadata
                </h2>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="cat-name"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Category Name *
                    </label>
                    <input
                      id="cat-name"
                      type="text"
                      required
                      disabled={isArchived}
                      value={formValues.name}
                      onChange={(e) => updateField('name', e.target.value)}
                      placeholder="e.g. Backend & Languages"
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cat-sort-order"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Display Sort Order *
                    </label>
                    <input
                      id="cat-sort-order"
                      type="number"
                      min={0}
                      step={1}
                      disabled={isArchived}
                      value={formValues.draftSortOrder}
                      onChange={(e) => updateField('draftSortOrder', e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 font-mono-tech text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="cat-description"
                      className="block font-mono-tech text-[11px] uppercase tracking-[0.12em] text-ink-tertiary"
                    >
                      Category Description *
                    </label>
                    <textarea
                      id="cat-description"
                      rows={3}
                      required
                      disabled={isArchived}
                      value={formValues.description}
                      onChange={(e) => updateField('description', e.target.value)}
                      placeholder="Concise summary of architectural scope covered by this skill group."
                      className="mt-1.5 w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink-primary">
                      <input
                        id="cat-draft-enabled"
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

              {/* Membership Editor */}
              <section className="rounded-xl border border-border-light bg-surface p-5 sm:p-6 shadow-xs">
                <CategoryMembershipSelector
                  currentCategoryId={categoryId ?? null}
                  allSkills={loadState.allSkills}
                  selectedSkillIds={formValues.selectedSkillIds}
                  onChange={(nextIds) => updateField('selectedSkillIds', nextIds)}
                  disabled={isArchived}
                />
              </section>

              {/* Save Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-strong bg-surface p-5 shadow-xs">
                <div className="text-xs text-ink-secondary">
                  {isCreateMode
                    ? 'Creates a new skill category and immutable draft revision r1 with selected memberships.'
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
                    {isSaving ? 'Saving category draft…' : 'Save Category Draft Revision'}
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
