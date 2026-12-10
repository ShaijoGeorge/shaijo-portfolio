import { describe, expect, it } from 'vitest';
import {
  buildDraftVsPublishedComparison,
  buildProjectListEntry,
  DEFAULT_PROJECT_FILTERS,
  filterProjectEntries,
  formatRevisionAuthor,
  parseProjectRevisionPayload,
  sortProjectEntries,
  type CmsProjectItemRow,
  type CmsProjectRevisionRow,
} from '../projectManagement';
import { fetchCmsProjectRevisions, fetchCmsProjectsList } from '../projectsQueries';
import { createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';

function makeValidPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'SimplifyThem ERP',
    subtitle: 'Modular SME Resource Platform',
    category: 'Backend & ERP',
    projectType: 'professional',
    role: 'Lead Backend Developer',
    periodLabel: '2024 – 2025',
    featured: true,
    summary: 'Multi-tenant ERP system built on Symfony and PostgreSQL.',
    architectureHighlights: ['Strict tenant isolation via Doctrine SQL filters'],
    stack: ['PHP 8.4', 'Symfony', 'PostgreSQL'],
    caseStudy: {
      problem: 'SMEs needed strict multi-tenant isolation without complex database sharding.',
      solution: 'Enforced Doctrine ORM SQLFilter and immutable audit logging.',
      keyMechanisms: [
        {
          label: 'Tenant SQLFilter',
          detail: 'Automatically injects tenant_id predicates on every query.',
        },
      ],
    },
    ...overrides,
  };
}

function makeProjectRow(overrides: Partial<CmsProjectItemRow> = {}): CmsProjectItemRow {
  return {
    id: 'p-1',
    content_type: 'project',
    draft_slug: 'simplifythem',
    published_slug: 'simplifythem',
    draft_revision_id: 'r-1',
    published_revision_id: 'r-1',
    draft_sort_order: 0,
    published_sort_order: 0,
    draft_is_enabled: true,
    published_is_enabled: true,
    archived_at: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
    published_at: '2026-12-01T12:00:00Z',
    ...overrides,
  };
}

function makeRevisionRow(overrides: Partial<CmsProjectRevisionRow> = {}): CmsProjectRevisionRow {
  return {
    id: 'r-1',
    content_item_id: 'p-1',
    revision_number: 1,
    schema_version: 1,
    payload: makeValidPayload(),
    created_at: '2026-12-01T10:00:00Z',
    created_by: '00000000-0000-4000-a000-000000000001',
    ...overrides,
  };
}

describe('projectManagement helpers', () => {
  it('validates complete ProjectItem revision payloads and safely surfaces malformed JSON payloads', () => {
    const validRev = makeRevisionRow();
    const parsedValid = parseProjectRevisionPayload(validRev, {
      itemId: 'p-1',
      slug: 'simplifythem',
      sortOrder: 0,
    });
    expect(parsedValid.validProject?.title).toBe('SimplifyThem ERP');
    expect(parsedValid.validationIssues).toEqual([]);
    expect(parsedValid.isMalformedJson).toBe(false);

    const malformedRev = makeRevisionRow({
      id: 'r-bad',
      payload: 'corrupted-not-an-object',
    });
    const parsedMalformed = parseProjectRevisionPayload(malformedRev, {
      itemId: 'p-1',
      slug: 'simplifythem',
      sortOrder: 0,
    });
    expect(parsedMalformed.validProject).toBeNull();
    expect(parsedMalformed.isMalformedJson).toBe(true);
    expect(parsedMalformed.validationIssues.length).toBeGreaterThan(0);

    const unsupportedSchema = makeRevisionRow({ schema_version: 9 });
    const parsedWrongSchema = parseProjectRevisionPayload(unsupportedSchema, {
      itemId: 'p-1',
      slug: 'simplifythem',
      sortOrder: 0,
    });
    expect(parsedWrongSchema.validProject).toBeNull();
    expect(parsedWrongSchema.validationIssues[0]).toContain('schema_version');
  });

  it('derives accurate lifecycle statuses and filters/sorts deterministically', () => {
    const revMap = new Map<string, CmsProjectRevisionRow>([
      ['r-pub-sync', makeRevisionRow({ id: 'r-pub-sync', payload: makeValidPayload({ title: 'SimplifyThem', category: 'Backend & ERP', featured: true }) })],
      ['r-draft-pending', makeRevisionRow({ id: 'r-draft-pending', content_item_id: 'p-2', revision_number: 2, created_at: '2026-12-08T10:00:00Z', payload: makeValidPayload({ title: 'Verso Draft', category: 'Mobile', featured: false }) })],
      ['r-pub-older', makeRevisionRow({ id: 'r-pub-older', content_item_id: 'p-2', revision_number: 1, created_at: '2026-12-01T10:00:00Z', payload: makeValidPayload({ title: 'Verso Live', category: 'Mobile', featured: true }) })],
      ['r-draft-only', makeRevisionRow({ id: 'r-draft-only', content_item_id: 'p-3', created_at: '2026-12-09T10:00:00Z', payload: makeValidPayload({ title: 'Alpha Draft Only', category: 'AI & Web', featured: false }) })],
      ['r-hidden', makeRevisionRow({ id: 'r-hidden', content_item_id: 'p-4', created_at: '2026-12-05T10:00:00Z', payload: makeValidPayload({ title: 'Hidden Build', category: 'Backend & ERP', featured: false }) })],
      ['r-archived', makeRevisionRow({ id: 'r-archived', content_item_id: 'p-5', created_at: '2026-12-03T10:00:00Z', payload: makeValidPayload({ title: 'Archived Build', category: 'AI & Web', featured: false }) })],
    ]);

    const entries = [
      buildProjectListEntry(
        makeProjectRow({
          id: 'p-1',
          draft_slug: 'simplifythem',
          published_slug: 'simplifythem',
          draft_revision_id: 'r-pub-sync',
          published_revision_id: 'r-pub-sync',
          draft_sort_order: 2,
          updated_at: '2026-12-02T10:00:00Z',
        }),
        revMap,
      ),
      buildProjectListEntry(
        makeProjectRow({
          id: 'p-2',
          draft_slug: 'verso-v2',
          published_slug: 'verso',
          draft_revision_id: 'r-draft-pending',
          published_revision_id: 'r-pub-older',
          draft_sort_order: 1,
          updated_at: '2026-12-04T10:00:00Z',
        }),
        revMap,
      ),
      buildProjectListEntry(
        makeProjectRow({
          id: 'p-3',
          draft_slug: 'alpha-draft',
          published_slug: null,
          draft_revision_id: 'r-draft-only',
          published_revision_id: null,
          published_is_enabled: false,
          draft_sort_order: 2,
          updated_at: '2026-12-09T10:00:00Z',
        }),
        revMap,
      ),
      buildProjectListEntry(
        makeProjectRow({
          id: 'p-4',
          draft_slug: 'hidden-build',
          published_slug: 'hidden-build',
          draft_revision_id: 'r-hidden',
          published_revision_id: 'r-hidden',
          draft_is_enabled: false,
          published_is_enabled: false,
          draft_sort_order: 3,
          updated_at: '2026-12-05T10:00:00Z',
        }),
        revMap,
      ),
      buildProjectListEntry(
        makeProjectRow({
          id: 'p-5',
          draft_slug: 'archived-build',
          published_slug: null,
          draft_revision_id: 'r-archived',
          published_revision_id: null,
          published_is_enabled: false,
          archived_at: '2026-12-06T00:00:00Z',
          draft_sort_order: 4,
          updated_at: '2026-12-06T00:00:00Z',
        }),
        revMap,
      ),
    ];

    expect(entries.map((e) => e.status.primaryStatus)).toEqual([
      'published_enabled',
      'published_enabled',
      'draft_only',
      'published_disabled',
      'archived',
    ]);
    expect(entries[1].status.hasPendingDraftChanges).toBe(true);
    expect(entries[1].publishedTitle).toBe('Verso Live');

    // Display order ties (both p-1 and p-3 have sort_order 2) break alphabetically: Alpha < SimplifyThem
    expect(sortProjectEntries(entries, 'display_order').map((e) => e.item.id)).toEqual([
      'p-2',
      'p-3',
      'p-1',
      'p-4',
      'p-5',
    ]);
    expect(sortProjectEntries(entries, 'recent').map((e) => e.item.id)).toEqual([
      'p-3',
      'p-2',
      'p-5',
      'p-4',
      'p-1',
    ]);
    expect(sortProjectEntries(entries, 'title_asc').map((e) => e.item.id)).toEqual([
      'p-3',
      'p-5',
      'p-4',
      'p-1',
      'p-2',
    ]);

    // Case-insensitive whitespace-trimmed search + combined filters
    expect(
      filterProjectEntries(entries, {
        ...DEFAULT_PROJECT_FILTERS,
        search: '  verso ',
      }).map((e) => e.item.id),
    ).toEqual(['p-2']);

    expect(
      filterProjectEntries(entries, {
        ...DEFAULT_PROJECT_FILTERS,
        publicationStatus: 'pending_draft',
        category: 'Mobile',
        featured: 'non_featured',
      }).map((e) => e.item.id),
    ).toEqual(['p-2']);
  });

  it('builds accurate draft vs published comparisons and formats authors without fabrication', () => {
    const item = makeProjectRow({
      draft_slug: 'verso-next',
      published_slug: 'verso',
      draft_revision_id: 'r-2',
      published_revision_id: 'r-1',
    });
    const draftRev = makeRevisionRow({
      id: 'r-2',
      revision_number: 2,
      payload: makeValidPayload({ title: 'Verso Next' }),
    });
    const pubRev = makeRevisionRow({
      id: 'r-1',
      revision_number: 1,
      payload: makeValidPayload({ title: 'Verso' }),
    });

    const comparison = buildDraftVsPublishedComparison(item, draftRev, pubRev);
    const titleRow = comparison.find((r) => r.label === 'Title');
    expect(titleRow?.isDifferent).toBe(true);
    expect(titleRow?.publishedValue).toBe('Verso');
    expect(titleRow?.draftValue).toBe('Verso Next');

    const catRow = comparison.find((r) => r.label === 'Category');
    expect(catRow?.isDifferent).toBe(false);

    expect(
      formatRevisionAuthor('owner-1', { id: 'owner-1', email: 'owner.dev@portfolio.test' }),
    ).toBe('Owner (owner.dev@portfolio.test)');
    expect(formatRevisionAuthor('other-uuid', { id: 'owner-1' })).toBe('User other-uuid');
    expect(formatRevisionAuthor(null, null)).toBe('System / unrecorded');
  });
});

describe('projectsQueries', () => {
  it('queries content_items for projects and batches content_revisions pointer lookups', async () => {
    const requestedTables: string[] = [];
    const harness = createMockSupabaseHarness({
      initialSession: makeSession('owner-1', 'owner.dev@portfolio.test'),
      onTableQuery: (req) => {
        requestedTables.push(req.table);
        if (req.table === 'content_items') {
          expect(req.filters).toContainEqual({
            op: 'eq',
            column: 'content_type',
            value: 'project',
          });
          return {
            data: [makeProjectRow({ draft_revision_id: 'r-2', published_revision_id: 'r-1' })],
            error: null,
            count: 1,
          };
        }
        if (req.table === 'content_revisions') {
          expect(req.filters).toContainEqual({
            op: 'in',
            column: 'id',
            value: ['r-2', 'r-1'],
          });
          return {
            data: [
              makeRevisionRow({ id: 'r-2', revision_number: 2, payload: makeValidPayload({ title: 'Draft v2' }) }),
              makeRevisionRow({ id: 'r-1', revision_number: 1, payload: makeValidPayload({ title: 'Live v1' }) }),
            ],
            error: null,
          };
        }
        return { data: [], error: null };
      },
    });

    const result = await fetchCmsProjectsList(harness.client);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.entries).toHaveLength(1);
      expect(result.entries[0].displayTitle).toBe('Draft v2');
      expect(result.entries[0].publishedTitle).toBe('Live v1');
    }
    expect(requestedTables).toEqual(['content_items', 'content_revisions']);
  });

  it('orders project revisions descending by revision_number and propagates RLS/network errors', async () => {
    const harness = createMockSupabaseHarness({
      onTableQuery: (req) => {
        if (req.table === 'content_revisions') {
          return {
            data: [
              makeRevisionRow({ id: 'r-1', revision_number: 1 }),
              makeRevisionRow({ id: 'r-3', revision_number: 3 }),
              makeRevisionRow({ id: 'r-2', revision_number: 2 }),
            ],
            error: null,
            count: 3,
          };
        }
        return { data: [], error: null };
      },
    });

    const revRes = await fetchCmsProjectRevisions(harness.client, 'p-1');
    expect(revRes.ok).toBe(true);
    if (revRes.ok) {
      expect(revRes.revisions.map((r) => r.revision_number)).toEqual([3, 2, 1]);
    }

    const rlsFailureHarness = createMockSupabaseHarness({
      onTableQuery: () => ({
        data: null,
        error: { message: 'permission denied for table content_items', code: '42501', status: 403 },
      }),
    });
    const failRes = await fetchCmsProjectsList(rlsFailureHarness.client);
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.error.kind).toBe('query_error');
      expect(failRes.error.message).toMatch(/row level security/i);
    }
  });
});
