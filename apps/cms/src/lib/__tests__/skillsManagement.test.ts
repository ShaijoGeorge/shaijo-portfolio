import { describe, expect, it } from 'vitest';
import type { CmsContentItemRow, CmsContentRevisionRow } from '../contentQueries';
import {
  buildAndValidateSkillCategoryDraftPayload,
  buildAndValidateSkillDraftPayload,
  buildSkillCategoryDraftVsPublishedComparison,
  filterSkillCategoryEntries,
  filterSkillEntries,
  initializeFormFromSkillCategoryDraft,
  initializeFormFromSkillDraft,
  parseSkillRevisionPayload,
  sortSkillCategoryEntries,
  sortSkillEntries,
  type CmsSkillCategoryListEntry,
  type CmsSkillListEntry,
} from '../skillsManagement';
import { classifyContentItem } from '../statusSummary';

function makeSkillItem(overrides: Partial<CmsContentItemRow> = {}): CmsContentItemRow {
  return {
    id: 'sk-1',
    content_type: 'skill',
    draft_slug: null,
    published_slug: null,
    draft_revision_id: 'rev-sk-2',
    published_revision_id: 'rev-sk-1',
    draft_sort_order: 0,
    published_sort_order: 0,
    draft_is_enabled: true,
    published_is_enabled: true,
    archived_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-05T00:00:00Z',
    published_at: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

function makeSkillRevision(overrides: Partial<CmsContentRevisionRow> = {}): CmsContentRevisionRow {
  return {
    id: 'rev-sk-2',
    content_item_id: 'sk-1',
    revision_number: 2,
    schema_version: 1,
    payload: { name: 'TypeScript', proficiencyLabel: 'Primary' },
    created_at: '2026-12-05T00:00:00Z',
    created_by: '00000000-0000-4000-a000-000000000001',
    ...overrides,
  };
}

describe('skillsManagement helpers (M8.2)', () => {
  it('validates canonical Skill drafts with optional proficiencyLabel and preserves legacy warnings', () => {
    const valid = buildAndValidateSkillDraftPayload(
      {
        name: 'TypeScript',
        proficiencyLabel: '',
        draftSortOrder: '2',
        draftIsEnabled: true,
      },
      'sk-1',
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.payload).toEqual({ name: 'TypeScript' });
      expect(valid.validatedSkill.proficiencyLabel).toBeUndefined();
      expect(valid.draftSortOrder).toBe(2);
    }

    const legacyRev = makeSkillRevision({
      payload: { name: 'PHP 8.4', proficiencyLabel: 'Core', legacyRating: 5 },
    });
    const init = initializeFormFromSkillDraft({
      item: makeSkillItem(),
      draftRevision: legacyRev,
    });
    expect(init.values.name).toBe('PHP 8.4');
    expect(init.values.proficiencyLabel).toBe('Core');
    expect(init.legacyNotice.hasLegacyIssues).toBe(true);
    expect(init.legacyNotice.extraLegacyKeys).toEqual(['legacyRating']);

    const malformed = parseSkillRevisionPayload(makeSkillRevision({ payload: 'corrupt' }), {
      itemId: 'sk-1',
      sortOrder: 0,
    });
    expect(malformed.isMalformedJson).toBe(true);
    expect(malformed.validSkill).toBeNull();
  });

  it('validates SkillCategory drafts including empty-category draft allowance and duplicate prevention', () => {
    const emptyCategoryDraft = buildAndValidateSkillCategoryDraftPayload(
      {
        name: 'Backend & Languages',
        description: 'Production server architectures.',
        draftSortOrder: '0',
        draftIsEnabled: true,
        selectedSkillIds: [],
      },
      {
        contentItemId: 'cat-1',
        selectedSkills: [],
      },
    );
    expect(emptyCategoryDraft.ok).toBe(true);
    if (emptyCategoryDraft.ok) {
      expect(emptyCategoryDraft.skillItemIds).toEqual([]);
      expect(emptyCategoryDraft.payload).toEqual({
        name: 'Backend & Languages',
        description: 'Production server architectures.',
      });
    }

    const duplicateRejected = buildAndValidateSkillCategoryDraftPayload(
      {
        name: 'Backend',
        description: 'Server stack.',
        draftSortOrder: '0',
        draftIsEnabled: true,
        selectedSkillIds: ['sk-1', 'sk-1'],
      },
      {
        contentItemId: 'cat-1',
        selectedSkills: [
          { id: 'sk-1', name: 'PHP', sortOrder: 0 },
          { id: 'sk-1', name: 'PHP', sortOrder: 1 },
        ],
      },
    );
    expect(duplicateRejected.ok).toBe(false);
    if (!duplicateRejected.ok) {
      expect(duplicateRejected.issues.some((i) => /duplicate/i.test(i))).toBe(true);
    }

    const catItem = makeSkillItem({ id: 'cat-1', content_type: 'skill_category' });
    const catDraftRev = makeSkillRevision({
      id: 'rev-cat-1',
      content_item_id: 'cat-1',
      revision_number: 1,
      payload: { name: 'Backend', description: 'API architectures' },
    });
    const initCat = initializeFormFromSkillCategoryDraft({
      item: catItem,
      draftRevision: catDraftRev,
      draftSkillIds: [],
      resolvedDraftSkills: [],
    });
    expect(initCat.legacyNotice.hasLegacyIssues).toBe(false);
    expect(initCat.values.selectedSkillIds).toEqual([]);
  });

  it('filters, sorts, and compares draft vs published skill and category records cleanly', () => {
    const skA: CmsSkillListEntry = {
      item: makeSkillItem({ id: 'sk-a', draft_sort_order: 2, updated_at: '2026-12-02T00:00:00Z' }),
      status: classifyContentItem(makeSkillItem({ id: 'sk-a' })),
      draftRevision: makeSkillRevision(),
      publishedRevision: null,
      draftInspection: null,
      publishedInspection: null,
      displayName: 'PostgreSQL',
      displayProficiency: 'Primary',
      associatedCategoryIds: ['cat-data'],
      associatedCategoryNames: ['Data'],
      publishedCategoryNames: ['Data'],
      effectiveSortOrder: 2,
      lastModifiedAt: '2026-12-02T00:00:00Z',
    };
    const skB: CmsSkillListEntry = {
      ...skA,
      item: makeSkillItem({ id: 'sk-b', draft_sort_order: 0, draft_is_enabled: false }),
      status: classifyContentItem(
        makeSkillItem({ id: 'sk-b', draft_sort_order: 0, draft_is_enabled: false }),
      ),
      displayName: 'Docker',
      displayProficiency: null,
      associatedCategoryIds: ['cat-ops'],
      associatedCategoryNames: ['Infrastructure'],
      effectiveSortOrder: 0,
    };

    expect(
      filterSkillEntries([skA, skB], {
        search: 'post',
        categoryId: 'cat-data',
        status: 'all',
        visibility: 'all',
      }).map((e) => e.item.id),
    ).toEqual(['sk-a']);
    expect(sortSkillEntries([skA, skB], 'name_asc').map((e) => e.displayName)).toEqual([
      'Docker',
      'PostgreSQL',
    ]);

    const catEntry: CmsSkillCategoryListEntry = {
      item: makeSkillItem({ id: 'cat-1', content_type: 'skill_category', draft_sort_order: 1 }),
      status: classifyContentItem(makeSkillItem({ id: 'cat-1', content_type: 'skill_category' })),
      draftRevision: null,
      publishedRevision: null,
      draftInspection: null,
      publishedInspection: null,
      displayName: 'Systems',
      displayDescription: 'Infrastructure systems',
      draftMembers: [],
      publishedMembers: [],
      effectiveSortOrder: 1,
      lastModifiedAt: '2026-12-05T00:00:00Z',
    };
    expect(
      filterSkillCategoryEntries([catEntry], {
        search: 'infrastructure',
        status: 'all',
        visibility: 'all',
      }),
    ).toHaveLength(1);
    expect(sortSkillCategoryEntries([catEntry], 'display_order')).toHaveLength(1);

    const diff = buildSkillCategoryDraftVsPublishedComparison({
      item: catEntry.item,
      draftRevision: makeSkillRevision({
        id: 'r2',
        revision_number: 2,
        payload: { name: 'Systems v2', description: 'Updated' },
      }),
      publishedRevision: makeSkillRevision({
        id: 'r1',
        revision_number: 1,
        payload: { name: 'Systems v1', description: 'Original' },
      }),
      draftSkillNames: ['Docker', 'PostgreSQL'],
      publishedSkillNames: ['PostgreSQL'],
    });
    expect(diff.find((r) => r.label === 'Assigned Skills (Ordered)')?.differs).toBe(true);
    expect(diff.find((r) => r.label === 'Assigned Skills (Ordered)')?.draftValue).toBe(
      'Docker · PostgreSQL',
    );
    expect(diff.find((r) => r.label === 'Assigned Skills (Ordered)')?.publishedValue).toBe(
      'PostgreSQL',
    );
  });
});
