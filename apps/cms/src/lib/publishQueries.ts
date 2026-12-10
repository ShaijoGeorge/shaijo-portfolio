import type { PublishedSnapshotManifest } from '@shaijo-portfolio/content-schema';
import type { CmsDashboardQueryError } from './cmsQueries';
import type { CmsSupabaseClient } from './supabaseClient';

export const PORTFOLIO_PUBLISH_STATE_COLUMNS =
  'id, snapshot_generation, publish_lock_token, publish_lock_expires_at, active_snapshot_path, active_snapshot_sha256, active_snapshot_byte_size, active_snapshot_project_count, active_manifest_updated_at, last_deploy_status, last_deploy_requested_at, last_deploy_error, updated_at';

export type PublishWorkflowAction =
  | 'publish'
  | 'unpublish'
  | 'set_visibility'
  | 'reconcile';

export type PublishWorkflowRequestPayload =
  | {
      readonly action: 'publish';
      readonly contentItemId: string;
      readonly expectedRevisionId: string;
    }
  | {
      readonly action: 'unpublish';
      readonly contentItemId: string;
    }
  | {
      readonly action: 'set_visibility';
      readonly contentItemId: string;
      readonly isEnabled: boolean;
    }
  | {
      readonly action: 'reconcile';
    };

export type PublishWorkflowOverallStatus =
  | 'complete'
  | 'partial_failure'
  | 'validation_failed'
  | 'conflict'
  | 'failed';

export type DeployHookStageStatus =
  | 'requested'
  | 'disabled'
  | 'not_configured'
  | 'failed'
  | 'skipped';

export interface PublishWorkflowResultPayload {
  readonly overallStatus: PublishWorkflowOverallStatus;
  readonly action: PublishWorkflowAction | null;
  readonly contentItemId: string | null;
  readonly generation: number | null;
  readonly stages: {
    readonly auth: { readonly ok: boolean; readonly detail: string };
    readonly database: {
      readonly ok: boolean;
      readonly status: 'committed' | 'unchanged' | 'skipped' | 'failed';
      readonly detail: string;
    };
    readonly lock: {
      readonly ok: boolean;
      readonly status:
        | 'acquired_and_released'
        | 'acquired_release_failed'
        | 'conflict'
        | 'skipped'
        | 'failed';
      readonly generation: number | null;
      readonly detail: string;
    };
    readonly snapshotBuild: {
      readonly ok: boolean;
      readonly status: 'built' | 'skipped' | 'failed';
      readonly byteSize: number | null;
      readonly sha256: string | null;
      readonly projectCount: number | null;
      readonly detail: string;
    };
    readonly immutableUpload: {
      readonly ok: boolean;
      readonly status: 'uploaded' | 'verified_existing' | 'skipped' | 'failed';
      readonly path: string | null;
      readonly sha256: string | null;
      readonly cacheControl: string | null;
      readonly detail: string;
    };
    readonly manifestUpdate: {
      readonly ok: boolean;
      readonly status: 'updated' | 'skipped' | 'failed';
      readonly path: string | null;
      readonly cacheControl: string | null;
      readonly manifest: PublishedSnapshotManifest | null;
      readonly detail: string;
    };
    readonly deployHook: {
      readonly ok: boolean;
      readonly status: DeployHookStageStatus;
      readonly requestedAt: string | null;
      readonly detail: string;
    };
  };
  readonly message: string;
  readonly issues: readonly string[];
}

export interface PortfolioPublishStateRecord {
  readonly id: number;
  readonly snapshot_generation: number;
  readonly publish_lock_token: string | null;
  readonly publish_lock_expires_at: string | null;
  readonly active_snapshot_path: string | null;
  readonly active_snapshot_sha256: string | null;
  readonly active_snapshot_byte_size: number | null;
  readonly active_snapshot_project_count: number | null;
  readonly active_manifest_updated_at: string | null;
  readonly last_deploy_status: 'never' | 'disabled' | 'not_configured' | 'requested' | 'failed';
  readonly last_deploy_requested_at: string | null;
  readonly last_deploy_error: string | null;
  readonly updated_at: string;
}

export type InvokePublishWorkflowOutcome =
  | {
      readonly ok: true;
      readonly result: PublishWorkflowResultPayload;
    }
  | {
      readonly ok: false;
      readonly statusCode: number | null;
      readonly result: PublishWorkflowResultPayload | null;
      readonly error: CmsDashboardQueryError;
    };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isPublishWorkflowResultPayload(
  value: unknown,
): value is PublishWorkflowResultPayload {
  if (!isPlainRecord(value)) {
    return false;
  }
  return (
    typeof value.overallStatus === 'string' &&
    isPlainRecord(value.stages) &&
    isPlainRecord(value.stages.auth) &&
    isPlainRecord(value.stages.database) &&
    isPlainRecord(value.stages.lock) &&
    isPlainRecord(value.stages.snapshotBuild) &&
    isPlainRecord(value.stages.immutableUpload) &&
    isPlainRecord(value.stages.manifestUpdate) &&
    isPlainRecord(value.stages.deployHook) &&
    typeof value.message === 'string' &&
    Array.isArray(value.issues)
  );
}

export async function fetchPortfolioPublishState(
  client: CmsSupabaseClient,
): Promise<{
  readonly state: PortfolioPublishStateRecord | null;
  readonly error: CmsDashboardQueryError | null;
}> {
  try {
    const { data, error } = await client
      .from('portfolio_publish_state')
      .select(PORTFOLIO_PUBLISH_STATE_COLUMNS)
      .eq('id', 1)
      .limit(1);

    if (error) {
      const code = (error as { code?: string }).code ?? '';
      const message = error.message ?? 'Unable to load publish snapshot state.';
      return {
        state: null,
        error: {
          kind:
            code === '42501' || message.toLowerCase().includes('jwt')
              ? 'auth_invalid'
              : 'query_error',
          message,
        },
      };
    }

    const rows = Array.isArray(data) ? data : [];
    const first = (rows[0] as unknown as PortfolioPublishStateRecord | undefined) ?? null;
    return { state: first, error: null };
  } catch (err) {
    return {
      state: null,
      error: {
        kind: 'network_error',
        message:
          err instanceof Error && err.message.trim().length > 0
            ? err.message
            : 'Network error while reading publish state.',
      },
    };
  }
}

export async function invokePublishWorkflow(
  client: CmsSupabaseClient,
  payload: PublishWorkflowRequestPayload,
): Promise<InvokePublishWorkflowOutcome> {
  try {
    const { data, error } = await client.functions.invoke('publish-portfolio', {
      body: payload,
    });

    if (!error) {
      if (!isPublishWorkflowResultPayload(data)) {
        return {
          ok: false,
          statusCode: null,
          result: null,
          error: {
            kind: 'query_error',
            message: 'Unexpected response payload from publish-portfolio Edge Function.',
          },
        };
      }

      if (data.overallStatus === 'complete') {
        return { ok: true, result: data };
      }

      return {
        ok: false,
        statusCode: data.overallStatus === 'partial_failure' ? 207 : 500,
        result: data,
        error: {
          kind: 'query_error',
          message: data.message || 'Publish workflow did not complete cleanly.',
        },
      };
    }

    let statusCode: number | null = null;
    let parsedResult: PublishWorkflowResultPayload | null = null;
    let extractedMessage = error.message || 'Edge Function invocation failed.';

    const errorContext = (error as { context?: unknown }).context;
    if (errorContext && typeof errorContext === 'object') {
      const responseLike = errorContext as {
        status?: unknown;
        json?: () => Promise<unknown>;
      };
      if (typeof responseLike.status === 'number') {
        statusCode = responseLike.status;
      }
      if (typeof responseLike.json === 'function') {
        try {
          const parsedBody = await responseLike.json();
          if (isPublishWorkflowResultPayload(parsedBody)) {
            parsedResult = parsedBody;
            if (parsedBody.message.trim().length > 0) {
              extractedMessage = parsedBody.message;
            }
          } else if (
            isPlainRecord(parsedBody) &&
            typeof parsedBody.error === 'string' &&
            parsedBody.error.trim().length > 0
          ) {
            extractedMessage = parsedBody.error;
          }
        } catch {
          // Response stream may not contain JSON; retain fallback message.
        }
      }
    }

    const kind =
      statusCode === 401 || statusCode === 403
        ? 'auth_invalid'
        : statusCode === null &&
            extractedMessage.toLowerCase().includes('fetch')
          ? 'network_error'
          : 'query_error';

    return {
      ok: false,
      statusCode,
      result: parsedResult,
      error: {
        kind,
        message: extractedMessage,
      },
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: null,
      result: null,
      error: {
        kind: 'network_error',
        message:
          err instanceof Error && err.message.trim().length > 0
            ? err.message
            : 'Network error calling publish-portfolio Edge Function.',
      },
    };
  }
}
