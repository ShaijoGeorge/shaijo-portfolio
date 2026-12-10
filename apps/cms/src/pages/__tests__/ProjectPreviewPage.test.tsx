// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import {
  createMockSupabaseHarness,
  makeSession,
} from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

describe('ProjectPreviewPage (M7.4)', () => {
  it('denies unauthenticated callers and non-owners from accessing private draft preview', async () => {
    const queriedTables: string[] = [];
    const anonHarness = createMockSupabaseHarness({
      initialSession: null,
      onTableQuery: (req) => {
        queriedTables.push(req.table);
        return { data: [], error: null };
      },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/projects/proj-1/preview']}>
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
      <MemoryRouter initialEntries={['/projects/proj-1/preview']}>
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

  it('renders the actual draft revision using shared portfolio-ui components and flags staged media safely', async () => {
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner.dev@portfolio.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: (req) => {
        if (req.table === 'content_items') {
          const isSkill = req.filters?.some(
            (f) => f.op === 'eq' && f.column === 'content_type' && f.value === 'skill',
          );
          if (isSkill) return { data: [], error: null, count: 0 };
          return {
            data: [
              {
                id: 'proj-1',
                content_type: 'project',
                draft_slug: 'verso-draft-preview',
                published_slug: 'verso',
                draft_revision_id: 'rev-draft-2',
                published_revision_id: 'rev-pub-1',
                draft_sort_order: 1,
                published_sort_order: 1,
                draft_is_enabled: true,
                published_is_enabled: true,
                archived_at: null,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-09T00:00:00Z',
                published_at: '2026-12-02T00:00:00Z',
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
                payload: {
                  title: 'Verso Draft Preview Title',
                  subtitle: 'Private Unreleased Reader Update',
                  category: 'Mobile',
                  featured: true,
                  summary: 'Draft-only case study narrative rendered privately.',
                  architectureHighlights: ['Offline-first Drift persistence'],
                  stack: ['Flutter', 'Dart'],
                  caseStudy: {
                    problem: 'Draft problem statement.',
                    solution: 'Draft solution statement.',
                    keyMechanisms: [{ label: 'Sync', detail: 'Deterministic CRDT merge.' }],
                  },
                },
                created_at: '2026-12-09T00:00:00Z',
                created_by: OWNER_ID,
              },
              {
                id: 'rev-pub-1',
                content_item_id: 'proj-1',
                revision_number: 1,
                schema_version: 1,
                payload: {
                  title: 'Verso Published Title Should Not Show',
                  subtitle: 'Old subtitle',
                  category: 'Mobile',
                  featured: false,
                  summary: 'Published summary.',
                  architectureHighlights: ['Highlight'],
                  stack: ['Flutter'],
                  caseStudy: {
                    problem: 'P',
                    solution: 'S',
                    keyMechanisms: [{ label: 'L', detail: 'D' }],
                  },
                },
                created_at: '2026-12-02T00:00:00Z',
                created_by: OWNER_ID,
              },
            ],
            error: null,
          };
        }
        if (req.table === 'media_assets') {
          return {
            data: [
              {
                id: 'media-staged-1',
                status: 'staged',
                original_filename: 'draft-preview.png',
                mime_type: 'image/png',
                byte_size: 40000,
                width: 1200,
                height: 800,
                staging_object_path: 'staging/draft-preview.png',
                public_object_path: null,
                default_alt_text: 'Staged image',
                caption: null,
                created_at: '2026-12-09T00:00:00Z',
              },
            ],
            error: null,
            count: 1,
          };
        }
        if (req.table === 'content_revision_media') {
          return {
            data: [
              {
                media_asset_id: 'media-staged-1',
                usage_role: 'project_cover',
                sort_order: 0,
                alt_text_override: null,
              },
            ],
            error: null,
          };
        }
        return { data: [], error: null };
      },
    });

    render(
      <MemoryRouter initialEntries={['/projects/proj-1/preview']}>
        <App clientOverride={harness.client} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getAllByText('Verso Draft Preview Title').length,
      ).toBeGreaterThanOrEqual(1);
    });

    expect(
      screen.getByText(/private draft preview · authenticated owner only · not published/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('Verso Published Title Should Not Show')).not.toBeInTheDocument();
    expect(screen.getByText(/staged media asset\(s\) are linked/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /return to editor/i })).toHaveAttribute(
      'href',
      '/projects/proj-1/edit',
    );

    // Switch preview mode to Featured Plate + Catalogue Card
    fireEvent.click(screen.getByRole('button', { name: /plate & catalogue card/i }));
    expect(screen.getByText(/featured project plate presentation/i)).toBeInTheDocument();
    expect(screen.getByText(/catalogue card presentation/i)).toBeInTheDocument();
  });
});
