import { describe, expect, it } from 'vitest';
import {
  buildAndValidateProjectDraftPayload,
  createEmptyProjectDraftForm,
  initializeFormFromProjectDraft,
  isEligibleProjectImageAsset,
} from '../projectEditor';
import {
  classifySaveDraftRpcError,
  fetchProjectEditorBundle,
  saveProjectDraft,
} from '../projectEditorQueries';
import type { CmsProjectItemRow, CmsProjectRevisionRow } from '../projectManagement';
import { createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';

const SAMPLE_PROJECT_ROW: CmsProjectItemRow = {
  id: 'proj-1',
  content_type: 'project',
  draft_slug: 'simplifythem',
  published_slug: 'simplifythem',
  draft_revision_id: 'rev-2',
  published_revision_id: 'rev-1',
  draft_sort_order: 0,
  published_sort_order: 0,
  draft_is_enabled: true,
  published_is_enabled: true,
  archived_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-05T00:00:00Z',
  published_at: '2026-12-02T00:00:00Z',
};

const VALID_DRAFT_REVISION: CmsProjectRevisionRow = {
  id: 'rev-2',
  content_item_id: 'proj-1',
  revision_number: 2,
  schema_version: 1,
  payload: {
    title: 'SimplifyThem ERP Draft',
    subtitle: 'Modular SME Resource Platform',
    category: 'Backend & ERP',
    featured: true,
    summary: 'Updated draft summary.',
    architectureHighlights: ['Strict tenant isolation'],
    stack: ['PHP 8.4', 'Symfony'],
    repositoryUrl: 'https://github.com/ShaijoGeorge/simplifythem',
    caseStudy: {
      problem: 'Multi-tenant isolation requirements.',
      solution: 'Doctrine SQL filters.',
      keyMechanisms: [{ label: 'SQLFilter', detail: 'Enforced tenant predicates.' }],
    },
  },
  created_at: '2026-12-05T00:00:00Z',
  created_by: '00000000-0000-4000-a000-000000000001',
};

describe('projectEditor domain helpers', () => {
  it('initializes form cleanly from valid draft and validates canonical schema rules', () => {
    const { values, legacyNotice } = initializeFormFromProjectDraft({
      item: SAMPLE_PROJECT_ROW,
      draftRevision: VALID_DRAFT_REVISION,
      linkedSkillIds: ['skill-pg'],
      linkedMedia: [
        {
          mediaAssetId: 'media-1',
          usageRole: 'project_cover',
          sortOrder: 0,
          altTextOverride: 'Custom alt',
        },
      ],
    });

    expect(legacyNotice.hasLegacyIssues).toBe(false);
    expect(values.title).toBe('SimplifyThem ERP Draft');
    expect(values.selectedSkillIds).toEqual(['skill-pg']);
    expect(values.mediaLinks).toHaveLength(1);

    const built = buildAndValidateProjectDraftPayload(values, 'proj-1');
    expect(built.ok).toBe(true);

    // Reject unsafe javascript: URL and invalid slug through shared content-schema validator
    const invalidResult = buildAndValidateProjectDraftPayload(
      {
        ...values,
        draftSlug: 'Invalid Slug!',
        repositoryUrl: 'javascript:alert(1)',
      },
      'proj-1',
    );
    expect(invalidResult.ok).toBe(false);
    if (!invalidResult.ok) {
      expect(invalidResult.issues.some((i) => i.includes('Slug'))).toBe(true);
      expect(invalidResult.issues.some((i) => i.includes('repositoryUrl'))).toBe(true);
    }
  });

  it('surfaces legacy categories, extra keys, and malformed payloads without silently overwriting', () => {
    const legacyRev: CmsProjectRevisionRow = {
      id: 'rev-legacy',
      content_item_id: 'proj-legacy',
      revision_number: 1,
      schema_version: 1,
      payload: {
        title: 'Legacy Seed Telemetry',
        category: 'platform',
        stack: ['Go'],
        legacyCustomTag: 'preserved-warning',
      },
      created_at: '2026-12-01T00:00:00Z',
      created_by: null,
    };

    const { values, legacyNotice } = initializeFormFromProjectDraft({
      item: SAMPLE_PROJECT_ROW,
      draftRevision: legacyRev,
      linkedSkillIds: [],
      linkedMedia: [],
    });

    expect(legacyNotice.hasLegacyIssues).toBe(true);
    expect(legacyNotice.extraLegacyKeys).toContain('legacyCustomTag');
    expect(legacyNotice.validationIssues.some((i) => i.includes('platform'))).toBe(true);
    expect(values.summary).toBe('');

    const malformed = initializeFormFromProjectDraft({
      item: SAMPLE_PROJECT_ROW,
      draftRevision: { ...legacyRev, payload: null },
      linkedSkillIds: [],
      linkedMedia: [],
    });
    expect(malformed.legacyNotice.malformedPayload).toBe(true);
    expect(createEmptyProjectDraftForm().stack).toEqual(['']);
  });

  it('enforces project media asset eligibility strictly', () => {
    expect(isEligibleProjectImageAsset({ status: 'public', mime_type: 'image/webp' }).eligible).toBe(
      true,
    );
    expect(isEligibleProjectImageAsset({ status: 'staged', mime_type: 'image/png' }).eligible).toBe(
      true,
    );
    expect(
      isEligibleProjectImageAsset({ status: 'archived', mime_type: 'image/webp' }).eligible,
    ).toBe(false);
    expect(
      isEligibleProjectImageAsset({ status: 'pending_deletion', mime_type: 'image/webp' }).eligible,
    ).toBe(false);
    expect(
      isEligibleProjectImageAsset({ status: 'public', mime_type: 'application/pdf' }).eligible,
    ).toBe(false);
  });
});

describe('projectEditorQueries', () => {
  it('fetches editor bundle and saves checked draft revisions with relationships cleanly', async () => {
    const capturedRpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const harness = createMockSupabaseHarness({
      initialSession: makeSession('owner-1', 'owner.dev@portfolio.test'),
      onTableQuery: (req) => {
        if (req.table === 'content_items') {
          const isSkillQuery = req.filters?.some(
            (f) => f.op === 'eq' && f.column === 'content_type' && f.value === 'skill',
          );
          if (isSkillQuery) {
            return {
              data: [
                {
                  id: 'skill-1',
                  content_type: 'skill',
                  draft_slug: null,
                  published_slug: null,
                  draft_revision_id: 'rev-skill-1',
                  published_revision_id: 'rev-skill-1',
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
          return { data: [SAMPLE_PROJECT_ROW], error: null, count: 1 };
        }
        if (req.table === 'content_revisions') {
          return {
            data: [
              VALID_DRAFT_REVISION,
              { id: 'rev-skill-1', payload: { name: 'PostgreSQL' } },
            ],
            error: null,
          };
        }
        if (req.table === 'media_assets') {
          return {
            data: [
              {
                id: 'media-1',
                status: 'public',
                original_filename: 'cover.webp',
                mime_type: 'image/webp',
                byte_size: 12000,
                width: 1200,
                height: 800,
                staging_object_path: 's/1.webp',
                public_object_path: 'p/1.webp',
                default_alt_text: 'Cover',
                caption: null,
                created_at: '2026-12-01T00:00:00Z',
              },
            ],
            error: null,
            count: 1,
          };
        }
        if (req.table === 'project_revision_skills') {
          return { data: [{ skill_item_id: 'skill-1', sort_order: 0 }], error: null };
        }
        if (req.table === 'content_revision_media') {
          return {
            data: [
              {
                media_asset_id: 'media-1',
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
      onRpc: (fn, args) => {
        capturedRpcCalls.push({ fn, args });
        return {
          data: [
            {
              content_item_id: 'proj-1',
              revision_id: 'rev-3',
              revision_number: 3,
              content_type: 'project',
              draft_slug: 'simplifythem',
              draft_sort_order: 0,
              draft_is_enabled: true,
              updated_at: '2026-12-06T00:00:00Z',
            },
          ],
          error: null,
        };
      },
    });

    const bundleRes = await fetchProjectEditorBundle(harness.client, 'proj-1');
    expect(bundleRes.ok).toBe(true);
    if (bundleRes.ok) {
      expect(bundleRes.data.availableSkills[0].name).toBe('PostgreSQL');
      expect(bundleRes.data.linkedSkillIds).toEqual(['skill-1']);
      expect(bundleRes.data.linkedMedia[0].mediaAssetId).toBe('media-1');
    }

    const saveRes = await saveProjectDraft(harness.client, {
      contentItemId: 'proj-1',
      expectedDraftRevisionId: 'rev-2',
      payload: VALID_DRAFT_REVISION.payload as Record<string, unknown>,
      draftSlug: 'simplifythem',
      draftSortOrder: 0,
      draftIsEnabled: true,
      skillItemIds: ['skill-1'],
      mediaLinks: [
        {
          mediaAssetId: 'media-1',
          usageRole: 'project_cover',
          sortOrder: 0,
          altTextOverride: 'Override alt',
        },
      ],
    });
    expect(saveRes.ok).toBe(true);
    expect(capturedRpcCalls[0].fn).toBe('save_content_draft_checked');
    expect(capturedRpcCalls[0].args.p_expected_draft_revision_id).toBe('rev-2');
    expect(capturedRpcCalls[0].args.p_skill_item_ids).toEqual(['skill-1']);
  });

  it('classifies stale_conflict, slug_conflict, and auth errors reliably', () => {
    expect(classifySaveDraftRpcError({ code: '40001', message: 'Stale draft conflict' }).kind).toBe(
      'stale_conflict',
    );
    expect(
      classifySaveDraftRpcError({
        code: '23505',
        message: 'duplicate key value violates unique constraint uq_content_items_draft_slug',
      }).kind,
    ).toBe('slug_conflict');
    expect(
      classifySaveDraftRpcError({ code: '42501', message: 'permission denied' }).kind,
    ).toBe('query_error');
  });
});
