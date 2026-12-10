// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import type { PublishWorkflowResultPayload } from '../../lib/publishQueries';
import {
  createDeferred,
  createMockSupabaseHarness,
  makeSession,
  type MockFunctionInvokeResult,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const PROJECT_ID = '11111111-1111-4111-a111-111111111111';
const DRAFT_REV_ID = '22222222-2222-4222-a222-222222222222';
const PUB_REV_ID = '33333333-3333-4333-a333-333333333333';

function makeWorkflowResult(
  overrides: Partial<PublishWorkflowResultPayload> = {},
): PublishWorkflowResultPayload {
  return {
    overallStatus: 'complete',
    action: 'publish',
    contentItemId: PROJECT_ID,
    generation: 2,
    stages: {
      auth: { ok: true, detail: 'Owner identity verified.' },
      database: { ok: true, status: 'committed', detail: 'Published pointers committed.' },
      lock: {
        ok: true,
        status: 'acquired_and_released',
        generation: 2,
        detail: 'Released lock.',
      },
      snapshotBuild: {
        ok: true,
        status: 'built',
        byteSize: 19200,
        sha256: 'c'.repeat(64),
        projectCount: 6,
        detail: 'Snapshot validated.',
      },
      immutableUpload: {
        ok: true,
        status: 'uploaded',
        path: `snapshots/v1/portfolio-${'c'.repeat(64)}.json`,
        sha256: 'c'.repeat(64),
        cacheControl: '31536000',
        detail: 'Immutable snapshot uploaded.',
      },
      manifestUpdate: {
        ok: true,
        status: 'updated',
        path: 'manifests/latest.json',
        cacheControl: '0',
        manifest: null,
        detail: 'Manifest updated to generation 2.',
      },
      deployHook: {
        ok: true,
        status: 'requested',
        requestedAt: '2026-12-10T12:00:00Z',
        detail: 'Rebuild request accepted by Vercel deploy hook.',
      },
    },
    message: 'Publishing pipeline completed cleanly (generation 2).',
    issues: [],
    ...overrides,
  };
}

function makeEditorAndPublishHarness(options?: {
  publishedRevisionId?: string | null;
  publishedIsEnabled?: boolean;
  onFunctionInvoke?: (
    fnName: string,
    invokeOptions?: { body?: unknown },
  ) => Promise<MockFunctionInvokeResult> | MockFunctionInvokeResult;
}) {
  let pubRevId =
    options?.publishedRevisionId !== undefined ? options.publishedRevisionId : PUB_REV_ID;
  let pubEnabled =
    options?.publishedIsEnabled !== undefined ? options.publishedIsEnabled : Boolean(pubRevId);
  let snapshotGeneration = 1;

  const basePayload = {
    title: 'SimplifyThem ERP',
    subtitle: 'Modular SME Resource Platform',
    category: 'Backend & ERP',
    featured: true,
    summary: 'Existing summary.',
    architectureHighlights: ['Strict tenant isolation'],
    stack: ['PHP 8.4', 'PostgreSQL'],
    caseStudy: {
      problem: 'Tenant isolation constraint.',
      solution: 'Doctrine SQL filters.',
      keyMechanisms: [{ label: 'SQLFilter', detail: 'Injects tenant_id predicates.' }],
    },
  };

  return {
    setServerState(next: {
      publishedRevisionId?: string | null;
      publishedIsEnabled?: boolean;
      generation?: number;
    }) {
      if (next.publishedRevisionId !== undefined) pubRevId = next.publishedRevisionId;
      if (next.publishedIsEnabled !== undefined) pubEnabled = next.publishedIsEnabled;
      if (next.generation !== undefined) snapshotGeneration = next.generation;
    },
    harnessOptions: {
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: (req: {
        table: string;
        filters?: Array<{ op: string; column: string; value: unknown }>;
      }) => {
        if (req.table === 'portfolio_publish_state') {
          return {
            data: [
              {
                id: 1,
                snapshot_generation: snapshotGeneration,
                publish_lock_token: null,
                publish_lock_expires_at: null,
                active_snapshot_path: `snapshots/v1/portfolio-${'a'.repeat(64)}.json`,
                active_snapshot_sha256: 'a'.repeat(64),
                active_snapshot_byte_size: 18000,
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
        }
        if (req.table === 'content_items') {
          const isSkill = req.filters?.some(
            (f) => f.op === 'eq' && f.column === 'content_type' && f.value === 'skill',
          );
          if (isSkill) {
            return { data: [], error: null, count: 0 };
          }
          return {
            data: [
              {
                id: PROJECT_ID,
                content_type: 'project',
                draft_slug: 'simplifythem',
                published_slug: pubRevId ? 'simplifythem' : null,
                draft_revision_id: DRAFT_REV_ID,
                published_revision_id: pubRevId,
                draft_sort_order: 0,
                published_sort_order: 0,
                draft_is_enabled: true,
                published_is_enabled: pubEnabled,
                archived_at: null,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-05T00:00:00Z',
                published_at: pubRevId ? '2026-12-01T12:00:00Z' : null,
              },
            ],
            error: null,
            count: 1,
          };
        }
        if (req.table === 'content_revisions') {
          return {
            data: [
              {
                id: DRAFT_REV_ID,
                content_item_id: PROJECT_ID,
                revision_number: 2,
                schema_version: 1,
                payload: basePayload,
                change_summary: 'Draft v2',
                created_by: OWNER_ID,
                created_at: '2026-12-05T00:00:00Z',
              },
              ...(pubRevId
                ? [
                    {
                      id: PUB_REV_ID,
                      content_item_id: PROJECT_ID,
                      revision_number: 1,
                      schema_version: 1,
                      payload: basePayload,
                      change_summary: 'Initial publish',
                      created_by: OWNER_ID,
                      created_at: '2026-12-01T00:00:00Z',
                    },
                  ]
                : []),
            ],
            error: null,
          };
        }
        return { data: [], error: null };
      },
      onFunctionInvoke: options?.onFunctionInvoke,
    },
  };
}

describe('PublishWorkflow CMS integration (M7.5)', () => {
  it('requires explicit confirmation before publishing, disables publish when dirty, and displays async deploy status honestly', async () => {
    const deferredInvoke = createDeferred<MockFunctionInvokeResult>();
    const setup = makeEditorAndPublishHarness({
      onFunctionInvoke: async () => await deferredInvoke.promise,
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    const { unmount } = render(
      <MemoryRouter initialEntries={[`/projects/${PROJECT_ID}/edit`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    const publishTrigger = await screen.findByRole('button', {
      name: /publish draft revision r2/i,
    });

    // Editing form makes it dirty and disables direct publish until draft is saved
    const titleInput = screen.getByLabelText(/^title/i);
    fireEvent.change(titleInput, { target: { value: 'Unsaved Title Edit' } });
    expect(publishTrigger).toBeDisabled();
    expect(
      screen.getByText(/save your draft revision before publishing/i),
    ).toBeInTheDocument();

    // Verify clean state confirmation flow on workspace Rebuild button while dirty
    const rebuildButton = screen.getByRole('button', {
      name: /rebuild published snapshot/i,
    });
    fireEvent.click(rebuildButton);
    expect(
      screen.getByRole('dialog', { name: /confirm snapshot rebuild and reconciliation/i }),
    ).toBeInTheDocument();
    expect(harness.spies.functionsInvoke).not.toHaveBeenCalled();

    // Cancel confirmation cleanly
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(harness.spies.functionsInvoke).not.toHaveBeenCalled();

    // Unmount and render clean editor with zero dirty edits to test Publish confirmation
    unmount();
    const cleanHarness = createMockSupabaseHarness({
      ...setup.harnessOptions,
      onFunctionInvoke: async () => await deferredInvoke.promise,
    });

    const view = render(
      <MemoryRouter initialEntries={[`/projects/${PROJECT_ID}/edit`]}>
        <App clientOverride={cleanHarness.client} />
      </MemoryRouter>,
    );

    const cleanPublishBtn = await view.findByRole('button', {
      name: /publish draft revision r2/i,
    });
    fireEvent.click(cleanPublishBtn);

    const confirmPublishBtn = await view.findByRole('button', {
      name: /confirm publish/i,
    });
    expect(cleanHarness.spies.functionsInvoke).not.toHaveBeenCalled();

    fireEvent.click(confirmPublishBtn);
    await waitFor(() => {
      expect(cleanHarness.spies.functionsInvoke).toHaveBeenCalledTimes(1);
    });
    expect(cleanHarness.spies.functionsInvoke).toHaveBeenCalledWith('publish-portfolio', {
      body: {
        action: 'publish',
        contentItemId: PROJECT_ID,
        expectedRevisionId: DRAFT_REV_ID,
      },
    });

    setup.setServerState({ publishedRevisionId: DRAFT_REV_ID, generation: 2 });
    deferredInvoke.resolve({
      data: makeWorkflowResult(),
      error: null,
    });

    expect(
      await view.findByText(/publishing pipeline completed cleanly \(generation 2\)/i),
    ).toBeInTheDocument();
    expect(view.getByText(/requested \(async\)/i)).toBeInTheDocument();
    expect(view.queryByText(/deployment completed/i)).not.toBeInTheDocument();
  });

  it('surfaces partial_failure stage breakdown and lets owner recover via Rebuild Snapshot', async () => {
    let callCount = 0;
    const setup = makeEditorAndPublishHarness({
      onFunctionInvoke: async (_fn, req) => {
        callCount += 1;
        if (callCount === 1) {
          return {
            data: makeWorkflowResult({
              overallStatus: 'partial_failure',
              message:
                'Database changes succeeded, but snapshot generation did not finish. Use Rebuild Published Snapshot to reconcile.',
              stages: {
                auth: { ok: true, detail: 'Owner verified.' },
                database: { ok: true, status: 'committed', detail: 'Published pointers updated.' },
                lock: {
                  ok: true,
                  status: 'acquired_and_released',
                  generation: 2,
                  detail: 'Released.',
                },
                snapshotBuild: {
                  ok: true,
                  status: 'built',
                  byteSize: 19200,
                  sha256: 'c'.repeat(64),
                  projectCount: 6,
                  detail: 'Built.',
                },
                immutableUpload: {
                  ok: true,
                  status: 'uploaded',
                  path: `snapshots/v1/portfolio-${'c'.repeat(64)}.json`,
                  sha256: 'c'.repeat(64),
                  cacheControl: '31536000',
                  detail: 'Uploaded.',
                },
                manifestUpdate: {
                  ok: false,
                  status: 'failed',
                  path: null,
                  cacheControl: null,
                  manifest: null,
                  detail: 'Storage timeout writing manifests/latest.json.',
                },
                deployHook: { ok: false, status: 'skipped', requestedAt: null, detail: 'Skipped.' },
              },
              issues: ['Manifest update failed: Storage timeout writing manifests/latest.json.'],
            }),
            error: null,
          };
        }
        expect(req?.body).toEqual({ action: 'reconcile' });
        return {
          data: makeWorkflowResult({
            action: 'reconcile',
            contentItemId: null,
            generation: 3,
            stages: {
              ...makeWorkflowResult().stages,
              database: {
                ok: true,
                status: 'unchanged',
                detail: 'Reconciling published snapshot from DB.',
              },
              immutableUpload: {
                ok: true,
                status: 'verified_existing',
                path: `snapshots/v1/portfolio-${'c'.repeat(64)}.json`,
                sha256: 'c'.repeat(64),
                cacheControl: '31536000',
                detail: 'Verified existing.',
              },
              deployHook: {
                ok: true,
                status: 'disabled',
                requestedAt: null,
                detail: 'Disabled.',
              },
            },
            message: 'Published snapshot reconciled (generation 3).',
          }),
          error: null,
        };
      },
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    render(
      <MemoryRouter initialEntries={[`/projects/${PROJECT_ID}/edit`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    const visBtn = await screen.findByRole('button', { name: /hide from public/i });
    fireEvent.click(visBtn);
    fireEvent.click(await screen.findByRole('button', { name: /confirm hide from public/i }));

    expect(
      await screen.findByText(/partial failure: database changes succeeded/i),
    ).toBeInTheDocument();

    const recoveryBtn = screen.getByRole('button', { name: /retry via rebuild snapshot/i });
    fireEvent.click(recoveryBtn);
    fireEvent.click(await screen.findByRole('button', { name: /confirm recovery rebuild/i }));

    expect(
      await screen.findByText(/published snapshot reconciled \(generation 3\)/i),
    ).toBeInTheDocument();
  });

  it('displays workspace snapshot status and reconcile control on ProjectsPage', async () => {
    const setup = makeEditorAndPublishHarness({
      onFunctionInvoke: async () => ({
        data: makeWorkflowResult({
          action: 'reconcile',
          contentItemId: null,
          message: 'Published snapshot reconciled (generation 2).',
        }),
        error: null,
      }),
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    render(
      <MemoryRouter initialEntries={['/projects']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /published snapshot & manifest status/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/6 visible projects in snapshot/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /rebuild published snapshot/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm rebuild snapshot/i }));

    expect(
      await screen.findByText(/published snapshot reconciled \(generation 2\)/i),
    ).toBeInTheDocument();
  });

  it('requires confirmation before unpublishing and shows reload recovery on 409 conflict', async () => {
    let conflictPhase = true;
    const setup = makeEditorAndPublishHarness({
      onFunctionInvoke: async (_fn, req) => {
        if (conflictPhase) {
          return {
            data: null,
            error: {
              message: 'Edge Function returned a non-2xx status code',
              context: new Response(
                JSON.stringify(
                  makeWorkflowResult({
                    overallStatus: 'conflict',
                    action: 'publish',
                    message: 'Stale draft revision conflict. Reload the project and try again.',
                    stages: {
                      auth: { ok: true, detail: 'Owner verified.' },
                      database: {
                        ok: false,
                        status: 'failed',
                        detail: 'Draft revision pointer changed on server.',
                      },
                      lock: { ok: false, status: 'skipped', generation: null, detail: 'Not started.' },
                      snapshotBuild: {
                        ok: false,
                        status: 'skipped',
                        byteSize: null,
                        sha256: null,
                        projectCount: null,
                        detail: 'Not started.',
                      },
                      immutableUpload: {
                        ok: false,
                        status: 'skipped',
                        path: null,
                        sha256: null,
                        cacheControl: null,
                        detail: 'Not started.',
                      },
                      manifestUpdate: {
                        ok: false,
                        status: 'skipped',
                        path: null,
                        cacheControl: null,
                        manifest: null,
                        detail: 'Not started.',
                      },
                      deployHook: { ok: false, status: 'skipped', requestedAt: null, detail: 'Not started.' },
                    },
                    issues: ['Draft revision mismatch.'],
                  }),
                ),
                { status: 409 },
              ),
            },
          };
        }

        expect(req?.body).toEqual({
          action: 'unpublish',
          contentItemId: PROJECT_ID,
        });
        setup.setServerState({ publishedRevisionId: null, publishedIsEnabled: false });
        return {
          data: makeWorkflowResult({
            action: 'unpublish',
            generation: 4,
            message: 'Publishing pipeline completed cleanly (generation 4).',
          }),
          error: null,
        };
      },
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    render(
      <MemoryRouter initialEntries={[`/projects/${PROJECT_ID}/edit`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /publish draft revision r2/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm publish/i }));

    expect(await screen.findByText(/stale draft revision conflict/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload latest state/i })).toBeInTheDocument();

    conflictPhase = false;
    fireEvent.click(screen.getByRole('button', { name: /unpublish project/i }));
    expect(
      screen.getByRole('dialog', { name: /confirm unpublishing project/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /confirm unpublish project/i }));

    expect(
      await screen.findByText(/publishing pipeline completed cleanly \(generation 4\)/i),
    ).toBeInTheDocument();
  });
});
