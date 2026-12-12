// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import type { PublishWorkflowResultPayload } from '../../lib/publishQueries';
import {
  createMockSupabaseHarness,
  makeSession,
  type MockFunctionInvokeResult,
  type MockRpcResult,
  type MockTableQueryRequest,
  type MockTableQueryResult,
} from '../../test/mockSupabaseClient';

// ─── Constants ───────────────────────────────────────────────────────────────

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const ITEM_ID = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaa001';
const DRAFT_REV_ID = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbb0001';
const PUB_REV_ID = 'cccccccc-cccc-4ccc-cccc-cccccccc0001';

// ─── Fixtures ────────────────────────────────────────────────────────────────

function makeValidPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sections: [
      { key: 'hero', enabled: true, order: 0, layoutVariant: 'split' },
      { key: 'projects', enabled: true, order: 1, layoutVariant: 'featured-plates-and-ledger' },
      { key: 'experience', enabled: true, order: 2, layoutVariant: 'timeline' },
      { key: 'about', enabled: true, order: 3, layoutVariant: 'editorial' },
      { key: 'skills', enabled: true, order: 4, layoutVariant: 'three-column' },
      { key: 'education', enabled: true, order: 5, layoutVariant: 'split-card' },
      { key: 'certifications', enabled: true, order: 6, layoutVariant: 'two-column' },
      { key: 'writing', enabled: false, order: 7, layoutVariant: 'expandable-list' },
      { key: 'contact', enabled: true, order: 8, layoutVariant: 'direct-links' },
    ],
    theme: {
      preset: 'daylight-dossier',
      typography: 'dossier-sans',
      tokens: {
        accent: '#1a4bff',
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        textInverse: '#f4f6f9',
      },
    },
    projectPresentation: {
      cardVariant: 'alternating-plate',
      caseStudyVariant: 'full-page',
    },
    ...overrides,
  };
}

function makePublishState() {
  return {
    id: 1,
    snapshot_generation: 3,
    publish_lock_token: null,
    publish_lock_expires_at: null,
    active_snapshot_path: `snapshots/v1/portfolio-${'a'.repeat(64)}.json`,
    active_snapshot_sha256: 'a'.repeat(64),
    active_snapshot_byte_size: 20000,
    active_snapshot_project_count: 6,
    active_manifest_updated_at: '2026-12-10T10:00:00Z',
    last_deploy_status: 'disabled',
    last_deploy_requested_at: null,
    last_deploy_error: null,
    updated_at: '2026-12-10T10:00:00Z',
  };
}

function makeWorkflowResult(
  overrides: Partial<PublishWorkflowResultPayload> = {},
): PublishWorkflowResultPayload {
  return {
    overallStatus: 'complete',
    action: 'publish',
    contentItemId: ITEM_ID,
    generation: 4,
    stages: {
      auth: { ok: true, detail: 'Owner verified.' },
      database: { ok: true, status: 'committed', detail: 'Committed.' },
      lock: { ok: true, status: 'acquired_and_released', generation: 4, detail: 'Released.' },
      snapshotBuild: {
        ok: true,
        status: 'built',
        byteSize: 20480,
        sha256: 'b'.repeat(64),
        projectCount: 6,
        detail: 'Built.',
      },
      immutableUpload: {
        ok: true,
        status: 'uploaded',
        path: `snapshots/v1/portfolio-${'b'.repeat(64)}.json`,
        sha256: 'b'.repeat(64),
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
    message: 'Publishing pipeline completed cleanly (generation 4).',
    issues: [],
    ...overrides,
  };
}

// ─── Harness factory ─────────────────────────────────────────────────────────

function makeHarness(options?: {
  hasItem?: boolean;
  publishedRevisionId?: string | null;
  draftPayload?: Record<string, unknown>;
  onRpc?: (fn: string, args: Record<string, unknown>) => Promise<MockRpcResult> | MockRpcResult;
  onFunctionInvoke?: (
    fn: string,
    opts?: { body?: unknown },
  ) => Promise<MockFunctionInvokeResult> | MockFunctionInvokeResult;
}) {
  const hasItem = options?.hasItem !== false;
  const pubRevId =
    options?.publishedRevisionId !== undefined ? options.publishedRevisionId : PUB_REV_ID;
  const draftPayload = options?.draftPayload ?? makeValidPayload();

  const tableQuery = (req: MockTableQueryRequest): MockTableQueryResult => {
    if (req.table === 'portfolio_publish_state') {
      return { data: [makePublishState()], error: null };
    }

    if (req.table === 'content_items') {
      if (!hasItem) return { data: [], error: null, count: 0 };
      const idFilter = req.filters?.find((f) => f.op === 'eq' && f.column === 'id');
      const item = {
        id: ITEM_ID,
        content_type: 'section_configuration',
        draft_slug: null,
        published_slug: null,
        draft_revision_id: DRAFT_REV_ID,
        published_revision_id: pubRevId,
        draft_sort_order: 0,
        published_sort_order: 0,
        draft_is_enabled: true,
        published_is_enabled: Boolean(pubRevId),
        archived_at: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-10T00:00:00Z',
        published_at: pubRevId ? '2026-12-05T00:00:00Z' : null,
      };
      if (idFilter) {
        return idFilter.value === ITEM_ID
          ? { data: [item], error: null, count: 1 }
          : { data: [], error: null, count: 0 };
      }
      return { data: [item], error: null, count: 1 };
    }

    if (req.table === 'content_revisions') {
      const revs = [
        {
          id: DRAFT_REV_ID,
          content_item_id: ITEM_ID,
          revision_number: 2,
          schema_version: 1,
          payload: draftPayload,
          created_at: '2026-12-10T00:00:00Z',
          created_by: OWNER_ID,
        },
        ...(pubRevId
          ? [
              {
                id: pubRevId,
                content_item_id: ITEM_ID,
                revision_number: 1,
                schema_version: 1,
                payload: makeValidPayload(),
                created_at: '2026-12-05T00:00:00Z',
                created_by: OWNER_ID,
              },
            ]
          : []),
      ];

      const inFilter = req.filters?.find((f) => f.op === 'in' && f.column === 'id');
      const eqFilter = req.filters?.find(
        (f) => f.op === 'eq' && f.column === 'content_item_id',
      );
      if (inFilter) {
        const ids = inFilter.value as string[];
        return { data: revs.filter((r) => ids.includes(r.id)), error: null };
      }
      if (eqFilter) {
        return {
          data: revs.filter((r) => r.content_item_id === eqFilter.value),
          error: null,
        };
      }
      return { data: revs, error: null };
    }

    return { data: [], error: null };
  };

  return createMockSupabaseHarness({
    initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
    onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    onTableQuery: tableQuery,
    onRpc: options?.onRpc,
    onFunctionInvoke: options?.onFunctionInvoke,
  });
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('AppearancePage (M9.4.2)', () => {
  it('loads and displays an existing appearance configuration', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    // Wait for the full load: the section list only renders when loadingState === 'ready'
    await waitFor(() => {
      expect(screen.getByRole('list', { name: /portfolio sections/i })).toBeInTheDocument();
    });

    // All 9 section keys from DEFAULT_SECTION_CONFIGURATION are present
    expect(screen.getByLabelText(/enable hero/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/enable contact/i)).toBeInTheDocument();

    // Theme section heading
    expect(screen.getByRole('heading', { level: 2, name: /theme tokens/i })).toBeInTheDocument();

    // Project presentation heading
    expect(
      screen.getByRole('heading', { level: 2, name: /project presentation/i }),
    ).toBeInTheDocument();

    // Publish panel rendered
    expect(
      screen.getByRole('heading', { level: 2, name: /publish.*snapshot controls/i }),
    ).toBeInTheDocument();

    // Preview and history links present
    expect(screen.getByRole('link', { name: /preview draft/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /revision history/i })).toBeInTheDocument();
  });

  it('shows explicit initialization prompt when no configuration exists', async () => {
    const harness = makeHarness({ hasItem: false });

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /no appearance configuration found/i }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole('button', { name: /initialize default configuration/i }),
    ).toBeInTheDocument();

    // Does not auto-write — save_content_draft_checked should not have been called
    expect(harness.spies.rpc).not.toHaveBeenCalledWith(
      'save_content_draft_checked',
      expect.anything(),
    );
  });

  it('calls save_content_draft_checked on explicit initialization', async () => {
    let savedPayload: Record<string, unknown> | null = null;

    const harness = makeHarness({
      hasItem: false,
      onRpc: (fn, args) => {
        if (fn === 'save_content_draft_checked') {
          savedPayload = args as Record<string, unknown>;
          return { data: null, error: null };
        }
        return { data: null, error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /initialize default configuration/i }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /initialize default configuration/i }));

    await waitFor(() => {
      expect(harness.spies.rpc).toHaveBeenCalledWith(
        'save_content_draft_checked',
        expect.objectContaining({ p_content_type: 'section_configuration' }),
      );
    });

    expect(savedPayload).not.toBeNull();
  });

  it('enables and disables section toggles and marks editor dirty', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/enable writing/i)).toBeInTheDocument();
    });

    const writingCheckbox = screen.getByLabelText(/enable writing/i) as HTMLInputElement;
    // 'writing' starts disabled in the default config
    expect(writingCheckbox.checked).toBe(false);

    fireEvent.click(writingCheckbox);
    expect(writingCheckbox.checked).toBe(true);

    // Save button should now be enabled (dirty)
    const saveBtn = screen.getByRole('button', { name: /save draft/i });
    expect(saveBtn).not.toBeDisabled();
  });

  it('moves a section up and down with the reorder buttons', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/move hero up/i)).toBeInTheDocument();
    });

    // 'hero' is first — its Move Up button is disabled
    expect(screen.getByLabelText(/move hero up/i)).toBeDisabled();
    // 'hero' Move Down should be enabled
    expect(screen.getByLabelText(/move hero down/i)).not.toBeDisabled();

    fireEvent.click(screen.getByLabelText(/move hero down/i));

    // After moving down, hero's Move Up should be enabled
    expect(screen.getByLabelText(/move hero up/i)).not.toBeDisabled();
    // Save button dirty
    expect(screen.getByRole('button', { name: /save draft/i })).not.toBeDisabled();
  });

  it('renders a layout variant selector for each section with correct options', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/layout variant for hero/i)).toBeInTheDocument();
    });

    const heroSelect = screen.getByLabelText(/layout variant for hero/i) as HTMLSelectElement;
    const options = Array.from(heroSelect.options).map((o) => o.value);
    // SECTION_LAYOUT_VARIANTS.hero = ['split', 'centered']
    expect(options).toContain('split');
    expect(options).toContain('centered');
    expect(options).not.toContain('timeline'); // experience variant, not hero
  });

  it('shows the WCAG contrast report with pass/fail per pair', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/wcag aa contrast report/i)).toBeInTheDocument();
    });

    // Default tokens all pass 4.5:1 — should see ✓ checkmarks
    const passItems = screen.getAllByText(/✓/);
    expect(passItems.length).toBeGreaterThan(0);
  });

  it('blocks saving when a token hex value is invalid', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    // Wait for load to complete: save button is behind the {item && ...} gate
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save draft/i })).toBeInTheDocument();
    });

    // Enter an invalid hex
    const accentInput = screen.getByLabelText(/accent hex value/i);
    fireEvent.change(accentInput, { target: { value: 'not-a-color' } });

    const saveBtn = screen.getByRole('button', { name: /save draft/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert', { name: /validation errors/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('alert', { name: /validation errors/i }).textContent).toMatch(
      /accent.*6-digit hex/i,
    );

    // RPC must not have been called
    expect(harness.spies.rpc).not.toHaveBeenCalledWith(
      'save_content_draft_checked',
      expect.anything(),
    );
  });

  it('blocks saving when a token pair fails WCAG AA contrast', async () => {
    // Use white text on white background — 1:1 contrast, guaranteed fail
    const lowContrastPayload = makeValidPayload();
    (lowContrastPayload.theme as Record<string, unknown>).tokens = {
      accent: '#ffffff',
      accentHover: '#ffffff',
      paper: '#ffffff',
      stone: '#ffffff',
      surface: '#ffffff',
      prussian: '#0b1f4d',
      textPrimary: '#ffffff',
      textInverse: '#f4f6f9',
    };

    const harness = makeHarness({ draftPayload: lowContrastPayload });

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    // Wait for load: save button is behind {item && ...} gate
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save draft/i })).toBeInTheDocument();
    });

    // The editor shows ✗ contrast failures in the contrast report
    expect(screen.getAllByText(/✗/).length).toBeGreaterThan(0);

    // Make dirty and click save
    const writingCheckbox = screen.getByLabelText(/enable writing/i);
    fireEvent.click(writingCheckbox);
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert', { name: /validation errors/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('alert', { name: /validation errors/i }).textContent).toMatch(
      /contrast too low/i,
    );
  });

  it('saves a valid draft and reloads', async () => {
    let rpcCallCount = 0;

    const harness = makeHarness({
      onRpc: (fn, _args) => {
        if (fn === 'save_content_draft_checked') {
          rpcCallCount += 1;
          return {
            data: [
              {
                content_item_id: ITEM_ID,
                revision_id: 'dddddddd-dddd-4ddd-dddd-dddddddd0001',
                revision_number: 3,
                content_type: 'section_configuration',
                draft_slug: null,
                draft_sort_order: 0,
                draft_is_enabled: true,
                updated_at: new Date().toISOString(),
              },
            ],
            error: null,
          };
        }
        return { data: null, error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    // Wait for load: save button only renders when item is loaded
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save draft/i })).toBeInTheDocument();
    });

    // Make editor dirty
    fireEvent.click(screen.getByLabelText(/enable writing/i));

    const saveBtn = screen.getByRole('button', { name: /save draft/i });
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /draft saved as an immutable revision/i,
      );
    });

    expect(rpcCallCount).toBe(1);
  });

  it('shows stale conflict error when save RPC returns 40001', async () => {
    const harness = makeHarness({
      onRpc: (fn) => {
        if (fn === 'save_content_draft_checked') {
          return {
            data: null,
            error: { message: 'Stale draft conflict', code: '40001' },
          };
        }
        return { data: null, error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/enable writing/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText(/enable writing/i));
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/another session saved a newer draft/i);
    });
  });

  it('renders project card and case study variant selectors with canonical options', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/card variant/i)).toBeInTheDocument();
    });

    const cardSelect = screen.getByLabelText(/card variant/i) as HTMLSelectElement;
    const cardOptions = Array.from(cardSelect.options).map((o) => o.value);
    expect(cardOptions).toContain('alternating-plate');
    expect(cardOptions).toContain('compact-card');

    const caseSelect = screen.getByLabelText(/case study variant/i) as HTMLSelectElement;
    const caseOptions = Array.from(caseSelect.options).map((o) => o.value);
    expect(caseOptions).toContain('full-page');
    expect(caseOptions).toContain('drawer');
  });

  it('preview link navigates to the correct section_configuration preview route', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /preview draft/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: /preview draft/i })).toHaveAttribute(
      'href',
      `/content/section_configuration/${ITEM_ID}/preview`,
    );
  });

  it('shows publish workflow panel and completes publish flow', async () => {
    const harness = makeHarness({
      onFunctionInvoke: (fn) => {
        if (fn === 'publish-portfolio') {
          return { data: makeWorkflowResult(), error: null };
        }
        return { data: null, error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    // Wait for publish panel to fully load (it fetches publish state too)
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 2, name: /publish.*snapshot controls/i }),
      ).toBeInTheDocument();
    });

    // Publish button uses "Publish Draft Revision" label from the panel
    const publishBtn = screen.getByRole('button', { name: /publish draft revision/i });
    expect(publishBtn).not.toBeDisabled();

    fireEvent.click(publishBtn);

    // Confirmation dialog appears
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /confirm publish/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /confirm publish/i }));

    await waitFor(() => {
      expect(harness.spies.functionsInvoke).toHaveBeenCalledWith(
        'publish-portfolio',
        expect.objectContaining({
          body: expect.objectContaining({ action: 'publish', contentItemId: ITEM_ID }),
        }),
      );
    });
  });

  it('preview page routes back to /appearance for section_configuration content type', async () => {
    const harness = makeHarness();

    render(
      <MemoryRouter
        initialEntries={[`/content/section_configuration/${ITEM_ID}/preview`]}
      >
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole('link', { name: /return to editor/i }),
      ).toHaveAttribute('href', '/appearance');
    });
  });

  it('accepts theme tokens without textInverse (backward compatibility)', async () => {
    // Build payload without textInverse to test backward compat
    const baseTokens = {
      accent: '#1a4bff',
      accentHover: '#1138cc',
      paper: '#f4f6f9',
      stone: '#eaecef',
      surface: '#ffffff',
      prussian: '#0b1f4d',
      textPrimary: '#0d1321',
      // textInverse intentionally omitted
    };
    const legacyPayload: Record<string, unknown> = {
      sections: makeValidPayload().sections,
      theme: {
        preset: 'daylight-dossier',
        typography: 'dossier-sans',
        tokens: baseTokens,
      },
      projectPresentation: {
        cardVariant: 'alternating-plate',
        caseStudyVariant: 'full-page',
      },
    };

    let savedArgs: Record<string, unknown> | null = null;
    const harness = makeHarness({
      draftPayload: legacyPayload,
      onRpc: (fn, _args) => {
        if (fn === 'save_content_draft_checked') {
          savedArgs = _args as Record<string, unknown>;
          return {
            data: [
              {
                content_item_id: ITEM_ID,
                revision_id: 'eeeeeeee-eeee-4eee-eeee-eeeeeeee0001',
                revision_number: 3,
                content_type: 'section_configuration',
                draft_slug: null,
                draft_sort_order: 0,
                draft_is_enabled: true,
                updated_at: new Date().toISOString(),
              },
            ],
            error: null,
          };
        }
        return { data: null, error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/appearance']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    // Wait for load
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save draft/i })).toBeInTheDocument();
    });

    // Make dirty and save
    fireEvent.click(screen.getByLabelText(/enable writing/i));
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /draft saved as an immutable revision/i,
      );
    });

    // Payload saved successfully — no validation error thrown
    expect(savedArgs).not.toBeNull();
  });
});
