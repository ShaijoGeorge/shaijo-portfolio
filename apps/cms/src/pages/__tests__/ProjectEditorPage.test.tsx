// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import {
  createDeferred,
  createMockSupabaseHarness,
  makeSession,
  type MockRpcResult,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

function makeEditorHarnessOptions(options?: {
  onRpc?: (fnName: string, args: Record<string, unknown>) => Promise<MockRpcResult> | MockRpcResult;
  publishedRevisionId?: string | null;
  draftPayloadOverride?: Record<string, unknown>;
}) {
  const pubRevId = options?.publishedRevisionId !== undefined ? options.publishedRevisionId : 'rev-pub-1';
  const basePayload = options?.draftPayloadOverride ?? {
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
    initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
    onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    onTableQuery: (req: {
      table: string;
      filters?: Array<{ op: string; column: string; value: unknown }>;
    }) => {
      if (req.table === 'content_items') {
        const isSkill = req.filters?.some(
          (f) => f.op === 'eq' && f.column === 'content_type' && f.value === 'skill',
        );
        if (isSkill) {
          return {
            data: [
              {
                id: 'skill-pg',
                content_type: 'skill',
                draft_slug: null,
                published_slug: null,
                draft_revision_id: 'rev-skill-pg',
                published_revision_id: 'rev-skill-pg',
                draft_sort_order: 0,
                published_sort_order: 0,
                draft_is_enabled: true,
                published_is_enabled: true,
                archived_at: null,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-01T00:00:00Z',
                published_at: '2026-12-01T00:00:00Z',
              },
            ],
            error: null,
            count: 1,
          };
        }
        return {
          data: [
            {
              id: 'proj-1',
              content_type: 'project',
              draft_slug: 'simplifythem',
              published_slug: pubRevId ? 'simplifythem' : null,
              draft_revision_id: 'rev-draft-2',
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
          ],
          error: null,
          count: 1,
        };
      }
      if (req.table === 'content_revisions') {
        return {
          data: [
            {
              id: 'rev-draft-2',
              content_item_id: 'proj-1',
              revision_number: 2,
              schema_version: 1,
              payload: basePayload,
              created_at: '2026-12-05T00:00:00Z',
              created_by: OWNER_ID,
            },
            ...(pubRevId
              ? [
                  {
                    id: pubRevId,
                    content_item_id: 'proj-1',
                    revision_number: 1,
                    schema_version: 1,
                    payload: { ...basePayload, title: 'SimplifyThem Live v1' },
                    created_at: '2026-12-01T12:00:00Z',
                    created_by: OWNER_ID,
                  },
                ]
              : []),
            { id: 'rev-skill-pg', payload: { name: 'PostgreSQL' } },
          ],
          error: null,
        };
      }
      if (req.table === 'media_assets') {
        return {
          data: [
            {
              id: 'media-pub-1',
              status: 'public',
              original_filename: 'simplifythem-cover.webp',
              mime_type: 'image/webp',
              byte_size: 128000,
              width: 1600,
              height: 900,
              staging_object_path: 'seed/staging/cover.webp',
              public_object_path: 'seed/public/cover.webp',
              default_alt_text: 'Cover',
              caption: null,
              created_at: '2026-12-01T00:00:00Z',
            },
            {
              id: 'media-arch-1',
              status: 'archived',
              original_filename: 'old-archived.webp',
              mime_type: 'image/webp',
              byte_size: 10000,
              width: 800,
              height: 600,
              staging_object_path: 'seed/staging/old.webp',
              public_object_path: null,
              default_alt_text: 'Archived',
              caption: null,
              created_at: '2026-12-01T00:00:00Z',
            },
          ],
          error: null,
          count: 2,
        };
      }
      return { data: [], error: null };
    },
    onRpc: options?.onRpc,
  };
}

describe('ProjectEditorPage (M7.4)', () => {
  it('blocks unauthenticated callers and non-owners from accessing /projects/new and /projects/:id/edit', async () => {
    const queriedTables: string[] = [];
    const anonHarness = createMockSupabaseHarness({
      initialSession: null,
      onTableQuery: (req) => {
        queriedTables.push(req.table);
        return { data: [], error: null };
      },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/projects/new']}>
        <App clientOverride={anonHarness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /sign in to portfolio studio/i }),
      ).toBeInTheDocument();
    });
    expect(queriedTables).toHaveLength(0);
    unmount();

    const nonOwnerHarness = createMockSupabaseHarness({
      initialSession: makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [], error: null }),
      onTableQuery: (req) => {
        queriedTables.push(req.table);
        return { data: [], error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/projects/proj-1/edit']}>
        <App clientOverride={nonOwnerHarness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms access restricted/i }),
      ).toBeInTheDocument();
    });
    expect(queriedTables).toHaveLength(0);
  });

  it('creates a new project draft, prevents duplicate double submissions, and persists selected relationships', async () => {
    const saveDeferred = createDeferred<MockRpcResult>();
    const rpcCalls: Array<{ fnName: string; args: Record<string, unknown> }> = [];

    const harness = createMockSupabaseHarness(
      makeEditorHarnessOptions({
        onRpc: (fnName, args) => {
          rpcCalls.push({ fnName, args });
          return saveDeferred.promise;
        },
      }),
    );

    render(
      <MemoryRouter initialEntries={['/projects/new']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /identity & draft pointer metadata/i }),
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/^title \*$/i), {
      target: { value: 'New Architecture Project' },
    });
    fireEvent.change(screen.getByLabelText(/draft slug \*/i), {
      target: { value: 'new-architecture-project' },
    });
    fireEvent.change(screen.getByLabelText(/^subtitle \*$/i), {
      target: { value: 'Clean modular backend' },
    });
    fireEvent.change(screen.getByLabelText(/executive summary \*/i), {
      target: { value: 'Built for deterministic publishing.' },
    });
    fireEvent.change(screen.getByLabelText(/architecture highlight 1/i), {
      target: { value: 'Immutable revision log' },
    });
    fireEvent.change(screen.getByLabelText(/stack label 1/i), {
      target: { value: 'TypeScript' },
    });
    fireEvent.change(screen.getByLabelText(/engineering problem \*/i), {
      target: { value: 'Draft changes needed isolation.' },
    });
    fireEvent.change(screen.getByLabelText(/system architecture & solution \*/i), {
      target: { value: 'Separated pointers with checked RPC.' },
    });
    fireEvent.change(screen.getByLabelText(/mechanism 1 label/i), {
      target: { value: 'Pointer split' },
    });
    fireEvent.change(screen.getByLabelText(/mechanism 1 detail/i), {
      target: { value: 'Draft saves never touch published revision.' },
    });

    // Link normalized PostgreSQL skill and verify archived media stays excluded from picker
    fireEvent.click(screen.getByRole('checkbox', { name: /postgresql/i }));
    const mediaSelect = screen.getByLabelText(/eligible media asset/i) as HTMLSelectElement;
    expect([...mediaSelect.options].some((o) => o.textContent?.includes('old-archived'))).toBe(
      false,
    );
    fireEvent.click(screen.getByRole('button', { name: /link asset/i }));

    // Double submit attempts while saving must only fire ONE RPC call
    const saveBtn = screen.getByRole('button', { name: /save draft revision/i });
    fireEvent.submit(saveBtn.closest('form')!);
    fireEvent.submit(saveBtn.closest('form')!);
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].args.p_content_item_id).toBeNull();
    expect(rpcCalls[0].args.p_expected_draft_revision_id).toBeNull();
    expect(rpcCalls[0].args.p_skill_item_ids).toEqual(['skill-pg']);
    expect(rpcCalls[0].args.p_media_links).toEqual([
      {
        media_asset_id: 'media-pub-1',
        usage_role: 'project_cover',
        sort_order: 0,
        alt_text_override: null,
      },
    ]);

    saveDeferred.resolve({
      data: [
        {
          content_item_id: 'proj-1',
          revision_id: 'rev-new-1',
          revision_number: 1,
          content_type: 'project',
          draft_slug: 'new-architecture-project',
          draft_sort_order: 0,
          draft_is_enabled: true,
          updated_at: '2026-12-10T00:00:00Z',
        },
      ],
      error: null,
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /edit project draft/i })).toBeInTheDocument();
    });
  });

  it('validates invalid fields client-side and handles stale draft conflicts (40001) without overwriting', async () => {
    const rpcCalls: Array<Record<string, unknown>> = [];

    const harness = createMockSupabaseHarness(
      makeEditorHarnessOptions({
        onRpc: (_fnName, args) => {
          rpcCalls.push(args);
          return {
            data: null,
            error: { code: '40001', message: 'Stale draft conflict' },
          };
        },
      }),
    );

    render(
      <MemoryRouter initialEntries={['/projects/proj-1/edit']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('SimplifyThem ERP')).toBeInTheDocument();
    });

    // Clear title & set invalid slug -> blocked before RPC
    fireEvent.change(screen.getByLabelText(/draft slug \*/i), {
      target: { value: 'BAD SLUG' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save draft revision/i }));
    expect(screen.getByText(/fix the following schema validation issues/i)).toBeInTheDocument();
    expect(rpcCalls).toHaveLength(0);

    // Fix slug, trigger stale conflict from DB
    fireEvent.change(screen.getByLabelText(/draft slug \*/i), {
      target: { value: 'simplifythem' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save draft revision/i }));

    await waitFor(() => {
      expect(screen.getByText(/stale draft revision conflict/i)).toBeInTheDocument();
    });
    expect(rpcCalls[0].p_expected_draft_revision_id).toBe('rev-draft-2');
    expect(screen.getByRole('button', { name: /reload latest draft/i })).toBeInTheDocument();
  });
});
