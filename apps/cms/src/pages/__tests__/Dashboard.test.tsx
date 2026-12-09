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
  type MockTableQueryResult,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('DashboardPage & owner data boundary', () => {
  it('never executes protected dashboard queries before owner verification completes or for non-owners', async () => {
    const adminDeferred = createDeferred<{ data: Array<{ user_id: string }>; error: null }>();
    const protectedTablesQueried: string[] = [];

    const harness = createMockSupabaseHarness({
      initialSession: makeSession(NON_OWNER_ID, 'nonowner.dev@portfolio.test'),
      onAdminCheck: () => adminDeferred.promise,
      onTableQuery: (req) => {
        protectedTablesQueried.push(req.table);
        return { data: [], error: null, count: 0 };
      },
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/verifying owner authorization with backend/i)).toBeInTheDocument();
    });
    expect(protectedTablesQueried).toHaveLength(0);

    adminDeferred.resolve({ data: [], error: null });

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cms access restricted/i }),
      ).toBeInTheDocument();
    });

    expect(protectedTablesQueried).toHaveLength(0);
  });

  it('renders loading, populated seed-like counts, media summary, and safe recent activity cleanly', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const contentDeferred = createDeferred<MockTableQueryResult>();

    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: (req) => {
        if (req.table === 'content_items') {
          return contentDeferred.promise;
        }
        if (req.table === 'media_assets') {
          return {
            data: [
              { id: 'm1', status: 'public', mime_type: 'image/webp', byte_size: 128000, created_at: '2026-12-09T10:00:00Z' },
              { id: 'm2', status: 'staged', mime_type: 'image/png', byte_size: 96000, created_at: '2026-12-09T10:05:00Z' },
            ],
            error: null,
            count: 2,
          };
        }
        if (req.table === 'content_audit_events') {
          return {
            data: [
              {
                id: 'a1',
                content_item_id: 'c1',
                media_asset_id: null,
                event_type: 'content_published',
                created_at: '2026-12-09T11:00:00Z',
              },
            ],
            error: null,
          };
        }
        if (req.table === 'content_revisions') {
          return {
            data: [
              {
                id: 'r2',
                content_item_id: 'c1',
                revision_number: 2,
                created_at: '2026-12-09T11:30:00Z',
              },
            ],
            error: null,
          };
        }
        return { data: [], error: null, count: 0 };
      },
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/loading cms overview/i)).toBeInTheDocument();
    });

    contentDeferred.resolve({
      data: [
        {
          id: 'c1',
          content_type: 'project',
          draft_slug: 'telemetry-draft',
          published_slug: 'telemetry',
          draft_revision_id: 'r2',
          published_revision_id: 'r1',
          draft_sort_order: 1,
          published_sort_order: 1,
          draft_is_enabled: true,
          published_is_enabled: true,
          archived_at: null,
          updated_at: '2026-12-09T11:30:00Z',
          published_at: '2026-12-09T11:00:00Z',
        },
        {
          id: 'c2',
          content_type: 'skill',
          draft_slug: null,
          published_slug: null,
          draft_revision_id: 'r3',
          published_revision_id: null,
          draft_sort_order: 1,
          published_sort_order: 1,
          draft_is_enabled: true,
          published_is_enabled: false,
          archived_at: null,
          updated_at: '2026-12-09T09:00:00Z',
          published_at: null,
        },
      ],
      error: null,
      count: 2,
    });

    await waitFor(() => {
      expect(screen.getByText(/content lifecycle summary/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/media library overview/i)).toBeInTheDocument();
    expect(screen.getByText(/revision #2 saved/i)).toBeInTheDocument();
    expect(screen.getByText(/content published/i)).toBeInTheDocument();
    expect(screen.getAllByText(/projects · telemetry/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/secret/i)).not.toBeInTheDocument();
  });

  it('shows empty database guidance when no content, media, or activity exists', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: [], error: null, count: 0 }),
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/no cms records stored yet/i)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/no recent audit events or revisions recorded yet/i),
    ).toBeInTheDocument();
  });

  it('shows error state without fabricated zeroes and supports retry recovery', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    let failFirst = true;

    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => {
        if (failFirst) {
          return { data: null, error: { message: 'Failed to fetch' } };
        }
        return { data: [], error: null, count: 0 };
      },
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/unable to load cms overview/i);
    });
    expect(screen.queryByText(/content lifecycle summary/i)).not.toBeInTheDocument();

    failFirst = false;
    fireEvent.click(screen.getByRole('button', { name: /retry overview query/i }));

    await waitFor(() => {
      expect(screen.getByText(/content lifecycle summary/i)).toBeInTheDocument();
    });
  });

  it('triggers AuthContext re-verification when a dashboard query reports invalid session/JWT', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner.dev@portfolio.test');
    let adminCalls = 0;

    const harness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => {
        adminCalls += 1;
        return { data: [{ user_id: OWNER_ID }], error: null };
      },
      onTableQuery: () => ({
        data: null,
        error: { message: 'JWT expired', code: 'PGRST301', status: 401 },
      }),
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(adminCalls).toBeGreaterThanOrEqual(2);
    });
  });
});
