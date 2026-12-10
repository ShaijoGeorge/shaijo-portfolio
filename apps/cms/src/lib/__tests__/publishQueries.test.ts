import { describe, expect, it } from 'vitest';
import {
  fetchPortfolioPublishState,
  invokePublishWorkflow,
  type PublishWorkflowResultPayload,
} from '../publishQueries';
import { createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';

function makeWorkflowResult(
  overrides: Partial<PublishWorkflowResultPayload> = {},
): PublishWorkflowResultPayload {
  return {
    overallStatus: 'complete',
    action: 'publish',
    contentItemId: 'proj-1',
    generation: 3,
    stages: {
      auth: { ok: true, detail: 'Owner verified' },
      database: { ok: true, status: 'committed', detail: 'Published revision committed' },
      lock: { ok: true, status: 'acquired_and_released', generation: 3, detail: 'Released' },
      snapshotBuild: {
        ok: true,
        status: 'built',
        byteSize: 18400,
        sha256: 'a'.repeat(64),
        projectCount: 6,
        detail: 'Built snapshot',
      },
      immutableUpload: {
        ok: true,
        status: 'uploaded',
        path: `snapshots/v1/portfolio-${'a'.repeat(64)}.json`,
        sha256: 'a'.repeat(64),
        cacheControl: '31536000',
        detail: 'Uploaded',
      },
      manifestUpdate: {
        ok: true,
        status: 'updated',
        path: 'manifests/latest.json',
        cacheControl: '0',
        manifest: null,
        detail: 'Updated manifest',
      },
      deployHook: {
        ok: true,
        status: 'disabled',
        requestedAt: null,
        detail: 'Disabled',
      },
    },
    message: 'Publishing pipeline completed cleanly (generation 3).',
    issues: [],
    ...overrides,
  };
}

describe('publishQueries', () => {
  it('fetches singleton portfolio_publish_state safely via owner RLS', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession('owner-1', 'owner@portfolio.test'),
      onTableQuery: (req) => {
        expect(req.table).toBe('portfolio_publish_state');
        return {
          data: [
            {
              id: 1,
              snapshot_generation: 4,
              publish_lock_token: null,
              publish_lock_expires_at: null,
              active_snapshot_path: `snapshots/v1/portfolio-${'b'.repeat(64)}.json`,
              active_snapshot_sha256: 'b'.repeat(64),
              active_snapshot_byte_size: 20480,
              active_snapshot_project_count: 6,
              active_manifest_updated_at: '2026-12-10T10:00:00Z',
              last_deploy_status: 'requested',
              last_deploy_requested_at: '2026-12-10T10:00:02Z',
              last_deploy_error: null,
              updated_at: '2026-12-10T10:00:02Z',
            },
          ],
          error: null,
        };
      },
    });

    const res = await fetchPortfolioPublishState(harness.client);
    expect(res.error).toBeNull();
    expect(res.state?.snapshot_generation).toBe(4);
    expect(res.state?.last_deploy_status).toBe('requested');
  });

  it('handles complete success, 207 partial failure, and structured HTTP conflict errors from Edge Function', async () => {
    const okHarness = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: makeWorkflowResult(),
        error: null,
      }),
    });

    const okOutcome = await invokePublishWorkflow(okHarness.client, {
      action: 'publish',
      contentItemId: 'proj-1',
      expectedRevisionId: 'rev-1',
    });
    expect(okOutcome.ok).toBe(true);
    if (okOutcome.ok) {
      expect(okOutcome.result.generation).toBe(3);
    }

    const partialHarness = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: makeWorkflowResult({
          overallStatus: 'partial_failure',
          message: 'Snapshot updated in Storage, but deploy hook failed.',
        }),
        error: null,
      }),
    });

    const partialOutcome = await invokePublishWorkflow(partialHarness.client, {
      action: 'reconcile',
    });
    expect(partialOutcome.ok).toBe(false);
    if (!partialOutcome.ok) {
      expect(partialOutcome.statusCode).toBe(207);
      expect(partialOutcome.result?.overallStatus).toBe('partial_failure');
    }

    const conflictPayload = makeWorkflowResult({
      overallStatus: 'conflict',
      message: 'Stale draft revision conflict.',
    });
    const conflictHarness = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: null,
        error: {
          message: 'Edge Function returned a non-2xx status code',
          context: new Response(JSON.stringify(conflictPayload), { status: 409 }),
        },
      }),
    });

    const conflictOutcome = await invokePublishWorkflow(conflictHarness.client, {
      action: 'publish',
      contentItemId: 'proj-1',
      expectedRevisionId: 'rev-stale',
    });
    expect(conflictOutcome.ok).toBe(false);
    if (!conflictOutcome.ok) {
      expect(conflictOutcome.statusCode).toBe(409);
      expect(conflictOutcome.result?.overallStatus).toBe('conflict');
      expect(conflictOutcome.error.message).toBe('Stale draft revision conflict.');
    }
  });
});
