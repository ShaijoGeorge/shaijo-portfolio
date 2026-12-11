import { describe, expect, it } from 'vitest';
import {
  buildAndValidateExperienceDraftPayload,
  buildExperienceDraftVsPublishedComparison,
  buildExperienceListEntry,
  buildExperiencePreviewPortfolio,
  createEmptyExperienceDraftForm,
  filterExperienceEntries,
  initializeFormFromExperienceDraft,
  parseExperienceRevisionPayload,
  sortExperienceEntries,
} from '../experienceManagement';
import type { CmsContentItemRow, CmsContentRevisionRow } from '../contentQueries';

function makeExperienceItemRow(overrides: Partial<CmsContentItemRow> = {}): CmsContentItemRow {
  return {
    id: 'exp-1',
    content_type: 'experience',
    draft_slug: null,
    published_slug: null,
    draft_revision_id: 'rev-draft',
    published_revision_id: 'rev-pub',
    draft_sort_order: 0,
    published_sort_order: 0,
    draft_is_enabled: true,
    published_is_enabled: true,
    archived_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-05T00:00:00Z',
    published_at: '2026-12-01T12:00:00Z',
    ...overrides,
  };
}

function makeValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    roleTitle: 'Software Engineer',
    company: 'COFSO Technologies',
    employmentType: 'Full-time',
    location: 'Kochi, India',
    startDate: '2024-09',
    endDate: '2026-10',
    isCurrent: false,
    periodLabel: 'September 2024 – October 2026',
    summary: 'Owned multi-tenant backend modules and RBAC pipelines.',
    highlights: ['Built tenant-scoped query filtering.'],
    stack: ['PHP', 'Symfony', 'PostgreSQL'],
    ...overrides,
  };
}

describe('experienceManagement domain helpers', () => {
  it('validates canonical Experience fields, optional dates, and rejects current-role endDate', () => {
    const validForm = {
      ...createEmptyExperienceDraftForm(),
      roleTitle: 'Senior Systems Engineer',
      company: 'Acme Systems',
      employmentType: 'Full-time',
      location: 'Remote',
      startDate: '2025-01',
      endDate: '',
      isCurrent: true,
      periodLabel: 'January 2025 – Present',
      summary: 'Architecting distributed API workflows.',
      highlights: ['Reduced p99 latency cleanly.'],
      stack: ['TypeScript', 'PostgreSQL'],
      draftSortOrder: '2',
      draftIsEnabled: true,
    };

    const okResult = buildAndValidateExperienceDraftPayload(validForm, null);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.draftSortOrder).toBe(2);
      expect(okResult.payload.endDate).toBeUndefined();
      expect(okResult.payload.isCurrent).toBe(true);
    }

    const badCurrent = buildAndValidateExperienceDraftPayload(
      { ...validForm, endDate: '2026-01' },
      null,
    );
    expect(badCurrent.ok).toBe(false);
    if (!badCurrent.ok) {
      expect(badCurrent.issues.some((i) => /end date/i.test(i))).toBe(true);
    }

    const badSort = buildAndValidateExperienceDraftPayload(
      { ...validForm, draftSortOrder: '-1' },
      null,
    );
    expect(badSort.ok).toBe(false);
  });

  it('preserves legacy warning visibility without silently fabricating malformed data', () => {
    const item = makeExperienceItemRow();
    const rev: CmsContentRevisionRow = {
      id: 'rev-draft',
      content_item_id: 'exp-1',
      revision_number: 2,
      schema_version: 1,
      payload: {
        ...makeValidPayload(),
        legacySalaryBand: 'L4',
      },
      created_at: '2026-12-05T00:00:00Z',
      created_by: 'owner-1',
    };

    const { values, legacyNotice } = initializeFormFromExperienceDraft({
      item,
      draftRevision: rev,
    });
    expect(values.roleTitle).toBe('Software Engineer');
    expect(legacyNotice.hasLegacyIssues).toBe(true);
    expect(legacyNotice.extraLegacyKeys).toEqual(['legacySalaryBand']);

    const malformed = initializeFormFromExperienceDraft({
      item,
      draftRevision: { ...rev, payload: 'corrupted' },
    });
    expect(malformed.legacyNotice.malformedPayload).toBe(true);
  });

  it('filters, sorts deterministically by display_order, compares revisions, and builds preview data', () => {
    const revMap = new Map<string, CmsContentRevisionRow>([
      [
        'rev-pub',
        {
          id: 'rev-pub',
          content_item_id: 'exp-1',
          revision_number: 1,
          schema_version: 1,
          payload: makeValidPayload({ roleTitle: 'Junior Software Engineer' }),
          created_at: '2026-12-01T00:00:00Z',
          created_by: 'owner-1',
        },
      ],
      [
        'rev-draft',
        {
          id: 'rev-draft',
          content_item_id: 'exp-1',
          revision_number: 2,
          schema_version: 1,
          payload: makeValidPayload(),
          created_at: '2026-12-05T00:00:00Z',
          created_by: 'owner-1',
        },
      ],
      [
        'rev-2',
        {
          id: 'rev-2',
          content_item_id: 'exp-2',
          revision_number: 1,
          schema_version: 1,
          payload: makeValidPayload({
            roleTitle: 'Current Lead',
            company: 'Beta Labs',
            isCurrent: true,
            endDate: undefined,
            stack: ['Rust'],
          }),
          created_at: '2026-12-06T00:00:00Z',
          created_by: 'owner-1',
        },
      ],
    ]);

    const first = buildExperienceListEntry(
      makeExperienceItemRow({ id: 'exp-1', draft_sort_order: 1 }),
      revMap,
    );
    const second = buildExperienceListEntry(
      makeExperienceItemRow({
        id: 'exp-2',
        draft_revision_id: 'rev-2',
        published_revision_id: null,
        published_is_enabled: false,
        draft_sort_order: 0,
      }),
      revMap,
    );

    const sortedByOrder = sortExperienceEntries([first, second], 'display_order');
    expect(sortedByOrder.map((e) => e.item.id)).toEqual(['exp-2', 'exp-1']);

    const filteredCurrent = filterExperienceEntries(sortedByOrder, {
      search: 'rust',
      status: 'draft_only',
      currentFilter: 'current',
    });
    expect(filteredCurrent.map((e) => e.item.id)).toEqual(['exp-2']);

    const diffRows = buildExperienceDraftVsPublishedComparison(
      first.item,
      revMap.get('rev-draft')!,
      revMap.get('rev-pub')!,
    );
    const roleDiff = diffRows.find((r) => r.label === 'Role Title');
    expect(roleDiff?.differs).toBe(true);
    expect(roleDiff?.publishedValue).toBe('Junior Software Engineer');
    expect(roleDiff?.draftValue).toBe('Software Engineer');

    const parsed = parseExperienceRevisionPayload(revMap.get('rev-draft')!, {
      itemId: 'exp-1',
      sortOrder: 0,
    });
    expect(parsed.validExperience).not.toBeNull();
    const previewPortfolio = buildExperiencePreviewPortfolio(parsed.validExperience!);
    expect(previewPortfolio.experience).toHaveLength(1);
    expect(previewPortfolio.experience[0].company).toBe('COFSO Technologies');
  });
});
