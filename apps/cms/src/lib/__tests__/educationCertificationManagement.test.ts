import { describe, expect, it } from 'vitest';
import {
  buildAndValidateCertificationDraftPayload,
  buildCertificationDraftVsPublishedComparison,
  buildCertificationsPreviewPortfolio,
  filterCertificationEntries,
  initializeFormFromCertificationDraft,
  parseCertificationRevisionPayload,
  resolveSafePublicMediaUrl,
  sortCertificationEntries,
  type CmsCertificationListEntry,
  type ReadOnlyCertificateMediaSummary,
} from '../certificationManagement';
import type { CmsContentItemRow, CmsContentRevisionRow } from '../contentQueries';
import {
  buildAndValidateEducationDraftPayload,
  buildEducationDraftVsPublishedComparison,
  buildEducationPreviewPortfolio,
  filterEducationEntries,
  initializeFormFromEducationDraft,
  parseEducationRevisionPayload,
  sortEducationEntries,
  type CmsEducationListEntry,
} from '../educationManagement';
import { classifyContentItem } from '../statusSummary';

function makeItemRow(overrides: Partial<CmsContentItemRow> = {}): CmsContentItemRow {
  return {
    id: '11111111-1111-4111-a111-111111111001',
    content_type: 'education',
    draft_slug: null,
    draft_sort_order: 0,
    draft_is_enabled: true,
    draft_revision_id: '22222222-2222-4222-a222-222222220001',
    published_slug: null,
    published_sort_order: null,
    published_is_enabled: false,
    published_revision_id: null,
    published_at: null,
    archived_at: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    ...overrides,
  };
}

function makeRevRow(overrides: Partial<CmsContentRevisionRow> = {}): CmsContentRevisionRow {
  return {
    id: '22222222-2222-4222-a222-222222220001',
    content_item_id: '11111111-1111-4111-a111-111111111001',
    revision_number: 1,
    schema_version: 1,
    created_by: '00000000-0000-4000-a000-000000000001',
    created_at: '2026-12-10T00:00:00Z',
    payload: {},
    ...overrides,
  };
}

describe('educationManagement helpers', () => {
  it('validates canonical education payload including optional fields and partial dates', () => {
    const built = buildAndValidateEducationDraftPayload(
      {
        degree: 'MSc Advanced Computer Science',
        institution: 'University of Birmingham',
        fieldOfStudy: 'Computer Science',
        location: 'Birmingham, United Kingdom',
        startDate: '2023-09',
        endDate: '2024-09',
        periodLabel: '2023 – 2024',
        details: 'Graduated with Merit.',
        draftSortOrder: '0',
        draftIsEnabled: true,
      },
      '11111111-1111-4111-a111-111111111001',
    );

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.payload).toEqual({
        degree: 'MSc Advanced Computer Science',
        institution: 'University of Birmingham',
        fieldOfStudy: 'Computer Science',
        location: 'Birmingham, United Kingdom',
        startDate: '2023-09',
        endDate: '2024-09',
        periodLabel: '2023 – 2024',
        details: 'Graduated with Merit.',
      });
      expect(built.validatedEducation.sortOrder).toBe(0);
    }
  });

  it('rejects malformed dates, missing required fields, and negative sort orders', () => {
    const built = buildAndValidateEducationDraftPayload(
      {
        degree: ' ',
        institution: 'University',
        fieldOfStudy: '',
        location: 'London',
        startDate: 'September 2023',
        endDate: '',
        periodLabel: '2023',
        details: '',
        draftSortOrder: '-1',
        draftIsEnabled: true,
      },
      null,
    );

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.issues.some((i) => i.includes('non-negative integer'))).toBe(true);
      expect(built.issues.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('inspects legacy/extra payload keys and compares draft vs published fields', () => {
    const item = makeItemRow({
      published_revision_id: '22222222-2222-4222-a222-222222220002',
      published_sort_order: 1,
      published_is_enabled: true,
    });
    const draftRev = makeRevRow({
      id: item.draft_revision_id!,
      revision_number: 2,
      payload: {
        degree: 'BTech CSE',
        institution: 'MITS',
        location: 'Kochi, India',
        periodLabel: '2018 – 2022',
        legacyNote: 'legacy',
      },
    });
    const pubRev = makeRevRow({
      id: item.published_revision_id!,
      revision_number: 1,
      payload: {
        degree: 'B.Tech Computer Science',
        institution: 'MITS',
        location: 'Kochi, India',
        periodLabel: '2018 – 2022',
      },
    });

    const initialized = initializeFormFromEducationDraft({ item, draftRevision: draftRev });
    expect(initialized.legacyNotice.extraLegacyKeys).toEqual(['legacyNote']);

    const diff = buildEducationDraftVsPublishedComparison(item, draftRev, pubRev);
    const degreeRow = diff.find((r) => r.label === 'Degree');
    expect(degreeRow?.differs).toBe(true);
    expect(degreeRow?.publishedValue).toBe('B.Tech Computer Science');
    expect(degreeRow?.draftValue).toBe('BTech CSE');
  });

  it('filters, sorts, and builds preview portfolio for education entries', () => {
    const itemA = makeItemRow({
      id: '11111111-1111-4111-a111-111111111011',
      draft_sort_order: 2,
      draft_is_enabled: true,
      updated_at: '2026-12-09T00:00:00Z',
    });
    const itemB = makeItemRow({
      id: '11111111-1111-4111-a111-111111111012',
      draft_sort_order: 0,
      draft_is_enabled: false,
      published_revision_id: '22222222-2222-4222-a222-222222220012',
      published_sort_order: 0,
      published_is_enabled: true,
      updated_at: '2026-12-10T00:00:00Z',
    });

    const revA = makeRevRow({
      content_item_id: itemA.id,
      payload: {
        degree: 'MSc AI',
        institution: 'University A',
        location: 'Birmingham',
        periodLabel: '2023 – 2024',
      },
    });
    const revB = makeRevRow({
      id: itemB.published_revision_id!,
      content_item_id: itemB.id,
      payload: {
        degree: 'BTech CSE',
        institution: 'Institute B',
        location: 'Kochi',
        periodLabel: '2018 – 2022',
      },
    });

    const entries: CmsEducationListEntry[] = [
      {
        item: itemA,
        status: classifyContentItem(itemA),
        draftRevision: revA,
        publishedRevision: null,
        draftInspection: parseEducationRevisionPayload(revA, { itemId: itemA.id, sortOrder: 2 }),
        publishedInspection: null,
        displayDegree: 'MSc AI',
        displayInstitution: 'University A',
        displayPeriodLabel: '2023 – 2024',
        displayLocation: 'Birmingham',
        effectiveSortOrder: 2,
        lastModifiedAt: itemA.updated_at,
      },
      {
        item: itemB,
        status: classifyContentItem(itemB),
        draftRevision: revB,
        publishedRevision: revB,
        draftInspection: parseEducationRevisionPayload(revB, { itemId: itemB.id, sortOrder: 0 }),
        publishedInspection: parseEducationRevisionPayload(revB, { itemId: itemB.id, sortOrder: 0 }),
        displayDegree: 'BTech CSE',
        displayInstitution: 'Institute B',
        displayPeriodLabel: '2018 – 2022',
        displayLocation: 'Kochi',
        effectiveSortOrder: 0,
        lastModifiedAt: itemB.updated_at,
      },
    ];

    expect(sortEducationEntries(entries, 'display_order').map((e) => e.displayDegree)).toEqual([
      'BTech CSE',
      'MSc AI',
    ]);
    expect(sortEducationEntries(entries, 'degree_asc').map((e) => e.displayDegree)).toEqual([
      'BTech CSE',
      'MSc AI',
    ]);
    expect(
      filterEducationEntries(entries, { search: 'birmingham', status: 'all', visibility: 'all' }),
    ).toHaveLength(1);

    const preview = buildEducationPreviewPortfolio([
      entries[1].draftInspection!.validEducation!,
    ]);
    expect(preview.education).toHaveLength(1);
    expect(preview.education[0].degree).toBe('BTech CSE');
  });
});

describe('certificationManagement helpers', () => {
  it('validates certification payload, blocks unsafe credentialUrl, and preserves inline media + links', () => {
    const bad = buildAndValidateCertificationDraftPayload(
      {
        title: 'Security Cert',
        issuer: 'ISC2',
        issueDate: '2024-01',
        displayDate: 'January 2024',
        focus: 'AppSec',
        credentialUrl: 'javascript:alert(1)',
        draftSortOrder: '0',
        draftIsEnabled: true,
        preservedInlineMedia: null,
        preservedRevisionMediaLinks: [],
      },
      null,
    );
    expect(bad.ok).toBe(false);

    const item = makeItemRow({ content_type: 'certification' });
    const rev = makeRevRow({
      payload: {
        title: 'Azure Fundamentals',
        issuer: 'Microsoft',
        issueDate: '2023-10',
        displayDate: 'October 2023',
        focus: 'Cloud core concepts',
        credentialUrl: 'https://learn.microsoft.com/en-us/certifications',
        media: {
          id: 'media-1',
          url: '/storage/v1/object/public/portfolio-public/certs/azure.png',
          altText: 'Azure certificate badge',
        },
      },
    });

    const links = [
      {
        media_asset_id: '33333333-3333-4333-a333-333333330001',
        usage_role: 'certificate',
        sort_order: 0,
        alt_text_override: 'Azure certificate override',
      },
    ];

    const init = initializeFormFromCertificationDraft({
      item,
      draftRevision: rev,
      revisionMediaLinks: links,
    });
    expect(init.values.preservedInlineMedia?.url).toContain('portfolio-public');
    expect(init.values.preservedRevisionMediaLinks).toEqual(links);

    const rebuilt = buildAndValidateCertificationDraftPayload(
      { ...init.values, focus: 'Updated Azure cloud fundamentals' },
      item.id,
    );
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.payload.media).toEqual(init.values.preservedInlineMedia);
      expect(rebuilt.preservedMediaLinks).toEqual(links);
    }
  });

  it('never resolves staging or non-public media into safe public preview URLs', () => {
    const stagedAsset: ReadOnlyCertificateMediaSummary = {
      mediaAssetId: '33333333-3333-4333-a333-333333330002',
      usageRole: 'certificate',
      sortOrder: 0,
      altTextOverride: null,
      originalFilename: 'private-cert.png',
      mimeType: 'image/png',
      status: 'staging',
      publicObjectPath: 'certs/should-not-leak.png',
      stagingPresent: true,
      width: 1200,
      height: 800,
      defaultAltText: 'Staged cert',
      caption: null,
    };
    expect(resolveSafePublicMediaUrl(stagedAsset)).toBeNull();

    const traversalAsset: ReadOnlyCertificateMediaSummary = {
      ...stagedAsset,
      status: 'public',
      publicObjectPath: '../secret/cert.png',
    };
    expect(resolveSafePublicMediaUrl(traversalAsset)).toBeNull();

    const publicAsset: ReadOnlyCertificateMediaSummary = {
      ...stagedAsset,
      status: 'public',
      publicObjectPath: 'certs/azure-az900.png',
      stagingPresent: false,
    };
    expect(resolveSafePublicMediaUrl(publicAsset)).toBe(
      '/storage/v1/object/public/portfolio-public/certs/azure-az900.png',
    );
  });

  it('compares media counts, filters, sorts, and builds preview portfolio cleanly', () => {
    const item = makeItemRow({
      id: '11111111-1111-4111-a111-111111111050',
      content_type: 'certification',
      published_revision_id: '22222222-2222-4222-a222-222222220050',
      published_sort_order: 0,
      published_is_enabled: true,
    });
    const rev = makeRevRow({
      id: item.draft_revision_id!,
      content_item_id: item.id,
      payload: {
        title: 'AZ-900',
        issuer: 'Microsoft',
        displayDate: '2023',
        focus: 'Cloud',
      },
    });
    const diff = buildCertificationDraftVsPublishedComparison({
      item,
      draftRevision: rev,
      publishedRevision: null,
      draftMediaCount: 1,
      publishedMediaCount: 0,
    });
    expect(diff.find((r) => r.label === 'Certificate Media')?.draftValue).toContain('1 linked asset');

    const parsed = parseCertificationRevisionPayload(rev, { itemId: item.id, sortOrder: 0 });
    const entry: CmsCertificationListEntry = {
      item,
      status: classifyContentItem(item),
      draftRevision: rev,
      publishedRevision: null,
      draftInspection: parsed,
      publishedInspection: null,
      displayTitle: 'AZ-900',
      displayIssuer: 'Microsoft',
      displayDateLabel: '2023',
      displayFocus: 'Cloud',
      hasCredentialUrl: false,
      hasInlineMedia: false,
      effectiveSortOrder: 0,
      lastModifiedAt: item.updated_at,
    };

    expect(
      filterCertificationEntries([entry], { search: 'microsoft', status: 'all', visibility: 'all' }),
    ).toHaveLength(1);
    expect(sortCertificationEntries([entry], 'title_asc')).toHaveLength(1);

    const preview = buildCertificationsPreviewPortfolio([parsed.validCertification!]);
    expect(preview.certifications).toHaveLength(1);
    expect(preview.certifications[0].title).toBe('AZ-900');
  });
});
