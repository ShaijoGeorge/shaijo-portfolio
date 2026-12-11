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

const SKILL_1_ID = '11111111-1111-4111-a111-111111110101';
const SKILL_2_ID = '11111111-1111-4111-a111-111111110102';
const SKILL_3_ID = '11111111-1111-4111-a111-111111110103';

const SK_1_REV_1 = '22222222-2222-4222-a222-222222220101';
const SK_2_REV_1 = '22222222-2222-4222-a222-222222220102';
const SK_3_REV_1 = '22222222-2222-4222-a222-222222220103';

const CAT_1_ID = '11111111-1111-4111-a111-111111110201';
const CAT_2_ID = '11111111-1111-4111-a111-111111110202';
const CAT_1_REV_1 = '22222222-2222-4222-a222-222222220201';
const CAT_1_REV_2 = '22222222-2222-4222-a222-222222220202';
const CAT_2_REV_1 = '22222222-2222-4222-a222-222222220203';

function makePublishResult(
  overrides: Partial<PublishWorkflowResultPayload> = {},
): PublishWorkflowResultPayload {
  return {
    overallStatus: 'complete',
    action: 'publish',
    contentItemId: CAT_1_ID,
    generation: 8,
    stages: {
      auth: { ok: true, detail: 'Owner verified.' },
      database: { ok: true, status: 'committed', detail: 'Published.' },
      lock: { ok: true, status: 'acquired_and_released', generation: 8, detail: 'Lock released.' },
      snapshotBuild: {
        ok: true,
        status: 'built',
        byteSize: 4096,
        sha256: 'a'.repeat(64),
        projectCount: 6,
        detail: 'Built.',
      },
      immutableUpload: {
        ok: true,
        status: 'uploaded',
        path: 'snapshots/v1/portfolio.json',
        sha256: 'a'.repeat(64),
        cacheControl: 'public, max-age=31536000, immutable',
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
    message: 'Publishing pipeline completed cleanly (generation 8).',
    issues: [],
    ...overrides,
  };
}

function makeSkillsHarnessOptions(options?: {
  onRpc?: (fnName: string, args: Record<string, unknown>) => Promise<MockRpcResult> | MockRpcResult;
  onFunctionInvoke?: (
    fnName: string,
    invokeOptions?: { body?: unknown },
  ) => Promise<MockFunctionInvokeResult> | MockFunctionInvokeResult;
  publishedCatRevId?: string | null;
}) {
  let currentCatPublishedRevId =
    options?.publishedCatRevId !== undefined ? options.publishedCatRevId : CAT_1_REV_1;

  const contentItems = [
    {
      id: SKILL_1_ID,
      content_type: 'skill',
      draft_slug: null,
      published_slug: null,
      draft_revision_id: SK_1_REV_1,
      published_revision_id: SK_1_REV_1,
      draft_sort_order: 0,
      published_sort_order: 0,
      draft_is_enabled: true,
      published_is_enabled: true,
      archived_at: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
      published_at: '2026-12-01T01:00:00Z',
    },
    {
      id: SKILL_2_ID,
      content_type: 'skill',
      draft_slug: null,
      published_slug: null,
      draft_revision_id: SK_2_REV_1,
      published_revision_id: SK_2_REV_1,
      draft_sort_order: 1,
      published_sort_order: 1,
      draft_is_enabled: true,
      published_is_enabled: true,
      archived_at: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-02T00:00:00Z',
      published_at: '2026-12-02T01:00:00Z',
    },
    {
      id: SKILL_3_ID,
      content_type: 'skill',
      draft_slug: null,
      published_slug: null,
      draft_revision_id: SK_3_REV_1,
      published_revision_id: null,
      draft_sort_order: 2,
      published_sort_order: 2,
      draft_is_enabled: true,
      published_is_enabled: false,
      archived_at: null,
      created_at: '2026-12-03T00:00:00Z',
      updated_at: '2026-12-03T00:00:00Z',
      published_at: null,
    },
    {
      id: CAT_1_ID,
      content_type: 'skill_category',
      draft_slug: null,
      published_slug: null,
      draft_revision_id: CAT_1_REV_2,
      published_revision_id: currentCatPublishedRevId,
      draft_sort_order: 0,
      published_sort_order: 0,
      draft_is_enabled: true,
      published_is_enabled: true,
      archived_at: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-06T00:00:00Z',
      published_at: currentCatPublishedRevId ? '2026-12-01T02:00:00Z' : null,
    },
    {
      id: CAT_2_ID,
      content_type: 'skill_category',
      draft_slug: null,
      published_slug: null,
      draft_revision_id: CAT_2_REV_1,
      published_revision_id: null,
      draft_sort_order: 1,
      published_sort_order: 1,
      draft_is_enabled: true,
      published_is_enabled: false,
      archived_at: null,
      created_at: '2026-12-04T00:00:00Z',
      updated_at: '2026-12-04T00:00:00Z',
      published_at: null,
    },
  ];

  const revisions = [
    {
      id: SK_1_REV_1,
      content_item_id: SKILL_1_ID,
      revision_number: 1,
      schema_version: 1,
      payload: { name: 'PHP 8.4', proficiencyLabel: 'Primary' },
      created_at: '2026-12-01T00:00:00Z',
      created_by: OWNER_ID,
    },
    {
      id: SK_2_REV_1,
      content_item_id: SKILL_2_ID,
      revision_number: 1,
      schema_version: 1,
      payload: { name: 'PostgreSQL' },
      created_at: '2026-12-02T00:00:00Z',
      created_by: OWNER_ID,
    },
    {
      id: SK_3_REV_1,
      content_item_id: SKILL_3_ID,
      revision_number: 1,
      schema_version: 1,
      payload: { name: 'Rust', proficiencyLabel: 'Systems' },
      created_at: '2026-12-03T00:00:00Z',
      created_by: OWNER_ID,
    },
    {
      id: CAT_1_REV_2,
      content_item_id: CAT_1_ID,
      revision_number: 2,
      schema_version: 1,
      payload: {
        name: 'Backend Architecture',
        description: 'Multi-tenant APIs and database pipelines.',
      },
      created_at: '2026-12-06T00:00:00Z',
      created_by: OWNER_ID,
    },
    {
      id: CAT_1_REV_1,
      content_item_id: CAT_1_ID,
      revision_number: 1,
      schema_version: 1,
      payload: {
        name: 'Backend & Languages',
        description: 'Original published description.',
      },
      created_at: '2026-12-01T00:00:00Z',
      created_by: OWNER_ID,
    },
    {
      id: CAT_2_REV_1,
      content_item_id: CAT_2_ID,
      revision_number: 1,
      schema_version: 1,
      payload: {
        name: 'Systems & Runtime',
        description: 'Empty draft category fixture.',
      },
      created_at: '2026-12-04T00:00:00Z',
      created_by: OWNER_ID,
    },
  ];

  // Historical vs draft per-revision links (proving r1 has only PHP 8.4, while draft r2 reordered PostgreSQL + PHP 8.4 + Rust)
  const revisionSkillLinks = [
    { category_revision_id: CAT_1_REV_1, skill_item_id: SKILL_1_ID, sort_order: 0 },
    { category_revision_id: CAT_1_REV_2, skill_item_id: SKILL_2_ID, sort_order: 0 },
    { category_revision_id: CAT_1_REV_2, skill_item_id: SKILL_1_ID, sort_order: 1 },
    { category_revision_id: CAT_1_REV_2, skill_item_id: SKILL_3_ID, sort_order: 2 },
  ];

  // Published item-level memberships reflect r1 only until r2 is published
  const publishedMemberships = [
    { skill_item_id: SKILL_1_ID, category_item_id: CAT_1_ID, sort_order: 0 },
  ];

  return {
    setPublishedCatRevId: (next: string | null) => {
      currentCatPublishedRevId = next;
    },
    harnessOptions: {
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: (req: {
        table: string;
        filters?: Array<{ op: 'eq' | 'in'; column: string; value: string | readonly string[] }>;
      }) => {
        if (req.table === 'portfolio_publish_state') {
          return {
            data: [
              {
                snapshot_generation: 7,
                active_snapshot_path: 'snapshots/v1/portfolio.json',
                active_snapshot_sha256: 'a'.repeat(64),
                active_snapshot_byte_size: 4096,
                active_snapshot_project_count: 6,
                active_manifest_updated_at: '2026-12-10T00:00:00Z',
                last_deploy_status: 'disabled',
                last_deploy_requested_at: null,
                last_deploy_error: null,
                updated_at: '2026-12-10T00:00:00Z',
              },
            ],
            error: null,
          };
        }

        if (req.table === 'content_items') {
          const itemsWithDynamicPub = contentItems.map((ci) =>
            ci.id === CAT_1_ID
              ? { ...ci, published_revision_id: currentCatPublishedRevId }
              : ci,
          );
          const typeFilter = req.filters?.find(
            (f) => f.op === 'eq' && f.column === 'content_type',
          );
          const idFilter = req.filters?.find((f) => f.op === 'eq' && f.column === 'id');
          let data = itemsWithDynamicPub;
          if (typeFilter) {
            data = data.filter((i) => i.content_type === typeFilter.value);
          }
          if (idFilter) {
            data = data.filter((i) => i.id === idFilter.value);
          }
          return { data, error: null, count: data.length };
        }

        if (req.table === 'content_revisions') {
          const itemFilter = req.filters?.find(
            (f) => f.op === 'eq' && f.column === 'content_item_id',
          );
          const inFilter = req.filters?.find((f) => f.op === 'in' && f.column === 'id');
          let data = revisions;
          if (itemFilter) {
            data = data.filter((r) => r.content_item_id === itemFilter.value);
          }
          if (inFilter && Array.isArray(inFilter.value)) {
            data = data.filter((r) => inFilter.value.includes(r.id));
          }
          return { data, error: null, count: data.length };
        }

        if (req.table === 'skill_category_memberships') {
          return { data: publishedMemberships, error: null, count: publishedMemberships.length };
        }

        if (req.table === 'skill_category_revision_skills') {
          const inFilter = req.filters?.find(
            (f) => f.op === 'in' && f.column === 'category_revision_id',
          );
          let data = revisionSkillLinks;
          if (inFilter && Array.isArray(inFilter.value)) {
            data = data.filter((l) => inFilter.value.includes(l.category_revision_id));
          }
          return { data, error: null, count: data.length };
        }

        return { data: [], error: null };
      },
      onRpc: options?.onRpc,
      onFunctionInvoke: options?.onFunctionInvoke,
    },
  };
}

describe('Skills & Skill Categories CMS module (M8.2)', () => {
  it('blocks unauthenticated callers and non-owners from all Skills routes', async () => {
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
      <MemoryRouter initialEntries={['/skills']}>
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
      <MemoryRouter initialEntries={[`/skills/categories/${CAT_1_ID}/preview`]}>
        <App clientOverride={anonHarness.client} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: /sign in to portfolio studio/i }),
    ).toBeInTheDocument();
    expect(queriedTables).toHaveLength(0);
  });

  it('lists Categories & Skills, isolates historical revision memberships per revision, and provides archive controls for owner', async () => {
    const setup = makeSkillsHarnessOptions();
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    render(
      <MemoryRouter initialEntries={['/skills']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Backend Architecture' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Systems & Runtime' }),
    ).toBeInTheDocument();

    // Archive controls should be present for the authenticated owner.
    const archiveButtons = screen.getAllByRole('button', { name: /archive/i });
    expect(archiveButtons.length).toBeGreaterThan(0);

    // Inspect Category Revision History and switch between r2 (draft) and r1 (published)
    const inspectBtns = screen.getAllByRole('button', { name: /inspect revisions/i });
    fireEvent.click(inspectBtns[0]);

    expect(
      await screen.findByText(/immutable skill category revision history/i),
    ).toBeInTheDocument();
    expect(await screen.findByText(/revision membership snapshot \(3 ordered skills\)/i)).toBeInTheDocument();

    // Selecting historical published Revision #1 must show ONLY Revision #1's single member (PHP 8.4)
    const rev1Btn = await screen.findByRole('button', { name: /revision #1/i });
    fireEvent.click(rev1Btn);
    expect(
      await screen.findByText(/revision membership snapshot \(1 ordered skill\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/1\. PHP 8\.4/i)).toBeInTheDocument();
    expect(screen.queryByText(/2\. PostgreSQL/i)).not.toBeInTheDocument();

    // Switch to Individual Skills tab and filter by Category
    fireEvent.click(screen.getByRole('tab', { name: /individual skills/i }));
    expect(await screen.findByRole('heading', { level: 2, name: 'PHP 8.4' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'PostgreSQL' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/category filter/i), {
      target: { value: CAT_1_ID },
    });
    expect(screen.getByRole('heading', { level: 2, name: 'Rust' })).toBeInTheDocument();
  });

  it('creates an individual Skill cleanly, validates schema, prevents double submit, and saves Category memberships atomically via save_skill_category_draft_checked', async () => {
    const rpcDeferred = createDeferred<MockRpcResult>();
    const rpcCalls: Array<{ fnName: string; args: Record<string, unknown> }> = [];
    const setup = makeSkillsHarnessOptions({
      onRpc: (fnName, args) => {
        rpcCalls.push({ fnName, args });
        return rpcDeferred.promise;
      },
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    const skillRender = render(
      <MemoryRouter initialEntries={['/skills/new']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    const saveSkillBtn = await skillRender.findByRole('button', {
      name: /save skill draft revision/i,
    });
    fireEvent.click(saveSkillBtn);
    expect(
      await skillRender.findByText(/fix the following schema validation issues before saving/i),
    ).toBeInTheDocument();
    expect(rpcCalls).toHaveLength(0);

    fireEvent.change(skillRender.getByLabelText(/skill name/i), {
      target: { value: 'Docker' },
    });
    fireEvent.change(skillRender.getByLabelText(/proficiency label/i), {
      target: { value: 'Containers' },
    });
    fireEvent.click(saveSkillBtn);
    fireEvent.click(saveSkillBtn);

    await waitFor(() => {
      expect(rpcCalls).toHaveLength(1);
    });
    expect(rpcCalls[0].fnName).toBe('save_content_draft_checked');
    expect(rpcCalls[0].args.p_content_type).toBe('skill');
    expect(rpcCalls[0].args.p_draft_slug).toBeNull();
    expect(rpcCalls[0].args.p_payload).toEqual({
      name: 'Docker',
      proficiencyLabel: 'Containers',
    });

    rpcDeferred.resolve({
      data: [
        {
          content_item_id: 'new-sk-id',
          revision_id: 'new-sk-rev-1',
          revision_number: 1,
          content_type: 'skill',
          draft_slug: null,
          draft_sort_order: 0,
          draft_is_enabled: true,
          updated_at: '2026-12-10T10:00:00Z',
        },
      ],
      error: null,
    });

    expect(await skillRender.findByText(/saved immutable draft revision #1/i)).toBeInTheDocument();
    skillRender.unmount();

    // Now test Skill Category editor: search, add, reorder, duplicate exclusion, and save_skill_category_draft_checked
    const catRpcCalls: Array<{ fnName: string; args: Record<string, unknown> }> = [];
    const catHarness = createMockSupabaseHarness(
      makeSkillsHarnessOptions({
        onRpc: (fnName, args) => {
          catRpcCalls.push({ fnName, args });
          return {
            data: [
              {
                content_item_id: CAT_2_ID,
                revision_id: 'rev-cat2-2',
                revision_number: 2,
                content_type: 'skill_category',
                draft_slug: null,
                draft_sort_order: 1,
                draft_is_enabled: true,
                updated_at: '2026-12-10T12:00:00Z',
              },
            ],
            error: null,
          };
        },
      }).harnessOptions,
    );

    render(
      <MemoryRouter initialEntries={[`/skills/categories/${CAT_2_ID}/edit`]}>
        <App clientOverride={catHarness.client} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/empty category draft \(0 skills assigned\)/i),
    ).toBeInTheDocument();

    // Add PHP 8.4 (already in CAT_1, verifying multi-category assignment is allowed!) and PostgreSQL
    fireEvent.click(screen.getByRole('button', { name: /add php 8\.4 to category/i }));
    // Duplicate prevention: Add PHP 8.4 is removed from pool once assigned
    expect(
      screen.queryByRole('button', { name: /add php 8\.4 to category/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /add postgresql to category/i }));
    // Reorder PostgreSQL up ahead of PHP 8.4
    fireEvent.click(screen.getByRole('button', { name: /move postgresql up/i }));

    fireEvent.click(screen.getByRole('button', { name: /save category draft revision/i }));

    await waitFor(() => {
      expect(catRpcCalls).toHaveLength(1);
    });
    expect(catRpcCalls[0].fnName).toBe('save_skill_category_draft_checked');
    expect(catRpcCalls[0].args.p_content_item_id).toBe(CAT_2_ID);
    expect(catRpcCalls[0].args.p_expected_draft_revision_id).toBe(CAT_2_REV_1);
    expect(catRpcCalls[0].args.p_skill_item_ids).toEqual([SKILL_2_ID, SKILL_1_ID]);

    expect(
      await screen.findByText(/saved immutable draft revision #2 with 2 ordered skill link/i),
    ).toBeInTheDocument();
  });

  it('renders private Skill Category draft preview via shared SkillsSection and supports M7.5 publishing', async () => {
    const setup = makeSkillsHarnessOptions({
      onFunctionInvoke: async (_fn, req) => {
        const body = req?.body as { action: string };
        if (body.action === 'publish') {
          setup.setPublishedCatRevId(CAT_1_REV_2);
        }
        return { data: makePublishResult({ action: body.action as 'publish' }), error: null };
      },
    });
    const harness = createMockSupabaseHarness(setup.harnessOptions);

    const previewRender = render(
      <MemoryRouter initialEntries={[`/skills/categories/${CAT_1_ID}/preview`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    expect(
      await previewRender.findByRole('heading', { level: 3, name: 'Backend Architecture' }),
    ).toBeInTheDocument();
    expect(
      previewRender.getByText(/unpublished draft preview \(private owner view only\)/i),
    ).toBeInTheDocument();
    // Flags unpublished member skill Rust
    expect(
      previewRender.getByText(/member skill "rust" is unpublished or hidden/i),
    ).toBeInTheDocument();
    expect(previewRender.getByText('PostgreSQL')).toBeInTheDocument();
    expect(previewRender.getByRole('link', { name: /return to editor/i })).toHaveAttribute(
      'href',
      `/skills/categories/${CAT_1_ID}/edit`,
    );

    fireEvent.click(previewRender.getByRole('button', { name: /compact layout/i }));
    expect(
      previewRender.getByText('Multi-tenant APIs and database pipelines.'),
    ).toBeInTheDocument();
    previewRender.unmount();

    render(
      <MemoryRouter initialEntries={[`/skills/categories/${CAT_1_ID}/edit`]}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /publish draft revision r2/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm publish/i }));

    await waitFor(() => {
      expect(harness.spies.functionsInvoke).toHaveBeenCalledWith('publish-portfolio', {
        body: {
          action: 'publish',
          contentItemId: CAT_1_ID,
          expectedRevisionId: CAT_1_REV_2,
        },
      });
    });

    expect(
      await screen.findByText(/publishing pipeline completed cleanly \(generation 8\)/i),
    ).toBeInTheDocument();
  });
});
