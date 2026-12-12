import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchPortfolioPublishState,
  invokePublishWorkflow,
  type InvokePublishWorkflowOutcome,
  type PortfolioPublishStateRecord,
  type PublishWorkflowAction,
  type PublishWorkflowRequestPayload,
} from '../../lib/publishQueries';
import type { CmsProjectItemRow, CmsProjectRevisionRow } from '../../lib/projectManagement';
import { classifyContentItem, formatActivityTimestamp } from '../../lib/statusSummary';
import type { CmsSupabaseClient } from '../../lib/supabaseClient';

interface PendingConfirmationState {
  readonly action: PublishWorkflowAction;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly request: PublishWorkflowRequestPayload;
}

export interface PublishWorkflowPanelProps {
  readonly mode:
    | 'project'
    | 'experience'
    | 'skill'
    | 'skill_category'
    | 'education'
    | 'certification'
    | 'profile'
    | 'site_settings'
    | 'navigation_item'
    | 'social_link'
    | 'contact_link'
    | 'section_configuration'
    | 'workspace';
  readonly client: CmsSupabaseClient;
  readonly itemTitle?: string;
  readonly projectItem?: CmsProjectItemRow;
  readonly draftRevision?: CmsProjectRevisionRow | null;
  readonly publishedRevision?: CmsProjectRevisionRow | null;
  readonly currentDraftRevisionId?: string | null;
  readonly currentDraftRevisionNumber?: number | null;
  readonly isDirty?: boolean;
  readonly hasLegacyIssues?: boolean;
  readonly externalOutcome?: InvokePublishWorkflowOutcome | null;
  readonly onOutcomeChange?: (outcome: InvokePublishWorkflowOutcome | null) => void;
  readonly onDatabaseMutated?: () => void;
  readonly onAuthInvalid?: () => void;
}

function formatBytesLabel(byteSize: number | null): string {
  if (byteSize === null || !Number.isFinite(byteSize)) {
    return '—';
  }
  if (byteSize < 1024) {
    return `${byteSize} B`;
  }
  return `${(byteSize / 1024).toFixed(1)} KiB`;
}

function formatStageStatusLabel(stageName: string, status: string, ok: boolean): string {
  if (stageName === 'deployHook') {
    switch (status) {
      case 'requested':
        return 'Requested (async)';
      case 'disabled':
        return 'Disabled';
      case 'not_configured':
        return 'Not configured';
      case 'failed':
        return 'Failed';
      default:
        return 'Skipped';
    }
  }

  switch (status) {
    case 'committed':
    case 'built':
    case 'uploaded':
    case 'updated':
    case 'acquired_and_released':
      return 'Complete';
    case 'verified_existing':
      return 'Verified existing';
    case 'unchanged':
      return 'Unchanged';
    case 'acquired_release_failed':
      return 'Lock release failed';
    case 'conflict':
      return 'Conflict';
    case 'failed':
      return 'Failed';
    default:
      return ok ? 'OK' : 'Skipped';
  }
}

function stageBadgeClass(ok: boolean, status?: string): string {
  if (status === 'disabled' || status === 'not_configured' || status === 'skipped' || status === 'unchanged') {
    return 'border-border-strong bg-paper text-ink-secondary';
  }
  if (ok) {
    return 'border-viridian/30 bg-viridian/10 text-viridian';
  }
  return 'border-red-300 bg-red-50 text-red-900';
}

const ENTITY_MODE_LABELS: Record<
  'project' | 'experience' | 'skill' | 'skill_category' | 'education' | 'certification' | 'profile' | 'site_settings' | 'navigation_item' | 'social_link' | 'contact_link' | 'section_configuration',
  string
> = {
  project: 'Project',
  experience: 'Experience',
  skill: 'Skill',
  skill_category: 'Skill Category',
  education: 'Education',
  certification: 'Certification',
  profile: 'Profile',
  site_settings: 'Site Settings',
  navigation_item: 'Navigation Item',
  social_link: 'Social Link',
  contact_link: 'Contact Link',
  section_configuration: 'Appearance',
};

function deployStateLabel(status: PortfolioPublishStateRecord['last_deploy_status']): string {
  switch (status) {
    case 'requested':
      return 'Rebuild requested (asynchronous)';
    case 'disabled':
      return 'Disabled';
    case 'not_configured':
      return 'Hook URL not configured';
    case 'failed':
      return 'Last deploy request failed';
    default:
      return 'Never requested';
  }
}

export function PublishWorkflowPanel({
  mode,
  client,
  itemTitle,
  projectItem,
  publishedRevision,
  currentDraftRevisionId,
  currentDraftRevisionNumber,
  isDirty = false,
  hasLegacyIssues = false,
  externalOutcome,
  onOutcomeChange,
  onDatabaseMutated,
  onAuthInvalid,
}: PublishWorkflowPanelProps) {
  const [publishState, setPublishState] = useState<PortfolioPublishStateRecord | null>(null);
  const [stateError, setStateError] = useState<string | null>(null);
  const [loadingState, setLoadingState] = useState(true);
  const [localOutcome, setLocalOutcome] = useState<InvokePublishWorkflowOutcome | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmationState | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);

  const inFlightRef = useRef(false);
  const outcome = externalOutcome !== undefined ? externalOutcome : localOutcome;
  const setOutcome = useCallback(
    (next: InvokePublishWorkflowOutcome | null) => {
      if (onOutcomeChange) {
        onOutcomeChange(next);
      } else {
        setLocalOutcome(next);
      }
    },
    [onOutcomeChange],
  );

  const loadPublishState = useCallback(async () => {
    setLoadingState(true);
    setStateError(null);
    const res = await fetchPortfolioPublishState(client);
    setLoadingState(false);

    if (res.error) {
      setStateError(res.error.message);
      if (res.error.kind === 'auth_invalid' && onAuthInvalid) {
        onAuthInvalid();
      }
      return;
    }

    setPublishState(res.state);
  }, [client, onAuthInvalid]);

  useEffect(() => {
    void loadPublishState();
  }, [loadPublishState]);

  const isEntityMode = mode !== 'workspace';
  const entityLabel = mode === 'workspace' ? 'Project' : ENTITY_MODE_LABELS[mode];
  const effectiveDraftRevisionId =
    currentDraftRevisionId ?? projectItem?.draft_revision_id ?? null;
  const isArchived = projectItem?.archived_at != null;
  const isPublished = projectItem?.published_revision_id != null;
  const isPublishedVisible = projectItem?.published_is_enabled === true;
  const statusSummary = projectItem ? classifyContentItem(projectItem) : null;

  const startConfirmation = (confirmation: PendingConfirmationState) => {
    if (isExecuting) {
      return;
    }
    setPendingConfirmation(confirmation);
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirmation || inFlightRef.current) {
      return;
    }

    const request = pendingConfirmation.request;
    inFlightRef.current = true;
    setIsExecuting(true);
    setPendingConfirmation(null);

    try {
      const response = await invokePublishWorkflow(client, request);
      setOutcome(response);

      if (!response.ok && response.error.kind === 'auth_invalid' && onAuthInvalid) {
        onAuthInvalid();
        return;
      }

      await loadPublishState();

      const dbCommitted =
        response.ok ||
        (response.result !== null && response.result.stages.database.status === 'committed');
      if (dbCommitted && request.action !== 'reconcile' && onDatabaseMutated) {
        onDatabaseMutated();
      }
    } finally {
      inFlightRef.current = false;
      setIsExecuting(false);
    }
  };

  const workflowResult = outcome?.ok
    ? outcome.result
    : outcome && outcome.result
      ? outcome.result
      : null;

  const isPartialFailure = workflowResult?.overallStatus === 'partial_failure';
  const dbMutatedDuringPartialFailure =
    isPartialFailure && workflowResult?.stages.database.status === 'committed';
  const isConflictFailure = workflowResult?.overallStatus === 'conflict';

  return (
    <section
      aria-labelledby={
        isEntityMode ? 'publish-workflow-heading' : 'workspace-snapshot-heading'
      }
      className="rounded-xl border border-border-strong bg-surface p-5 sm:p-6 shadow-xs space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] uppercase tracking-[0.12em] text-viridian">
            <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
            Trusted Server-Side Snapshot Pipeline
          </p>
          <h2
            id={isEntityMode ? 'publish-workflow-heading' : 'workspace-snapshot-heading'}
            className="font-display text-lg font-bold text-ink-primary"
          >
            {isEntityMode
              ? 'Publish & Snapshot Controls'
              : 'Published Snapshot & Manifest Status'}
          </h2>
          <p className="text-xs leading-relaxed text-ink-secondary">
            {isEntityMode
              ? 'Publishes only through the trusted publish-portfolio Edge Function, rebuilds and hashes the canonical snapshot JSON, updates manifests/latest.json, and optionally dispatches an asynchronous Vercel rebuild hook.'
              : 'Displays active committed Storage snapshot metadata and lets you reconcile the published snapshot directly from committed PostgreSQL state.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadPublishState()}
          disabled={loadingState || isExecuting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-stone disabled:opacity-50"
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-3.5 w-3.5 ${loadingState ? 'animate-spin' : ''}`}
          />
          Refresh Snapshot State
        </button>
      </div>

      {/* Snapshot Coordination State Summary */}
      {stateError ? (
        <div
          role="alert"
          className="rounded-lg border border-amber-700/30 bg-amber-50 p-3 text-xs text-amber-950"
        >
          Unable to load snapshot state: {stateError}
        </div>
      ) : (
        <div className="grid gap-3 rounded-lg border border-border-light bg-paper p-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-ink-tertiary">
              Snapshot Generation
            </p>
            <p className="mt-1 font-mono-tech text-sm font-bold text-ink-primary">
              {loadingState && !publishState
                ? 'Loading…'
                : publishState
                  ? `#${publishState.snapshot_generation}`
                  : 'Uninitialized'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-secondary">
              {publishState?.active_snapshot_project_count != null
                ? `${publishState.active_snapshot_project_count} visible projects in snapshot`
                : 'No manifest published yet'}
            </p>
          </div>

          <div>
            <p className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-ink-tertiary">
              Active Immutable Object
            </p>
            <p
              className="mt-1 truncate font-mono-tech text-xs font-semibold text-ink-primary"
              title={publishState?.active_snapshot_path ?? undefined}
            >
              {publishState?.active_snapshot_path ?? '—'}
            </p>
            <p className="mt-0.5 font-mono-tech text-[11px] text-ink-secondary">
              {publishState?.active_snapshot_sha256
                ? `SHA-256 ${publishState.active_snapshot_sha256.slice(0, 12)}… · ${formatBytesLabel(
                    publishState.active_snapshot_byte_size,
                  )}`
                : 'Pending first snapshot build'}
            </p>
          </div>

          <div>
            <p className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-ink-tertiary">
              Latest Manifest Update
            </p>
            <p className="mt-1 font-mono-tech text-xs font-semibold text-ink-primary">
              {publishState?.active_manifest_updated_at
                ? formatActivityTimestamp(publishState.active_manifest_updated_at)
                : 'Not published'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-secondary">manifests/latest.json</p>
          </div>

          <div>
            <p className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-ink-tertiary">
              Deploy Hook Status
            </p>
            <p className="mt-1 font-mono-tech text-xs font-semibold text-ink-primary">
              {publishState ? deployStateLabel(publishState.last_deploy_status) : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-secondary">
              {publishState?.last_deploy_error
                ? publishState.last_deploy_error
                : publishState?.last_deploy_requested_at
                  ? `Requested ${formatActivityTimestamp(publishState.last_deploy_requested_at)}`
                  : 'Optional server-side dispatch'}
            </p>
          </div>
        </div>
      )}

      {/* Per-item preconditions & warnings */}
      {isEntityMode && projectItem && (
        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border-light bg-paper px-3.5 py-2.5 text-ink-secondary">
            <span>
              Public Status:{' '}
              <strong className="font-semibold text-ink-primary">
                {!isPublished
                  ? 'Draft Only (Not Published)'
                  : isPublishedVisible
                    ? projectItem.published_slug
                      ? `Published Live (${projectItem.published_slug})`
                      : 'Published Live'
                    : projectItem.published_slug
                      ? `Published Hidden (${projectItem.published_slug})`
                      : 'Published Hidden'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tech">
              {publishedRevision
                ? `Published r${publishedRevision.revision_number}`
                : 'No published revision'}
            </span>
            {statusSummary?.hasPendingDraftChanges && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-accent">Draft differs from published</span>
              </>
            )}
          </div>

          {isDirty && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-amber-700/30 bg-amber-50 p-3 text-amber-950"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                You have unsaved editor form changes. Save your draft revision before publishing so
                the published snapshot includes your latest edits.
              </span>
            </div>
          )}

          {hasLegacyIssues && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-amber-700/30 bg-amber-50 p-3 text-amber-950"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Existing draft has schema compatibility warnings; server-side publish will re-validate
                strictly against canonical {entityLabel.toLowerCase()} rules.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Primary Workflow Action Buttons */}
      <div className="flex flex-wrap items-center gap-2.5">
        {isEntityMode && projectItem && (
          <>
            <button
              type="button"
              disabled={isExecuting || isArchived || isDirty || !effectiveDraftRevisionId}
              onClick={() => {
                if (!effectiveDraftRevisionId) return;
                startConfirmation({
                  action: 'publish',
                  title: `Confirm publishing "${
                    itemTitle?.trim() || projectItem.draft_slug || projectItem.id
                  }"`,
                  description: `Promotes immutable draft revision${
                    currentDraftRevisionNumber !== null
                      ? ` r${currentDraftRevisionNumber}`
                      : ''
                  } to live public state, builds and hashes the canonical snapshot JSON, uploads to portfolio-snapshots, and updates manifests/latest.json.`,
                  confirmLabel: 'Confirm Publish',
                  request: {
                    action: 'publish',
                    contentItemId: projectItem.id,
                    expectedRevisionId: effectiveDraftRevisionId,
                  },
                });
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2 text-xs font-semibold text-ink-on-dark transition-colors hover:bg-prussian-elevated disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isExecuting ? (
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Rocket aria-hidden="true" className="h-3.5 w-3.5 text-viridian-light" />
              )}
              {currentDraftRevisionNumber !== null
                ? `Publish Draft Revision r${currentDraftRevisionNumber}`
                : 'Publish Draft Revision'}
            </button>

            {isPublished && (
              <>
                <button
                  type="button"
                  disabled={isExecuting || isArchived}
                  onClick={() =>
                    startConfirmation({
                      action: 'set_visibility',
                      title: isPublishedVisible
                        ? `Confirm hiding ${entityLabel.toLowerCase()} from public portfolio`
                        : `Confirm making published ${entityLabel.toLowerCase()} publicly visible`,
                      description: isPublishedVisible
                        ? `Sets published_is_enabled = false while keeping your published pointer and draft history, then rebuilds the public snapshot without this ${entityLabel.toLowerCase()} item.`
                        : `Sets published_is_enabled = true and rebuilds the public snapshot with this ${entityLabel.toLowerCase()} item included.`,
                      confirmLabel: isPublishedVisible
                        ? 'Confirm Hide from Public'
                        : 'Confirm Make Publicly Visible',
                      request: {
                        action: 'set_visibility',
                        contentItemId: projectItem.id,
                        isEnabled: !isPublishedVisible,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-stone disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPublishedVisible ? (
                    <>
                      <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />
                      Hide from Public
                    </>
                  ) : (
                    <>
                      <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian" />
                      Make Publicly Visible
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isExecuting || isArchived}
                  onClick={() =>
                    startConfirmation({
                      action: 'unpublish',
                      title: `Confirm unpublishing ${entityLabel.toLowerCase()}`,
                      description:
                        `Clears published pointers for this ${entityLabel.toLowerCase()} item while preserving all drafts and revision history, then rebuilds the public snapshot without this item.`,
                      confirmLabel: `Confirm Unpublish ${entityLabel}`,
                      request: {
                        action: 'unpublish',
                        contentItemId: projectItem.id,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                  Unpublish {entityLabel}
                </button>
              </>
            )}
          </>
        )}

        <button
          type="button"
          disabled={isExecuting}
          onClick={() =>
            startConfirmation({
              action: 'reconcile',
              title: 'Confirm snapshot rebuild and reconciliation',
              description:
                'Reads committed published database rows without modifying content items, re-validates canonical portfolio JSON, uploads any missing immutable snapshot object, and updates manifests/latest.json.',
              confirmLabel: 'Confirm Rebuild Snapshot',
              request: { action: 'reconcile' },
            })
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-stone disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-3.5 w-3.5 ${isExecuting ? 'animate-spin' : ''}`}
          />
          Rebuild Published Snapshot
        </button>
      </div>

      {/* Inline Explicit Confirmation Gate */}
      {pendingConfirmation && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="publish-confirmation-title"
          className="rounded-lg border border-prussian/30 bg-paper p-4 space-y-3"
        >
          <div className="space-y-1">
            <h3
              id="publish-confirmation-title"
              className="font-display text-sm font-bold text-ink-primary"
            >
              {pendingConfirmation.title}
            </h3>
            <p className="text-xs leading-relaxed text-ink-secondary">
              {pendingConfirmation.description}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void executeConfirmedAction()}
              disabled={isExecuting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {pendingConfirmation.confirmLabel}
            </button>
            <button
              type="button"
              onClick={() => setPendingConfirmation(null)}
              disabled={isExecuting}
              className="rounded-lg border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-stone"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Outcome Banner & Stage-by-Stage Execution Receipt */}
      {outcome && (
        <div
          role={outcome.ok ? 'status' : 'alert'}
          aria-live="polite"
          className={`rounded-lg border p-4 space-y-3 ${
            outcome.ok
              ? 'border-viridian/30 bg-viridian/10 text-ink-primary'
              : isPartialFailure
                ? 'border-amber-700/40 bg-amber-50 text-amber-950'
                : 'border-red-300 bg-red-50 text-red-950'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              {outcome.ok ? (
                <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-viridian" />
              ) : isPartialFailure ? (
                <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
              ) : (
                <XCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              )}
              <div className="space-y-1">
                <p className="text-xs font-semibold">
                  {outcome.ok
                    ? outcome.result.message
                    : outcome.error.message}
                </p>
                {dbMutatedDuringPartialFailure && (
                  <p className="text-xs font-medium">
                    Partial failure: database changes succeeded, but downstream snapshot or deploy
                    stages did not finish cleanly.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isConflictFailure && onDatabaseMutated && (
                <button
                  type="button"
                  onClick={onDatabaseMutated}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                >
                  <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                  Reload latest state
                </button>
              )}
              {isPartialFailure && (
                <button
                  type="button"
                  disabled={isExecuting}
                  onClick={() =>
                    startConfirmation({
                      action: 'reconcile',
                      title: 'Confirm recovery snapshot rebuild',
                      description:
                        'Re-runs snapshot assembly, immutable upload, manifest update, and optional deploy hook without altering committed database rows.',
                      confirmLabel: 'Confirm Recovery Rebuild',
                      request: { action: 'reconcile' },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                  Retry via Rebuild Snapshot
                </button>
              )}
            </div>
          </div>

          {workflowResult && (
            <>
              <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                {(
                  [
                    ['database', 'Database', workflowResult.stages.database],
                    ['lock', 'Snapshot Lock', workflowResult.stages.lock],
                    ['snapshotBuild', 'Snapshot Build', workflowResult.stages.snapshotBuild],
                    ['immutableUpload', 'Immutable Upload', workflowResult.stages.immutableUpload],
                    ['manifestUpdate', 'Manifest Update', workflowResult.stages.manifestUpdate],
                    ['deployHook', 'Deploy Request', workflowResult.stages.deployHook],
                  ] as const
                ).map(([key, label, stage]) => (
                  <div
                    key={key}
                    className="rounded-md border border-border-light bg-surface/90 p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-mono-tech text-[10px] uppercase tracking-wider text-ink-tertiary">
                        {label}
                      </dt>
                      <dd
                        className={`rounded-full border px-2 py-0.5 font-mono-tech text-[10px] font-semibold ${stageBadgeClass(
                          stage.ok,
                          stage.status,
                        )}`}
                      >
                        {formatStageStatusLabel(key, stage.status, stage.ok)}
                      </dd>
                    </div>
                    <p className="text-[11px] leading-snug text-ink-secondary">{stage.detail}</p>
                  </div>
                ))}
              </dl>

              {workflowResult.issues.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-xs">
                  {workflowResult.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
