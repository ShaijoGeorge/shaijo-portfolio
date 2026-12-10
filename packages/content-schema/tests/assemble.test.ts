import { describe, expect, it } from 'vitest';
import { mockPortfolioData } from '../../../apps/portfolio/src/data/mockPortfolio';
import {
  assemblePublishedPortfolio,
  type AssemblePublishedPortfolioInput,
  type PublishedContentMediaRpcRow,
  type PublishedContentRpcRow,
  type PublishedProjectSkillRpcRow,
  type PublishedSkillCategoryMembershipRpcRow,
  type PublishedSlugRedirectRpcRow,
} from '../src/assemble.ts';
import { PortfolioValidationError, validatePortfolioData } from '../src/validate.ts';
import type { PublishedPortfolioData } from '../src/types.ts';

function buildRpcInputFromPublished(data: PublishedPortfolioData): {
  contentRows: PublishedContentRpcRow[];
  skillCategoryMemberships: PublishedSkillCategoryMembershipRpcRow[];
  projectSkills: PublishedProjectSkillRpcRow[];
  contentMedia: PublishedContentMediaRpcRow[];
  slugRedirects: PublishedSlugRedirectRpcRow[];
} {
  const publishedAt = '2026-12-01T00:00:00.000Z';
  const contentRows: PublishedContentRpcRow[] = [];
  const skillCategoryMemberships: PublishedSkillCategoryMembershipRpcRow[] = [];
  const projectSkills: PublishedProjectSkillRpcRow[] = [];
  const contentMedia: PublishedContentMediaRpcRow[] = [];
  const slugRedirects: PublishedSlugRedirectRpcRow[] = [];

  contentRows.push({
    id: '00000000-0000-4000-8000-000000000001',
    content_type: 'profile',
    slug: null,
    sort_order: 0,
    schema_version: data.schemaVersion,
    payload: structuredClone(data.profile) as unknown as Record<string, unknown>,
    published_at: publishedAt,
  });

  contentRows.push({
    id: '00000000-0000-4000-8000-000000000002',
    content_type: 'site_settings',
    slug: null,
    sort_order: 0,
    schema_version: data.schemaVersion,
    payload: structuredClone(data.siteSettings) as unknown as Record<string, unknown>,
    published_at: publishedAt,
  });

  contentRows.push({
    id: '00000000-0000-4000-8000-000000000003',
    content_type: 'section_configuration',
    slug: null,
    sort_order: 0,
    schema_version: data.schemaVersion,
    payload: structuredClone(data.sectionConfiguration) as unknown as Record<string, unknown>,
    published_at: publishedAt,
  });

  for (const nav of data.navigation) {
    const { id, sortOrder, ...rest } = nav;
    contentRows.push({
      id,
      content_type: 'navigation_item',
      slug: null,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  for (const project of data.projects) {
    const { id, slug, sortOrder, ...rest } = project;
    contentRows.push({
      id,
      content_type: 'project',
      slug,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  for (const exp of data.experience) {
    const { id, sortOrder, ...rest } = exp;
    contentRows.push({
      id,
      content_type: 'experience',
      slug: null,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  for (const cat of data.skillCategories) {
    contentRows.push({
      id: cat.id,
      content_type: 'skill_category',
      slug: null,
      sort_order: cat.sortOrder,
      schema_version: data.schemaVersion,
      payload: {
        name: cat.name,
        description: cat.description,
      },
      published_at: publishedAt,
    });

    for (const skill of cat.skills) {
      contentRows.push({
        id: skill.id,
        content_type: 'skill',
        slug: null,
        sort_order: skill.sortOrder,
        schema_version: data.schemaVersion,
        payload: {
          name: skill.name,
          ...(skill.proficiencyLabel !== undefined
            ? { proficiencyLabel: skill.proficiencyLabel }
            : {}),
        },
        published_at: publishedAt,
      });

      skillCategoryMemberships.push({
        skill_item_id: skill.id,
        category_item_id: cat.id,
        sort_order: skill.sortOrder,
      });
    }
  }

  for (const edu of data.education) {
    const { id, sortOrder, ...rest } = edu;
    contentRows.push({
      id,
      content_type: 'education',
      slug: null,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  for (const cert of data.certifications) {
    const { id, sortOrder, ...rest } = cert;
    contentRows.push({
      id,
      content_type: 'certification',
      slug: null,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  for (const article of data.articles) {
    const { id, slug, sortOrder, ...rest } = article;
    contentRows.push({
      id,
      content_type: 'article',
      slug,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  for (const link of data.socialLinks) {
    const { id, sortOrder, ...rest } = link;
    contentRows.push({
      id,
      content_type: 'social_link',
      slug: null,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  for (const link of data.contactLinks) {
    const { id, sortOrder, ...rest } = link;
    contentRows.push({
      id,
      content_type: 'contact_link',
      slug: null,
      sort_order: sortOrder,
      schema_version: data.schemaVersion,
      payload: structuredClone(rest) as unknown as Record<string, unknown>,
      published_at: publishedAt,
    });
  }

  return {
    contentRows,
    skillCategoryMemberships,
    projectSkills,
    contentMedia,
    slugRedirects,
  };
}

describe('assemblePublishedPortfolio', () => {
  it('assembles a complete valid PublishedPortfolioData snapshot matching mockPortfolioData', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);
    const assembled = assemblePublishedPortfolio(input);

    expect(() => validatePortfolioData(assembled)).not.toThrow();
    expect(assembled.projects.map((p) => p.slug)).toEqual(
      mockPortfolioData.projects.map((p) => p.slug),
    );
    expect(assembled.skillCategories).toEqual(mockPortfolioData.skillCategories);
    expect(assembled.experience).toEqual(mockPortfolioData.experience);
    expect(assembled.education).toEqual(mockPortfolioData.education);
    expect(assembled.certifications).toEqual(mockPortfolioData.certifications);
    expect(assembled.navigation).toEqual(mockPortfolioData.navigation);
    expect(assembled.socialLinks).toEqual(mockPortfolioData.socialLinks);
    expect(assembled.contactLinks).toEqual(mockPortfolioData.contactLinks);
    expect(assembled.slugRedirects).toBeUndefined();
  });

  it('does not mutate caller input objects or arrays', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);
    const snapshotBefore = structuredClone(input);

    assemblePublishedPortfolio({
      ...input,
      contentMedia: [
        {
          content_item_id: mockPortfolioData.projects[0].id,
          content_type: 'project',
          slug: mockPortfolioData.projects[0].slug,
          media_asset_id: 'd4000000-0000-4000-8000-000000000010',
          usage_role: 'project_cover',
          sort_order: 0,
          public_object_path: 'projects/simplifythem-cover.webp',
          mime_type: 'image/webp',
          width: 1600,
          height: 900,
          alt_text: 'Updated cover',
          caption: 'Caption',
        },
      ],
      publicMediaBaseUrl: 'https://cdn.example.test/storage/v1/object/public/portfolio-public',
    });

    expect(input).toEqual(snapshotBefore);
  });

  it('excludes draft, unpublished, disabled, archived, and non-public rows', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);

    input.contentRows.push(
      {
        id: 'proj-draft-only',
        content_type: 'project',
        slug: 'draft-only-proj',
        sort_order: 99,
        schema_version: 1,
        payload: structuredClone(input.contentRows.find((r) => r.content_type === 'project')!.payload),
        published_at: null,
        published_revision_id: null,
      },
      {
        id: 'proj-status-draft',
        content_type: 'project',
        slug: 'status-draft-proj',
        sort_order: 98,
        schema_version: 1,
        payload: structuredClone(input.contentRows.find((r) => r.content_type === 'project')!.payload),
        published_at: '2026-12-01T00:00:00.000Z',
        status: 'draft',
      },
      {
        id: 'proj-disabled',
        content_type: 'project',
        slug: 'disabled-proj',
        sort_order: 97,
        schema_version: 1,
        payload: structuredClone(input.contentRows.find((r) => r.content_type === 'project')!.payload),
        published_at: '2026-12-01T00:00:00.000Z',
        published_is_enabled: false,
      },
      {
        id: 'proj-archived',
        content_type: 'project',
        slug: 'archived-proj',
        sort_order: 96,
        schema_version: 1,
        payload: structuredClone(input.contentRows.find((r) => r.content_type === 'project')!.payload),
        published_at: '2026-12-01T00:00:00.000Z',
        archived_at: '2026-12-02T00:00:00.000Z',
      },
      {
        id: 'nav-payload-disabled',
        content_type: 'navigation_item',
        slug: null,
        sort_order: 99,
        schema_version: 1,
        payload: {
          label: 'Hidden Nav',
          destinationType: 'anchor',
          destination: '#hidden',
          openInNewTab: false,
          enabled: false,
        },
        published_at: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'skill-draft-only',
        content_type: 'skill',
        slug: null,
        sort_order: 99,
        schema_version: 1,
        payload: { name: 'Secret Draft Skill' },
        published_at: null,
        published_revision_id: null,
      },
    );

    // Membership pointing draft skill into a published category must also be ignored
    input.skillCategoryMemberships.push({
      skill_item_id: 'skill-draft-only',
      category_item_id: mockPortfolioData.skillCategories[0].id,
      sort_order: 99,
    });

    const assembled = assemblePublishedPortfolio(input);

    expect(assembled.projects).toHaveLength(mockPortfolioData.projects.length);
    expect(assembled.navigation).toHaveLength(mockPortfolioData.navigation.length);
    expect(
      assembled.skillCategories.flatMap((cat) => cat.skills.map((s) => s.name)),
    ).not.toContain('Secret Draft Skill');
  });

  it('produces identical deterministic output regardless of input row order and breaks sort_order ties cleanly', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);

    // Give two projects identical sort_order to verify tie-breaker determinism
    const projects = input.contentRows.filter((r) => r.content_type === 'project');
    projects[0] = { ...projects[0], sort_order: 10 };
    projects[1] = { ...projects[1], sort_order: 10 };

    const reversedInput: AssemblePublishedPortfolioInput = {
      contentRows: [...input.contentRows].reverse(),
      skillCategoryMemberships: [...input.skillCategoryMemberships].reverse(),
      contentMedia: [...input.contentMedia].reverse(),
      slugRedirects: [...input.slugRedirects].reverse(),
    };

    const forwardResult = assemblePublishedPortfolio(input);
    const reversedResult = assemblePublishedPortfolio(reversedInput);

    expect(reversedResult).toEqual(forwardResult);
  });

  it('preserves authoritative ProjectItem.stack labels while ignoring unpublished project_revision_skills', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);
    const targetProject = mockPortfolioData.projects[0];

    const projectSkills: PublishedProjectSkillRpcRow[] = [
      {
        project_item_id: targetProject.id,
        project_slug: targetProject.slug,
        skill_item_id: 'skill-unpublished-leak',
        sort_order: 0,
        skill_payload: { name: 'Private Unpublished Tool' },
        published_is_enabled: false,
      },
    ];

    const assembled = assemblePublishedPortfolio({
      ...input,
      projectSkills,
    });

    const assembledTarget = assembled.projects.find((p) => p.id === targetProject.id)!;
    expect(assembledTarget.stack).toEqual(targetProject.stack);
    expect(assembledTarget.stack).not.toContain('Private Unpublished Tool');
  });

  it('derives stack from eligible project_revision_skills only when project payload omits stack', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);
    const firstProjectRow = input.contentRows.find((r) => r.content_type === 'project')!;
    const stacklessPayload = structuredClone(firstProjectRow.payload);
    delete stacklessPayload.stack;

    const modifiedRows = input.contentRows.map((row) =>
      row.id === firstProjectRow.id ? { ...row, payload: stacklessPayload } : row,
    );

    const firstSkill = mockPortfolioData.skillCategories[0].skills[0];
    const projectSkills: PublishedProjectSkillRpcRow[] = [
      {
        project_item_id: firstProjectRow.id,
        project_slug: firstProjectRow.slug,
        skill_item_id: firstSkill.id,
        sort_order: 0,
        skill_payload: { name: firstSkill.name },
      },
      {
        project_item_id: firstProjectRow.id,
        project_slug: firstProjectRow.slug,
        skill_item_id: 'skill-disabled',
        sort_order: 1,
        skill_payload: { name: 'Disabled Skill' },
        published_is_enabled: false,
      },
    ];

    const assembled = assemblePublishedPortfolio({
      ...input,
      contentRows: modifiedRows,
      projectSkills,
    });

    const proj = assembled.projects.find((p) => p.id === firstProjectRow.id)!;
    expect(proj.stack).toEqual([firstSkill.name]);
  });

  it('resolves promoted public media URLs cleanly across roles and strips staged media', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);
    const project = mockPortfolioData.projects[0];
    const cert = mockPortfolioData.certifications[0];

    const contentMedia: PublishedContentMediaRpcRow[] = [
      {
        content_item_id: project.id,
        content_type: 'project',
        slug: project.slug,
        media_asset_id: 'd4000000-0000-4000-8000-000000000001',
        usage_role: 'project_cover',
        sort_order: 0,
        public_object_path: 'projects/simplifythem/cover.webp',
        mime_type: 'image/webp',
        width: 1600,
        height: 900,
        alt_text: 'SimplifyThem promoted cover',
        caption: 'Architecture view',
        media_status: 'public',
      },
      {
        content_item_id: project.id,
        content_type: 'project',
        slug: project.slug,
        media_asset_id: 'd4000000-0000-4000-8000-000000000099',
        usage_role: 'project_social',
        sort_order: 0,
        public_object_path: 'projects/simplifythem/og.png',
        mime_type: 'image/png',
        width: 1200,
        height: 630,
        alt_text: 'SimplifyThem OG card',
        caption: null,
        media_status: 'public',
      },
      {
        content_item_id: '00000000-0000-4000-8000-000000000001',
        content_type: 'profile',
        slug: null,
        media_asset_id: 'd4000000-0000-4000-8000-000000000002',
        usage_role: 'portrait',
        sort_order: 0,
        public_object_path: 'profile/portrait.webp',
        mime_type: 'image/webp',
        width: 800,
        height: 800,
        alt_text: 'Promoted portrait',
        caption: null,
      },
      {
        content_item_id: '00000000-0000-4000-8000-000000000001',
        content_type: 'profile',
        slug: null,
        media_asset_id: 'd4000000-0000-4000-8000-000000000003',
        usage_role: 'cv_document',
        sort_order: 0,
        public_object_path: 'profile/shaijo-george-cv.pdf',
        mime_type: 'application/pdf',
        width: null,
        height: null,
        alt_text: null,
        caption: null,
      },
      {
        content_item_id: '00000000-0000-4000-8000-000000000002',
        content_type: 'site_settings',
        slug: null,
        media_asset_id: 'd4000000-0000-4000-8000-000000000004',
        usage_role: 'site_social',
        sort_order: 0,
        public_object_path: 'site/og-default.png',
        mime_type: 'image/png',
        width: 1200,
        height: 630,
        alt_text: 'Site social card',
        caption: null,
      },
      {
        content_item_id: cert.id,
        content_type: 'certification',
        slug: null,
        media_asset_id: 'd4000000-0000-4000-8000-000000000005',
        usage_role: 'certificate',
        sort_order: 0,
        public_object_path: 'certifications/oracle.webp',
        mime_type: 'image/webp',
        width: 1200,
        height: 850,
        alt_text: 'Promoted certificate',
        caption: null,
      },
      {
        content_item_id: cert.id,
        content_type: 'certification',
        slug: null,
        media_asset_id: 'd4000000-0000-4000-8000-000000000006',
        usage_role: 'certificate',
        sort_order: 0,
        public_object_path: 'staging/should-never-appear.webp',
        mime_type: 'image/webp',
        width: 1200,
        height: 850,
        alt_text: 'Staged leak',
        caption: null,
        media_status: 'staged',
      },
    ];

    const assembled = assemblePublishedPortfolio({
      ...input,
      contentMedia,
      publicMediaBaseUrl: 'https://demo.supabase.co/storage/v1/object/public/portfolio-public/',
    });

    const assembledProj = assembled.projects.find((p) => p.id === project.id)!;
    expect(assembledProj.coverMedia?.url).toBe(
      'https://demo.supabase.co/storage/v1/object/public/portfolio-public/projects/simplifythem/cover.webp',
    );
    expect(assembledProj.seo?.socialImage?.url).toBe(
      'https://demo.supabase.co/storage/v1/object/public/portfolio-public/projects/simplifythem/og.png',
    );
    expect(assembled.profile.portrait?.url).toBe(
      'https://demo.supabase.co/storage/v1/object/public/portfolio-public/profile/portrait.webp',
    );
    expect(assembled.profile.cvAsset.url).toBe(
      'https://demo.supabase.co/storage/v1/object/public/portfolio-public/profile/shaijo-george-cv.pdf',
    );
    expect(assembled.profile.cvAsset.mimeType).toBe('application/pdf');
    expect(assembled.siteSettings.defaultSocialImage?.url).toBe(
      'https://demo.supabase.co/storage/v1/object/public/portfolio-public/site/og-default.png',
    );
    expect(assembled.certifications[0].media?.url).toBe(
      'https://demo.supabase.co/storage/v1/object/public/portfolio-public/certifications/oracle.webp',
    );
  });

  it('rejects unsafe public_object_path values to prevent path traversal or scheme injection', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);

    expect(() =>
      assemblePublishedPortfolio({
        ...input,
        contentMedia: [
          {
            content_item_id: mockPortfolioData.projects[0].id,
            content_type: 'project',
            slug: mockPortfolioData.projects[0].slug,
            media_asset_id: 'd4000000-0000-4000-8000-000000000099',
            usage_role: 'project_cover',
            sort_order: 0,
            public_object_path: '../private/secret.webp',
            mime_type: 'image/webp',
            width: 800,
            height: 600,
            alt_text: 'Unsafe traversal',
            caption: null,
          },
        ],
      }),
    ).toThrow(PortfolioValidationError);
  });

  it('includes active published slug redirects and excludes redirects for disabled or missing items', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);
    const firstProject = mockPortfolioData.projects[0];

    const assembled = assemblePublishedPortfolio({
      ...input,
      slugRedirects: [
        {
          content_item_id: 'missing-disabled-item',
          content_type: 'project',
          old_slug: 'old-disabled-project',
          new_slug: 'disabled-project',
        },
        {
          content_item_id: firstProject.id,
          content_type: 'project',
          old_slug: 'legacy-simplifythem-v1',
          new_slug: firstProject.slug,
        },
        {
          content_item_id: firstProject.id,
          content_type: 'project',
          old_slug: 'alpha-simplifythem',
          new_slug: firstProject.slug,
        },
      ],
    });

    expect(assembled.slugRedirects).toEqual([
      { oldSlug: 'alpha-simplifythem', newSlug: firstProject.slug },
      { oldSlug: 'legacy-simplifythem-v1', newSlug: firstProject.slug },
    ]);
  });

  it('fails validation when required singletons are missing or duplicated', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);
    const withoutProfile = {
      ...input,
      contentRows: input.contentRows.filter((r) => r.content_type !== 'profile'),
    };

    expect(() => assemblePublishedPortfolio(withoutProfile)).toThrow(PortfolioValidationError);

    const duplicateProfile = {
      ...input,
      contentRows: [
        ...input.contentRows,
        {
          ...input.contentRows.find((r) => r.content_type === 'profile')!,
          id: '00000000-0000-4000-8000-000000000099',
        },
      ],
    };

    expect(() => assemblePublishedPortfolio(duplicateProfile)).toThrow(PortfolioValidationError);
  });

  it('fails validation on unsupported schema_version or leaked internal fields inside payload', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);

    const wrongVersion = {
      ...input,
      contentRows: input.contentRows.map((row) =>
        row.content_type === 'site_settings' ? { ...row, schema_version: 99 } : row,
      ),
    };
    expect(() => assemblePublishedPortfolio(wrongVersion)).toThrow(PortfolioValidationError);

    const leakedField = {
      ...input,
      contentRows: input.contentRows.map((row) =>
        row.content_type === 'experience'
          ? { ...row, payload: { ...row.payload, draft_notes: 'internal only' } }
          : row,
      ),
    };
    expect(() => assemblePublishedPortfolio(leakedField)).toThrow(PortfolioValidationError);
  });

  it('rejects non-PDF cv_document media and empty skill categories caused by unpublished skills', () => {
    const input = buildRpcInputFromPublished(mockPortfolioData);

    expect(() =>
      assemblePublishedPortfolio({
        ...input,
        contentMedia: [
          {
            content_item_id: '00000000-0000-4000-8000-000000000001',
            content_type: 'profile',
            slug: null,
            media_asset_id: 'd4000000-0000-4000-8000-000000000077',
            usage_role: 'cv_document',
            sort_order: 0,
            public_object_path: 'profile/not-a-pdf.png',
            mime_type: 'image/png',
            width: 100,
            height: 100,
            alt_text: null,
            caption: null,
          },
        ],
      }),
    ).toThrow(PortfolioValidationError);

    const firstCategoryId = mockPortfolioData.skillCategories[0].id;
    const withDisabledFirstCategorySkills = {
      ...input,
      contentRows: input.contentRows.map((row) =>
        row.content_type === 'skill' &&
        input.skillCategoryMemberships.some(
          (m) => m.category_item_id === firstCategoryId && m.skill_item_id === row.id,
        )
          ? { ...row, published_is_enabled: false }
          : row,
      ),
    };
    expect(() => assemblePublishedPortfolio(withDisabledFirstCategorySkills)).toThrow(
      PortfolioValidationError,
    );
  });
});
