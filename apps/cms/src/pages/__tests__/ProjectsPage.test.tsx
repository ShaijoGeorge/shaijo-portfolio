// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import {
  createDeferred,
  createMockSupabaseHarness,
  makeSession,
  type MockTableQueryResult,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

function makePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Sample Project',
    subtitle: 'Architectural summary',
    category: 'Backend & ERP',
    projectType: 'professional',
    role: 'Backend Developer',
    periodLabel: '2025',
    featured: true,
    summary: 'Project architectural overview.',
    architectureHighlights: ['Strict validation and clean boundaries'],
    stack: ['TypeScript', 'PostgreSQL'],
    caseStudy: {
      problem: 'Initial reliability constraint.',
      solution: 'Structured workflow and immutable history.',
      keyMechanisms: [{ label: 'Schema validation', detail: 'Enforced across boundaries.' }],
    },
    ...overrides,
  };
}

const SAMPLE_ITEMS = [
  {
    id: 'proj-1',
    content_type: 'project',
    draft_slug: 'simplifythem',
    published_slug: 'simplifythem',
    draft_revision_id: 'rev-1-sync',
    published_revision_id: 'rev-1-sync',
    draft_sort_order: 0,
    published_sort_order: 0,
    draft_is_enabled: true,
    published_is_enabled: true,
    archived_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
    published_at: '2026-12-01T12:00:00Z',
  },
  {
    id: 'proj-2',
    content_type: 'project',
    draft_slug: 'verso-next',
    published_slug: 'verso',
    draft_revision_id: 'rev-2-draft',
    published_revision_id: 'rev-2-pub',
    draft_sort_order: 1,
    published_sort_order: 1,
    draft_is_enabled: true,
    published_is_enabled: true,
    archived_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-08T09:00:00Z',
    published_at: '2026-12-02T12:00:00Z',
  },
  {
    id: 'proj-3',
    content_type: 'project',
    draft_slug: 'alpha-draft-tool',
    published_slug: null,
    draft_revision_id: 'rev-3-draft',
    published_revision_id: null,
    draft_sort_order: 2,
    published_sort_order: 2,
    draft_is_enabled: true,
    published_is_enabled: false,
    archived_at: null,
    created_at: '2026-12-09T00:00:00Z',
    updated_at: '2026-12-09T11:00:00Z',
    published_at: null,
  },
  {
    id: 'proj-4',
    content_type: 'project',
    draft_slug: 'hidden-erp',
    published_slug: 'hidden-erp',
    draft_revision_id: 'rev-4-hidden',
    published_revision_id: 'rev-4-hidden',
    draft_sort_order: 3,
    published_sort_order: 3,
    draft_is_enabled: false,
    published_is_enabled: false,
    archived_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-04T10:00:00Z',
    published_at: '2026-12-01T12:00:00Z',
  },
  {
    id: 'proj-5',
    content_type: 'project',
    draft_slug: 'legacy-archive',
    published_slug: null,
    draft_revision_id: 'rev-5-archived',
    published_revision_id: null,
    draft_sort_order: 4,
    published_sort_order: 4,
    draft_is_enabled: false,
    published_is_enabled: false,
    archived_at: '2026-12-05T00:00:00Z',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-05T10:00:00Z',
    published_at: null,
  },
];

const SAMPLE_REVISIONS = [
  {
    id: 'rev-1-sync',
    content_item_id: 'proj-1',
    revision_number: 1,
    schema_version: 1,
    payload: makePayload({ title: 'SimplifyThem ERP', category: 'Backend & ERP', featured: true }),
    created_at: '2026-12-01T12:00:00Z',
    created_by: OWNER_ID,
  },
  // Notice proj-2 has 3 revisions: rev 3 is newer orphaned/historical, rev 2 is Draft pointer, rev 1 is Published pointer
  {
    id: 'rev-2-newer-historical',
    content_item_id: 'proj-2',
    revision_number: 3,
    schema_version: 1,
    payload: makePayload({
      title: 'Verso Experimental Rev 3',
      category: 'Mobile',
      featured: false,
      summary: 'Experimental revision 3 payload.',
    }),
    created_at: '2026-12-09T12:00:00Z',
    created_by: OWNER_ID,
  },
  {
    id: 'rev-2-draft',
    content_item_id: 'proj-2',
    revision_number: 2,
    schema_version: 1,
    payload: makePayload({
      title: 'Verso Reader (Draft Next)',
      category: 'Mobile',
      featured: false,
      summary: 'Draft revision 2 pending publish.',
    }),
    created_at: '2026-12-08T09:00:00Z',
    created_by: OWNER_ID,
  },
  {
    id: 'rev-2-pub',
    content_item_id: 'proj-2',
    revision_number: 1,
    schema_version: 1,
    payload: makePayload({
      title: 'Verso Offline Reader (Published v1)',
      category: 'Mobile',
      featured: true,
      summary: 'Historical live revision 1 content.',
    }),
    created_at: '2026-12-02T12:00:00Z',
    created_by: OWNER_ID,
  },
  {
    id: 'rev-3-draft',
    content_item_id: 'proj-3',
    revision_number: 1,
    schema_version: 1,
    payload: makePayload({
      title: 'Alpha AI Workbench',
      category: 'AI & Web',
      featured: true,
    }),
    created_at: '2026-12-09T11:00:00Z',
    created_by: OWNER_ID,
  },
  {
    id: 'rev-4-hidden',
    content_item_id: 'proj-4',
    revision_number: 1,
    schema_version: 1,
    payload: makePayload({ title: 'Hidden Internal ERP', category: 'Backend & ERP', featured: false }),
    created_at: '2026-12-01T12:00:00Z',
    created_by: OWNER_ID,
  },
  {
    id: 'rev-5-archived',
    content_item_id: 'proj-5',
    revision_number: 1,
    schema_version: 1,
    payload: makePayload({ title: 'Archived Prototype', category: 'AI & Web', featured: false }),
    created_at: '2026-12-01T12:00:00Z',
    created_by: OWNER_ID,
  },
];

describe('CMS ProjectsPage (M7.3)', () => {
  it('blocks unauthenticated callers and non-owners before executing project or revision queries', async () => {
    const queriedTables: string[] = [];
    const anonHarness = createMockSupabaseHarness({
      initialSession: null,
      onTableQuery: (req) => {
        queriedTables.push(req.table);
        return { data: [], error: null };
      },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/projects']}>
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
      <MemoryRouter initialEntries={['/projects']}>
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

  it('handles loading state, query errors with retry, and empty project datasets cleanly', async () => {
    let failCount = 0;
    const deferred = createDeferred<MockTableQueryResult>();

    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: (req) => {
        if (req.table === 'content_items') {
          if (failCount === 0) {
            failCount += 1;
            return deferred.promise;
          }
          return { data: [], error: null, count: 0 };
        }
        return { data: [], error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/projects']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/loading project records and active revision pointers/i)).toBeInTheDocument();
    });

    deferred.resolve({
      data: null,
      error: { message: 'Failed to fetch', code: '' },
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /failed to load projects/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /retry loading projects/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /no projects recorded yet/i })).toBeInTheDocument();
    });
  });

  it('supports search, combined filters, individual filter resets, sorting, and read-only enforcement', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: (req) => {
        if (req.table === 'content_items') {
          return { data: SAMPLE_ITEMS, error: null, count: SAMPLE_ITEMS.length };
        }
        if (req.table === 'content_revisions') {
          return { data: SAMPLE_REVISIONS, error: null, count: SAMPLE_REVISIONS.length };
        }
        return { data: [], error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/projects']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Showing 5 of 5 projects')).toBeInTheDocument();
    });

    // Verify all 5 status classifications render cleanly
    const table = screen.getByRole('table');
    expect(within(table).getByText('SimplifyThem ERP')).toBeInTheDocument();
    expect(within(table).getByText('Draft changes pending')).toBeInTheDocument();
    expect(within(table).getByText('Draft only')).toBeInTheDocument();
    expect(within(table).getByText('Published · Hidden')).toBeInTheDocument();
    expect(within(table).getByText('Archived')).toBeInTheDocument();

    // Case-insensitive whitespace-trimmed search by category / slug
    const searchInput = screen.getByLabelText(/search projects/i);
    fireEvent.change(searchInput, { target: { value: '  ai & web  ' } });
    expect(screen.getByText('Showing 2 of 5 projects')).toBeInTheDocument();

    // Combine with Featured filter without wiping search
    const featuredSelect = screen.getByLabelText(/^featured$/i);
    fireEvent.change(featuredSelect, { target: { value: 'featured' } });
    expect(screen.getByText('Showing 1 of 5 projects')).toBeInTheDocument();
    expect(within(table).getByText('Alpha AI Workbench')).toBeInTheDocument();

    // Trigger no-results state with combined filters
    const statusSelect = screen.getByLabelText(/publication state/i);
    fireEvent.change(statusSelect, { target: { value: 'archived' } });
    expect(screen.getByText('Showing 0 of 5 projects')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /no projects match the current filters/i }),
    ).toBeInTheDocument();

    // Clearing status keeps search & featured intact
    fireEvent.change(statusSelect, { target: { value: 'all' } });
    expect(screen.getByText('Showing 1 of 5 projects')).toBeInTheDocument();

    // Reset all filters cleanly
    fireEvent.click(screen.getByRole('button', { name: /reset filters/i }));
    expect(screen.getByText('Showing 5 of 5 projects')).toBeInTheDocument();

    // Sort alphabetically and check row order
    fireEvent.change(screen.getByLabelText(/^sort$/i), { target: { value: 'title_asc' } });
    const rowsAlpha = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rowsAlpha[0]).toHaveTextContent('Alpha AI Workbench');

    // Sort by recently modified
    fireEvent.change(screen.getByLabelText(/^sort$/i), { target: { value: 'recent' } });
    const rowsRecent = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rowsRecent[0]).toHaveTextContent('Alpha AI Workbench');

    // Owner has Edit controls and Archive/Restore controls in M8.5
    const editButtons = screen.getAllByRole('link', { name: /edit/i });
    expect(editButtons.length).toBeGreaterThan(0);

    const archiveButtons = screen.getAllByRole('button', { name: /archive/i });
    expect(archiveButtons.length).toBeGreaterThan(0);

    // But owner does NOT have physical delete, bulk operations, or media upload on this page
    const forbiddenLabels = /\b(delete|upload|bulk)\b/i;
    for (const button of screen.getAllByRole('button')) {
      expect(button.textContent ?? '').not.toMatch(forbiddenLabels);
    }
  });

  it('loads ordered revision history, distinguishes draft vs published pointers, inspects historical payloads, and handles malformed/empty/error states', async () => {
    let failRevOnce = false;

    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: (req) => {
        if (req.table === 'content_items') {
          return { data: SAMPLE_ITEMS, error: null, count: SAMPLE_ITEMS.length };
        }
        if (req.table === 'content_revisions') {
          const eqProjectFilter = req.filters?.find(
            (f) => f.op === 'eq' && f.column === 'content_item_id',
          );
          if (eqProjectFilter) {
            if (eqProjectFilter.value === 'proj-2') {
              if (!failRevOnce) {
                failRevOnce = true;
                return { data: null, error: { message: 'Network error' } };
              }
              const proj2Revs = SAMPLE_REVISIONS.filter((r) => r.content_item_id === 'proj-2');
              return { data: proj2Revs, error: null, count: proj2Revs.length };
            }
            if (eqProjectFilter.value === 'proj-4') {
              return {
                data: [
                  {
                    id: 'rev-4-malformed',
                    content_item_id: 'proj-4',
                    revision_number: 2,
                    schema_version: 1,
                    payload: { unexpectedExtraKey: true },
                    created_at: '2026-12-09T00:00:00Z',
                    created_by: null,
                  },
                ],
                error: null,
                count: 1,
              };
            }
            if (eqProjectFilter.value === 'proj-5') {
              return { data: [], error: null, count: 0 };
            }
          }
          return { data: SAMPLE_REVISIONS, error: null, count: SAMPLE_REVISIONS.length };
        }
        return { data: [], error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/projects']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Showing 5 of 5 projects')).toBeInTheDocument();
    });

    // Open revision history for proj-2 (Verso Reader) -> triggers error first, then retry succeeds
    const inspectButtons = within(screen.getByRole('table')).getAllByRole('button', {
      name: /inspect revisions/i,
    });
    fireEvent.click(inspectButtons[1]);

    await waitFor(() => {
      expect(screen.getByText(/unable to load project revision history/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /retry revisions/i }));

    await waitFor(() => {
      expect(screen.getByRole('list', { name: /project revisions list/i })).toBeInTheDocument();
    });

    const revList = screen.getByRole('list', { name: /project revisions list/i });
    const revButtons = within(revList).getAllByRole('button');
    // Ordered descending: #3 (Historical), #2 (Draft pointer), #1 (Published pointer)
    expect(revButtons[0]).toHaveTextContent('Revision #3');
    expect(revButtons[0]).toHaveTextContent('Historical');
    expect(revButtons[1]).toHaveTextContent('Revision #2');
    expect(revButtons[1]).toHaveTextContent('Draft pointer');
    expect(revButtons[2]).toHaveTextContent('Revision #1');
    expect(revButtons[2]).toHaveTextContent('Published pointer');

    // Default active inspector should show Draft pointer (#2), NOT newest #3!
    const draftHeading = screen.getByRole('heading', { name: /revision #2 snapshot/i });
    expect(draftHeading).toBeInTheDocument();
    expect(screen.getAllByText('Draft revision 2 pending publish.').length).toBeGreaterThanOrEqual(1);

    // Selecting older Revision #1 switches inspector to show revision #1's own historical payload
    fireEvent.click(revButtons[2]);
    expect(screen.getByRole('heading', { name: /revision #1 snapshot/i })).toBeInTheDocument();
    expect(screen.getAllByText('Historical live revision 1 content.').length).toBeGreaterThanOrEqual(1);

    // Selecting malformed project (proj-4) shows schema validation warning safely
    fireEvent.click(inspectButtons[3]);
    await waitFor(() => {
      expect(
        screen.getByText(/does not satisfy every current ProjectItem schema rule/i),
      ).toBeInTheDocument();
    });

    // Selecting proj-5 with empty revision history displays empty state safely
    fireEvent.click(inspectButtons[4]);
    await waitFor(() => {
      expect(screen.getByText(/no saved revisions found/i)).toBeInTheDocument();
    });
  });
});
