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
  type MockRpcResult,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';
const EXP_1_ID = '11111111-1111-4111-a111-111111111300';
const EXP_2_ID = '11111111-1111-4111-a111-111111111309';
const REV_1_ID = '22222222-2222-4222-a222-222222220301';
const REV_2_ID = '22222222-2222-4222-a222-222222220302';
const REV_3_ID = '22222222-2222-4222-a222-222222220309';

function makeCofsoPayload(overrides: Record<string, unknown> = {}) {
  return {
    roleTitle: 'Software Engineer',
    company: 'COFSO Technologies',
    employmentType: 'Full-time',
    location: 'Kochi, India',
    startDate: '2024-09',
    endDate: '2026-10',
    isCurrent: false,
    periodLabel: 'September 2024 – October 2026',
    summary: 'Owned multi-tenant ERP architecture and RBAC pipelines.',
    highlights: ['Designed shared-database tenant isolation filtering.'],
    stack: ['PHP', 'Symfony', 'MySQL'],
    ...overrides,
  };
}

function makePublishResult(
  overrides: Partial<PublishWorkflowResultPayload> = {},
): PublishWorkflowResultPayload {
  return {
    overallStatus: 'complete',
    action: 'publish',
    contentItemId: EXP_1_ID,
    generation: 5,
    stages: {
      auth: { ok: true, detail: 'Owner verified.' },
      database: { ok: true, status: 'committed', detail: 'Committed.' },
      lock: {
        ok: true,
        status: 'acquired_and_released',
        generation: 5,
        detail: 'Released.',
      },
      snapshotBuild: {
        ok: true,
        status: 'built',
        byteSize: 18500,
        sha256: 'd'.repeat(64),
        projectCount: 6,
        detail: 'Built.',
      },
      immutableUpload: {
        ok: true,
        status: 'uploaded',
        path: `snapshots/v1/portfolio-${'d'.repeat(64)}.json`,
        sha256: 'd'.repeat(64),
        cacheControl: '31536000',
        detail: 'Uploaded.',
      },
      manifestUpdate: {
        ok: true,
        status: 'updated',
        path: 'manifests/latest.json',
        cacheControl: '0',
        manifest: null,
        detail: 'Updated.',
      },
      deployHook: { ok: true, status: 'disabled', requestedAt: null, detail: 'Disabled.' },
    },
    message: 'Publishing pipeline completed cleanly (generation 5).',
    issues: [],
    ...overrides,
  };
}

function makeExperienceHarnessOptions(options?: {
  onRpc?: (fnName: string, args: Record<string, unknown>) => Promise<MockRpcResult> | MockRpcResult;
  onFunctionInvoke?: (
    fnName: string,
    invokeOptions?: { body?: unknown },
  ) => Promise<MockFunctionInvokeResult> | MockFunctionInvokeResult;
  publishedRevisionId?: string | null;
}) {
  let pubRevId =
    options?.publishedRevisionId !== undefined ? options.publishedRevisionId : REV_1_ID;

  return {
    setPublishedRev(next: string | null) {
      pubRevId = next;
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
                snapshot_generation: 4,
                publish_lock_token: null,
                publish_lock_expires_at: null,
                active_snapshot_path: `snapshots/v1/portfolio-${'a'.repeat(64)}.json`,
                active_snapshot_sha256: 'a'.repeat(64),
                active_snapshot_byte_size: 18400,
                active_snapshot_project_count: 6,
                active_manifest_updated_at: '2026-12-10T10:00:00Z',
                last_deploy_status: 'disabled',
                last_deploy_requested_at: null,
                last_deploy_error: null,
                updated_at: '2026-12-10T10:00:00Z',
              },
            ],
            error: null,
          };
        }

        if (req.table === 'content_items') {
          const idFilter = req.filters?.find((f) => f.op === 'eq' && f.column === 'id');
          const allItems = [
            {
              id: EXP_1_ID,
              content_type: 'experience',
              draft_slug: null,
              published_slug: null,
              draft_revision_id: REV_2_ID,
              published_revision_id: pubRevId,
              draft_sort_order: 0,
              published_sort_order: 0,
              draft_is_enabled: true,
              published_is_enabled: Boolean(pubRevId),
              archived_at: null,
              created_at: '2026-12-01T00:00:00Z',
              updated_at: '2026-12-05T00:00:00Z',
              published_at: pubRevId ? '2026-12-01T12:00:00Z' : null,
            },
            {
              id: EXP_2_ID,
              content_type: 'experience',
              draft_slug: null,
              published_slug: null,
              draft_revision_id: REV_3_ID,
              published_revision_id: null,
              draft_sort_order: 1,
              published_sort_order: 1,
              draft_is_enabled: true,
              published_is_enabled: false,
              archived_at: null,
              created_at: '2026-12-06T00:00:00Z',
              updated_at: '2026-12-07T00:00:00Z',
              published_at: null,
            },
          ];

          const data = idFilter
            ? allItems.filter((item) => item.id === idFilter.value)
            : allItems;
          return { data, error: null, count: data.length };
        }

        if (req.table === 'content_revisions') {
          const itemFilter = req.filters?.find(
            (f) => f.op === 'eq' && f.column === 'content_item_id',
          );
          const allRevs = [
            {
              id: REV_2_ID,
              content_item_id: EXP_1_ID,
              revision_number: 2,
              schema_version: 1,
              payload: makeCofsoPayload(),
              created_at: '2026-12-05T00:00:00Z',
              created_by: OWNER_ID,
            },
            {
              id: REV_1_ID,
              content_item_id: EXP_1_ID,
              revision_number: 1,
              schema_version: 1,
              payload: makeCofsoPayload({ roleTitle: 'Junior Software Engineer' }),
              created_at: '2026-12-01T00:00:00Z',
              created_by: OWNER_ID,
            },
            {
              id: REV_3_ID,
              content_item_id: EXP_2_ID,
              revision_number: 1,
              schema_version: 1,
              payload: makeCofsoPayload({
                roleTitle: 'Systems Fellow',
                company: 'Research Org',
                isCurrent: true,
                endDate: undefined,
                periodLabel: '2026 – Present',
                stack: ['Rust', 'PostgreSQL'],
              }),
              created_at: '2026-12-07T00:00:00Z',
              created_by: OWNER_ID,
            },
          ];

          const data = itemFilter
            ? allRevs.filter((rev) => rev.content_item_id === itemFilter.value)
            : allRevs;
          return { data, error: null, count: data.length };
        }

        return { data: [], error: null };
      },
      onRpc: options?.onRpc,
      onFunctionInvoke: options?.onFunctionInvoke,
    },
  };
}

describe('Experience CMS module (M8.1)', () => {
  it('blocks unauthenticated callers and non-owners from accessing Experience routes', async () => {
    const queriedTables: string[] = [];
    const nonOwnerHarness = createMockSupabaseHarness({
      initialSession: makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [], error: null }),
      onTableQuery: (req) => {
        queriedTables.push(req.table);
        return { data: [], error: null };
      },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/experience']}>
        <App clientOverride={nonOwnerHarness.client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /cms access restricted/i }),
    ).toBeInTheDocument();
    expect(queriedTables).toHaveLength(0);
    unmount();

    const anonHarness = createMockSupabaseHarness({
      initialSession: null,
      onTableQuery: (req) => {
        queriedTables.push(req.table);
        return { data: [], error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={[`/experience/${EXP_1_ID}/preview`]}>
        <App clientOverride={anonHarness.client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /sign in to portfolio studio/i }),
    ).toBeInTheDocument();
    expect(queriedTables).toHaveLength(0);
  });

  it('lists Experience entries, supports search/filter/revision inspection, and provides archive controls for owner', async () => {
    const setup = makeExperienceHarnessOptions();
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    render(
      <MemoryRouter initialEntries={['/experience']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { level: 2, name: 'Software Engineer' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Systems Fellow' })).toBeInTheDocument();

    // Archive controls should be present for the authenticated owner.
    const archiveButtons = screen.getAllByRole('button', { name: /archive/i });
    expect(archiveButtons.length).toBeGreaterThan(0);

    // Filter to current role
    fireEvent.change(screen.getByLabelText(/role state/i), { target: { value: 'current' } });
    expect(screen.queryByRole('heading', { level: 2, name: 'Software Engineer' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Systems Fellow' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /clear role filter/i }));
    expect(screen.getByRole('heading', { level: 2, name: 'Software Engineer' })).toBeInTheDocument();

    // Inspect revisions for first role
    const inspectButtons = screen.getAllByRole('button', { name: /inspect revisions/i });
    fireEvent.click(inspectButtons[0]);

    expect(await screen.findByText(/immutable experience revision history/i)).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: 'Revision #2' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Revision #1' })).toBeInTheDocument();
    expect(screen.getByText('Junior Software Engineer')).toBeInTheDocument();
  });

  it('creates an Experience draft cleanly, enforces repeatable inputs & concurrency, and prevents double submit', async () => {
    const saveDeferred = createDeferred<MockRpcResult>();
    const rpcCalls: Array<{ fnName: string; args: Record<string, unknown> }> = [];
    const setup = makeExperienceHarnessOptions({
      onRpc: (fnName, args) => {
        rpcCalls.push({ fnName, args });
        return saveDeferred.promise;
      },
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    render(
      <MemoryRouter initialEntries={['/experience/new']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /create experience draft/i }),
    ).toBeInTheDocument();

    // Empty submit triggers canonical schema errors before calling RPC
    fireEvent.click(await screen.findByRole('button', { name: /save draft revision/i }));
    expect(
      await screen.findByText(/fix the following schema validation issues before saving/i),
    ).toBeInTheDocument();
    expect(rpcCalls).toHaveLength(0);

    fireEvent.change(screen.getByLabelText(/role title/i), {
      target: { value: 'Backend Engineer' },
    });
    fireEvent.change(screen.getByLabelText(/company \/ organization/i), {
      target: { value: 'Delta Infra' },
    });
    fireEvent.change(screen.getByLabelText(/location/i), {
      target: { value: 'Bengaluru, India' },
    });
    fireEvent.change(screen.getByLabelText(/display period label/i), {
      target: { value: 'January 2026 – Present' },
    });
    fireEvent.change(screen.getByLabelText(/role summary/i), {
      target: { value: 'Building deterministic publishing services.' },
    });
    fireEvent.change(screen.getByLabelText(/^highlight 1$/i), {
      target: { value: 'Implemented SHA-256 snapshot pipeline.' },
    });
    fireEvent.change(screen.getByLabelText(/^stack item 1$/i), {
      target: { value: 'TypeScript' },
    });
    fireEvent.click(screen.getByLabelText(/current role/i));

    const saveBtn = screen.getByRole('button', { name: /save draft revision/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(rpcCalls).toHaveLength(1);
    });
    expect(rpcCalls[0].fnName).toBe('save_content_draft_checked');
    expect(rpcCalls[0].args.p_content_type).toBe('experience');
    expect(rpcCalls[0].args.p_draft_slug).toBeNull();
    expect(rpcCalls[0].args.p_expected_draft_revision_id).toBeNull();

    saveDeferred.resolve({
      data: [
        {
          content_item_id: EXP_1_ID,
          revision_id: 'rev-new-1',
          revision_number: 1,
          content_type: 'experience',
          draft_slug: null,
          draft_sort_order: 0,
          draft_is_enabled: true,
          updated_at: '2026-12-10T10:00:00Z',
        },
      ],
      error: null,
    });

    expect(
      await screen.findByText(/saved immutable draft revision #1/i),
    ).toBeInTheDocument();
  });

  it('renders private Experience draft preview with shared UI and supports M7.5 publishing controls in editor', async () => {
    const setup = makeExperienceHarnessOptions({
      onFunctionInvoke: async (_fn, req) => {
        const body = req?.body as { action: string; contentItemId?: string };
        if (body.action === 'publish') {
          setup.setPublishedRev(REV_2_ID);
        }
        return { data: makePublishResult({ action: body.action as 'publish' }), error: null };
      },
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    const previewRender = render(
      <MemoryRouter initialEntries={[`/experience/${EXP_1_ID}/preview`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    expect(
      await previewRender.findByRole('heading', { level: 3, name: 'Software Engineer' }),
    ).toBeInTheDocument();
    expect(
      previewRender.getByText(/unpublished draft preview \(private owner view only\)/i),
    ).toBeInTheDocument();
    expect(previewRender.getByRole('link', { name: /return to editor/i })).toHaveAttribute(
      'href',
      `/experience/${EXP_1_ID}/edit`,
    );

    fireEvent.click(previewRender.getByRole('button', { name: /compact layout/i }));
    expect(previewRender.getByText('Owned multi-tenant ERP architecture and RBAC pipelines.')).toBeInTheDocument();
    previewRender.unmount();

    render(
      <MemoryRouter initialEntries={[`/experience/${EXP_1_ID}/edit`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /publish draft revision r2/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm publish/i }));

    await waitFor(() => {
      expect(harness.spies.functionsInvoke).toHaveBeenCalledWith('publish-portfolio', {
        body: {
          action: 'publish',
          contentItemId: EXP_1_ID,
          expectedRevisionId: REV_2_ID,
        },
      });
    });

    expect(
      await screen.findByText(/publishing pipeline completed cleanly \(generation 5\)/i),
    ).toBeInTheDocument();
  });
});
