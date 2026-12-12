import { describe, expect, it } from 'vitest';
import { mockPortfolioData } from '../../../apps/portfolio/src/data/mockPortfolio';
import type {
  ArticleItem,
  CertificationItem,
  EducationItem,
  ExperienceItem,
  ProjectItem,
  PublishedPortfolioData,
  SkillCategoryItem,
  SkillItem,
} from '../src/types';
import {
  getOrderedEnabledSections,
  isSafeUrl,
  PortfolioValidationError,
  validateCertificationItem,
  validateContactLink,
  validateEducationItem,
  validateExperienceItem,
  validateNavigationItem,
  validatePortfolioData,
  validateProfileContent,
  validateProjectItem,
  validateSiteSettings,
  validateSkillCategoryItem,
  validateSkillItem,
  validateSocialLink,
} from '../src/validate';

function cloneMockData(): PublishedPortfolioData {
  return structuredClone(mockPortfolioData);
}

function createSampleArticle(overrides: Partial<ArticleItem> = {}): ArticleItem {
  return {
    id: 'art-xss-safety',
    slug: 'url-sanitization-notes',
    kind: 'Technical Note',
    title: 'Handling javascript: URLs and <script> examples safely',
    publishedDisplayDate: '2026-12',
    readTime: '3 min read',
    summary: 'Explains why plain text mentioning <script> or javascript: is safe when rendered via React text nodes.',
    body: ['Never treat prose mentioning <script> or javascript: as executable HTML.'],
    codeSnippet: {
      filename: 'example.ts',
      code: 'const sample = "<script>alert(1)</script>"; // javascript: URL rejected in isSafeUrl',
    },
    sortOrder: 0,
    ...overrides,
  };
}

describe('isSafeUrl', () => {
  it('accepts https URLs without credentials and configured safe destinations', () => {
    expect(isSafeUrl('https://github.com/ShaijoGeorge')).toBe(true);
    expect(isSafeUrl('https://jo-captcha.vercel.app')).toBe(true);
    expect(isSafeUrl('https://example.com/docs/intro?tab=overview#top')).toBe(true);
    expect(isSafeUrl('#work', { allowAnchor: true })).toBe(true);
    expect(isSafeUrl('/assets/me1.webp', { allowRelative: true })).toBe(true);
    expect(isSafeUrl('/projects/simplifythem', { allowRelative: true })).toBe(true);
    expect(isSafeUrl('mailto:contact@example.com', { allowMailto: true })).toBe(true);
    expect(isSafeUrl('tel:+91-98765-43210', { allowTel: true })).toBe(true);
  });

  it('rejects https URLs containing embedded username or password credentials', () => {
    expect(isSafeUrl('https://user:pass@example.com')).toBe(false);
    expect(isSafeUrl('https://token@example.com/path')).toBe(false);
    expect(isSafeUrl('https://:pass@example.com')).toBe(false);
  });

  it('limits phone links to the explicitly enabled tel scheme', () => {
    expect(isSafeUrl('tel:+91-98765-43210')).toBe(false);
    expect(isSafeUrl('tel:+91-98765-43210', { allowTel: true })).toBe(true);
    expect(isSafeUrl('tel:alert(1)', { allowTel: true })).toBe(false);
  });

  it('rejects backslashes anywhere in relative or absolute paths', () => {
    expect(isSafeUrl('/\\evil.example.com', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets\\..\\secret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets\\me1.webp', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('https://example.com\\path')).toBe(false);
  });

  it('rejects percent-encoded path traversal, encoded slashes/backslashes, and malformed percent-encoding', () => {
    expect(isSafeUrl('/assets/%2e%2e/secret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%2E%2E/secret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%2e/secret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%252e%252e/secret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%2fsecret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets%2f..%2fsecret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%5csecret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%5C..%5Csecret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%ZZinvalid', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/%E0%A4%A', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('https://example.com/%2e%2e/secret')).toBe(false);
    expect(isSafeUrl('https://example.com/%ZZ')).toBe(false);
  });

  it('rejects unsafe schemes, protocol-relative URLs, traversal, and unpermitted mailto', () => {
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('  JaVaScRiPt:alert(1)  ')).toBe(false);
    expect(isSafeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeUrl('http://example.com')).toBe(false);
    expect(isSafeUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeUrl('//evil.example.com/script.js', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/../secret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('/assets/./secret', { allowRelative: true })).toBe(false);
    expect(isSafeUrl('mailto:user@example.com')).toBe(false);
    expect(isSafeUrl('mailto:user@example.com?subject=hi', { allowMailto: true })).toBe(false);
  });
});

describe('validatePortfolioData', () => {
  it('accepts the untouched mockPortfolioData snapshot', () => {
    const validated = validatePortfolioData(cloneMockData());
    expect(validated.schemaVersion).toBe(1);
    expect(validated.projects).toHaveLength(6);
    expect(validated.certifications).toHaveLength(7);
    expect(validated.articles).toEqual([]);
    expect(validated.experience.map((e) => e.periodLabel)).toEqual([
      'September 2024 – October 2026',
    ]);
  });

  it('allows legitimate plain text and code snippets mentioning javascript: or <script>', () => {
    const data = cloneMockData();
    data.profile.subheadline = 'Validates URLs and rejects javascript: or <script> links in prose.';
    data.projects[0].caseStudy.solution = 'Documents why <script> strings in React text remain inert.';
    data.articles = [createSampleArticle()];

    const validated = validatePortfolioData(data);
    expect(validated.articles).toHaveLength(1);
    expect(validated.articles[0].codeSnippet?.code).toContain('<script>');
  });

  it('orders enabled sections and omits disabled sections such as writing', () => {
    const enabled = getOrderedEnabledSections(mockPortfolioData.sectionConfiguration);
    expect(enabled.some((section) => section.key === 'writing')).toBe(false);
    expect(enabled.map((section) => section.key)).toEqual([
      'hero',
      'projects',
      'experience',
      'about',
      'skills',
      'education',
      'certifications',
      'contact',
    ]);
  });

  it('rejects missing required fields and invalid optional fields when provided', () => {
    const missingName = cloneMockData();
    missingName.profile.displayName = '   ';
    expect(() => validatePortfolioData(missingName)).toThrowError(PortfolioValidationError);

    const missingAlt = cloneMockData();
    if (missingAlt.profile.portrait) {
      missingAlt.profile.portrait.altText = '';
    }
    expect(() => validatePortfolioData(missingAlt)).toThrowError(/portrait\.altText/);

    const blankRole = cloneMockData();
    blankRole.projects[0].role = '   ';
    expect(() => validatePortfolioData(blankRole)).toThrowError(/projects\[0\]\.role/);

    const blankCaption = cloneMockData();
    if (blankCaption.profile.portrait) {
      blankCaption.profile.portrait.caption = '';
    }
    expect(() => validatePortfolioData(blankCaption)).toThrowError(/portrait\.caption/);

    const blankAvailability = cloneMockData();
    blankAvailability.profile.availabilityLabel = '';
    expect(() => validatePortfolioData(blankAvailability)).toThrowError(/availabilityLabel/);
  });

  it('validates profile.heroCtas nested fields', () => {
    const badVariant = cloneMockData();
    (badVariant.profile.heroCtas[0] as unknown as { variant: string }).variant = 'tertiary';
    expect(() => validatePortfolioData(badVariant)).toThrowError(/heroCtas\[0\]\.variant/);

    const badEnabled = cloneMockData();
    (badEnabled.profile.heroCtas[0] as unknown as { enabled: string }).enabled = 'yes';
    expect(() => validatePortfolioData(badEnabled)).toThrowError(/heroCtas\[0\]\.enabled/);

    const badOpenInNewTab = cloneMockData();
    (badOpenInNewTab.profile.heroCtas[0] as unknown as { openInNewTab: string }).openInNewTab = 'true';
    expect(() => validatePortfolioData(badOpenInNewTab)).toThrowError(/heroCtas\[0\]\.openInNewTab/);
  });

  it('validates projects[].seo and seo.socialImage', () => {
    const badSeoTitle = cloneMockData();
    badSeoTitle.projects[0].seo = { title: '   ' };
    expect(() => validatePortfolioData(badSeoTitle)).toThrowError(/projects\[0\]\.seo\.title/);

    const badSeoImage = cloneMockData();
    badSeoImage.projects[0].seo = {
      socialImage: {
        id: 'seo-img',
        url: '/assets/%2e%2e/secret.png',
        altText: 'Preview',
      },
    };
    expect(() => validatePortfolioData(badSeoImage)).toThrowError(/projects\[0\]\.seo\.socialImage\.url/);
  });

  it('validates articles nested fields including kind, dates, readTime, summary, body, codeSnippet, externalUrl, and sortOrder', () => {
    const badKind = cloneMockData();
    badKind.articles = [createSampleArticle({ kind: 'Tweet' as ArticleItem['kind'] })];
    expect(() => validatePortfolioData(badKind)).toThrowError(/articles\[0\]\.kind/);

    const badSummary = cloneMockData();
    badSummary.articles = [createSampleArticle({ summary: '' })];
    expect(() => validatePortfolioData(badSummary)).toThrowError(/articles\[0\]\.summary/);

    const badBody = cloneMockData();
    badBody.articles = [createSampleArticle({ body: [] })];
    expect(() => validatePortfolioData(badBody)).toThrowError(/articles\[0\]\.body/);

    const badSnippet = cloneMockData();
    badSnippet.articles = [createSampleArticle({ codeSnippet: { filename: '', code: 'const x = 1;' } })];
    expect(() => validatePortfolioData(badSnippet)).toThrowError(/articles\[0\]\.codeSnippet\.filename/);

    const badExtUrl = cloneMockData();
    badExtUrl.articles = [createSampleArticle({ externalUrl: 'https://user:pass@medium.com/post' })];
    expect(() => validatePortfolioData(badExtUrl)).toThrowError(/articles\[0\]\.externalUrl/);

    const badSort = cloneMockData();
    badSort.articles = [createSampleArticle({ sortOrder: -1 })];
    expect(() => validatePortfolioData(badSort)).toThrowError(/articles\[0\]\.sortOrder/);
  });

  it('validates certifications[].issueDate and education[] startDate/endDate', () => {
    const badCertDate = cloneMockData();
    badCertDate.certifications[0].issueDate = '03/2025';
    expect(() => validatePortfolioData(badCertDate)).toThrowError(/certifications\[0\]\.issueDate/);

    const badEduDate = cloneMockData();
    badEduDate.education[0].startDate = '2020';
    expect(() => validatePortfolioData(badEduDate)).toThrowError(/education\[0\]\.startDate/);

    const badEduEndDate = cloneMockData();
    badEduEndDate.education[0].endDate = '2024-13';
    expect(() => validatePortfolioData(badEduEndDate)).toThrowError(/education\[0\]\.endDate/);
  });

  it('validates optional fields across experience, skills, and education', () => {
    const badEmploymentType = cloneMockData();
    badEmploymentType.experience[0].employmentType = ' ';
    expect(() => validatePortfolioData(badEmploymentType)).toThrowError(/experience\[0\]\.employmentType/);

    const badProficiency = cloneMockData();
    badProficiency.skillCategories[0].skills[0].proficiencyLabel = '';
    expect(() => validatePortfolioData(badProficiency)).toThrowError(/proficiencyLabel/);

    const badEduDetails = cloneMockData();
    badEduDetails.education[0].details = '   ';
    expect(() => validatePortfolioData(badEduDetails)).toThrowError(/education\[0\]\.details/);
  });

  it('rejects duplicate IDs, duplicate slugs, and invalid sortOrder values across collections', () => {
    const dupNavId = cloneMockData();
    dupNavId.navigation[1].id = dupNavId.navigation[0].id;
    expect(() => validatePortfolioData(dupNavId)).toThrowError(/navigation\[1\]\.id.*duplicated/);

    const dupExpId = cloneMockData();
    dupExpId.experience = [
      dupExpId.experience[0],
      { ...dupExpId.experience[0], sortOrder: 1 },
    ];
    expect(() => validatePortfolioData(dupExpId)).toThrowError(/experience\[1\]\.id.*duplicated/);

    const dupSkillId = cloneMockData();
    dupSkillId.skillCategories[1].skills[0].id = dupSkillId.skillCategories[0].skills[0].id;
    expect(() => validatePortfolioData(dupSkillId)).toThrowError(/skills\[0\]\.id.*duplicated/);

    const dupCertId = cloneMockData();
    dupCertId.certifications[1].id = dupCertId.certifications[0].id;
    expect(() => validatePortfolioData(dupCertId)).toThrowError(/certifications\[1\]\.id.*duplicated/);

    const dupSlug = cloneMockData();
    dupSlug.projects[1].slug = dupSlug.projects[0].slug;
    expect(() => validatePortfolioData(dupSlug)).toThrowError(/slug.*duplicated/);

    const invalidSlug = cloneMockData();
    invalidSlug.projects[0].slug = 'Invalid Slug!';
    expect(() => validatePortfolioData(invalidSlug)).toThrowError(/lowercase hyphenated slug/);

    const negativeSort = cloneMockData();
    negativeSort.projects[0].sortOrder = -1;
    expect(() => validatePortfolioData(negativeSort)).toThrowError(/projects\[0\]\.sortOrder.*non-negative integer/);

    const floatSort = cloneMockData();
    floatSort.certifications[0].sortOrder = 1.5;
    expect(() => validatePortfolioData(floatSort)).toThrowError(/certifications\[0\]\.sortOrder.*non-negative integer/);

    const nanSort = cloneMockData();
    nanSort.navigation[0].sortOrder = Number.NaN;
    expect(() => validatePortfolioData(nanSort)).toThrowError(/navigation\[0\]\.sortOrder.*non-negative integer/);
  });

  it('rejects unsafe URLs across projects, navigation, and social links', () => {
    const badProjectUrl = cloneMockData();
    badProjectUrl.projects[0].repositoryUrl = 'javascript:alert(1)';
    expect(() => validatePortfolioData(badProjectUrl)).toThrowError(/repositoryUrl/);

    const credentialUrl = cloneMockData();
    credentialUrl.projects[0].liveUrl = 'https://user:pass@example.com';
    expect(() => validatePortfolioData(credentialUrl)).toThrowError(/liveUrl/);

    const protocolRelative = cloneMockData();
    protocolRelative.socialLinks[0].url = '//attacker.example.com';
    expect(() => validatePortfolioData(protocolRelative)).toThrowError(/socialLinks\[0\]\.url/);

    const badNav = cloneMockData();
    badNav.navigation[0].destination = 'javascript:void(0)';
    expect(() => validatePortfolioData(badNav)).toThrowError(/navigation\[0\]\.destination/);
  });

  it('rejects invalid section keys, duplicate section keys, empty sections, and unsupported layout variants', () => {
    const emptySections = cloneMockData();
    emptySections.sectionConfiguration.sections = [];
    expect(() => validatePortfolioData(emptySections)).toThrowError(/non-empty array/);

    const dupSection = cloneMockData();
    dupSection.sectionConfiguration.sections.push({ ...dupSection.sectionConfiguration.sections[0] });
    expect(() => validatePortfolioData(dupSection)).toThrowError(/is duplicated/);

    const badKey = cloneMockData();
    (badKey.sectionConfiguration.sections[0] as unknown as { key: string }).key = 'unknown-section';
    expect(() => validatePortfolioData(badKey)).toThrowError(/allowlisted section key/);

    const badVariant = cloneMockData();
    (badVariant.sectionConfiguration.sections[0] as unknown as { layoutVariant: string }).layoutVariant =
      'arbitrary-grid';
    expect(() => validatePortfolioData(badVariant)).toThrowError(/is not supported/);

    const badSectionOrder = cloneMockData();
    badSectionOrder.sectionConfiguration.sections[0].order = -2;
    expect(() => validatePortfolioData(badSectionOrder)).toThrowError(/sections\[0\]\.order/);

    const badDiagram = cloneMockData();
    (badDiagram.projects[2] as unknown as { diagramKey: string }).diagramKey = 'arbitrary-svg';
    expect(() => validatePortfolioData(badDiagram)).toThrowError(/diagramKey/);
  });

  it('rejects invalid theme tokens and unsupported presets', () => {
    const badHex = cloneMockData();
    badHex.sectionConfiguration.theme.tokens.accent = 'blue';
    expect(() => validatePortfolioData(badHex)).toThrowError(/6-digit hex color/);

    const badPreset = cloneMockData();
    (badPreset.sectionConfiguration.theme as unknown as { preset: string }).preset = 'neon-cyber';
    expect(() => validatePortfolioData(badPreset)).toThrowError(/preset/);
  });

  it('accepts theme tokens without textInverse for backward compatibility', () => {
    const legacyConfig = cloneMockData();
    delete legacyConfig.sectionConfiguration.theme.tokens.textInverse;
    expect(() => validatePortfolioData(legacyConfig)).not.toThrow();
  });

  it('rejects unknown and CMS-internal properties at root and nested levels', () => {
    for (const key of [
      'internalNotes',
      'owner_id',
      'published_revision_id',
      'auditEvents',
      'draft_revision_id',
      'staging_object_path',
    ]) {
      const rootBad = cloneMockData() as unknown as Record<string, unknown>;
      rootBad[key] = 'secret';
      expect(() => validatePortfolioData(rootBad)).toThrowError(
        new RegExp(`portfolio\\.${key} is not an allowed public property`),
      );
    }

    const nestedBad = cloneMockData();
    (nestedBad.projects[0] as unknown as Record<string, unknown>).published_revision_id = 'rev-99';
    expect(() => validatePortfolioData(nestedBad)).toThrowError(
      /projects\[0\]\.published_revision_id is not an allowed public property/,
    );

    const mediaBad = cloneMockData();
    (mediaBad.profile.portrait as unknown as Record<string, unknown>).staging_object_path = 'private/p.png';
    expect(() => validatePortfolioData(mediaBad)).toThrowError(
      /profile\.portrait\.staging_object_path is not an allowed public property/,
    );
  });

  it('rejects inconsistent current employment end dates', () => {
    const badExp = cloneMockData();
    badExp.experience[0].isCurrent = true;
    badExp.experience[0].endDate = '2026-10';
    expect(() => validatePortfolioData(badExp)).toThrowError(/endDate must be omitted/);
  });

  it('validates optional slugRedirects cleanly and rejects invalid, self, or duplicate old slugs', () => {
    const validWithRedirects = cloneMockData();
    validWithRedirects.slugRedirects = [
      { oldSlug: 'legacy-simplifythem', newSlug: 'simplifythem' },
      { oldSlug: 'legacy-ezquela', newSlug: 'ezquela' },
    ];
    expect(validatePortfolioData(validWithRedirects).slugRedirects).toEqual([
      { oldSlug: 'legacy-simplifythem', newSlug: 'simplifythem' },
      { oldSlug: 'legacy-ezquela', newSlug: 'ezquela' },
    ]);

    const invalidType = cloneMockData() as unknown as Record<string, unknown>;
    invalidType.slugRedirects = 'not-an-array';
    expect(() => validatePortfolioData(invalidType)).toThrowError(/slugRedirects must be an array/);

    const extraKey = cloneMockData();
    extraKey.slugRedirects = [
      { oldSlug: 'a-old', newSlug: 'a-new', secret: 'nope' } as unknown as {
        oldSlug: string;
        newSlug: string;
      },
    ];
    expect(() => validatePortfolioData(extraKey)).toThrowError(
      /slugRedirects\[0\]\.secret is not an allowed public property/,
    );

    const emptyOldSlug = cloneMockData();
    emptyOldSlug.slugRedirects = [{ oldSlug: '   ', newSlug: 'simplifythem' }];
    expect(() => validatePortfolioData(emptyOldSlug)).toThrowError(/slugRedirects\[0\]\.oldSlug/);

    const invalidNewSlug = cloneMockData();
    invalidNewSlug.slugRedirects = [{ oldSlug: 'legacy-proj', newSlug: 'Bad Slug!' }];
    expect(() => validatePortfolioData(invalidNewSlug)).toThrowError(/slugRedirects\[0\]\.newSlug/);

    const selfRedirect = cloneMockData();
    selfRedirect.slugRedirects = [{ oldSlug: 'same-slug', newSlug: 'same-slug' }];
    expect(() => validatePortfolioData(selfRedirect)).toThrowError(/cannot redirect slug "same-slug" to itself/);

    const duplicateOld = cloneMockData();
    duplicateOld.slugRedirects = [
      { oldSlug: 'dup-old', newSlug: 'target-one' },
      { oldSlug: 'dup-old', newSlug: 'target-two' },
    ];
    expect(() => validatePortfolioData(duplicateOld)).toThrowError(/slugRedirects\[1\]\.oldSlug "dup-old" is duplicated/);
  });
});

describe('validateProjectItem', () => {
  it('validates a standalone project record using canonical validator rules', () => {
    const validProject: ProjectItem = structuredClone(mockPortfolioData.projects[0]);
    expect(validateProjectItem(validProject)).toEqual(validProject);

    const invalidProject = structuredClone(validProject) as unknown as Record<string, unknown>;
    invalidProject.slug = 'Invalid Slug';
    invalidProject.extraKey = 'nope';
    expect(() => validateProjectItem(invalidProject)).toThrowError(PortfolioValidationError);
  });
});

describe('validateExperienceItem', () => {
  it('validates a standalone experience record and rejects current-role endDate or extra keys', () => {
    const validExp: ExperienceItem = structuredClone(mockPortfolioData.experience[0]);
    expect(validateExperienceItem(validExp)).toEqual(validExp);

    const badCurrent = {
      ...structuredClone(validExp),
      isCurrent: true,
      endDate: '2026-10',
    };
    expect(() => validateExperienceItem(badCurrent)).toThrowError(/endDate must be omitted/i);

    const extraKeyExp = {
      ...structuredClone(validExp),
      secretSalary: '100',
    };
    expect(() => validateExperienceItem(extraKeyExp)).toThrowError(PortfolioValidationError);
  });
});

describe('validateSkillItem & validateSkillCategoryItem', () => {
  it('validates individual SkillItem and SkillCategoryItem records strictly', () => {
    const validSkill: SkillItem = structuredClone(mockPortfolioData.skillCategories[0].skills[0]);
    expect(validateSkillItem(validSkill)).toEqual(validSkill);

    expect(() =>
      validateSkillItem({
        ...validSkill,
        proficiencyLabel: '   ',
      }),
    ).toThrowError(/proficiencyLabel/);

    expect(() =>
      validateSkillItem({
        ...validSkill,
        extraField: 'nope',
      }),
    ).toThrowError(/extraField/);

    const validCategory: SkillCategoryItem = structuredClone(mockPortfolioData.skillCategories[0]);
    expect(validateSkillCategoryItem(validCategory)).toEqual(validCategory);

    expect(() =>
      validateSkillCategoryItem({
        ...validCategory,
        skills: [],
      }),
    ).toThrowError(/skills must be non-empty/);

    expect(() =>
      validateSkillCategoryItem({
        ...validCategory,
        draftSkillIds: ['x'],
      }),
    ).toThrowError(/draftSkillIds/);
  });
});

describe('validateEducationItem & validateCertificationItem', () => {
  it('validates standalone EducationItem and CertificationItem records strictly', () => {
    const validEdu: EducationItem = structuredClone(mockPortfolioData.education[0]);
    expect(validateEducationItem(validEdu)).toEqual(validEdu);

    expect(() =>
      validateEducationItem({
        ...validEdu,
        startDate: '2020',
      }),
    ).toThrowError(/startDate/);

    expect(() =>
      validateEducationItem({
        ...validEdu,
        gpa: '9.0',
      }),
    ).toThrowError(/gpa is not an allowed public property/);

    const validCert: CertificationItem = structuredClone(mockPortfolioData.certifications[0]);
    expect(validateCertificationItem(validCert)).toEqual(validCert);

    expect(() =>
      validateCertificationItem({
        ...validCert,
        credentialUrl: 'javascript:alert(1)',
      }),
    ).toThrowError(/credentialUrl/);

    expect(() =>
      validateCertificationItem({
        ...validCert,
        media: {
          id: 'media-cert-1',
          url: '/storage/v1/object/public/portfolio-public/certs/cert.webp',
          altText: 'Verified certificate preview',
        },
      }),
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// M8.4: Individual validators for profile, site_settings, navigation_item,
// social_link, and contact_link
// ---------------------------------------------------------------------------

describe('validateProfileContent', () => {
  it('accepts a complete valid profile payload', () => {
    const valid = {
      displayName: 'Shaijo George',
      professionalTitle: 'Software Engineer',
      headline: 'Full-Stack & Systems',
      subheadline: 'Deterministic architectures',
      resumeSummary: 'Building distributed systems.',
      aboutHeading: 'About me',
      aboutParagraphs: ['I build reliable, well-tested systems.'],
      focusAreas: [{ id: 'fa-1', area: 'Backend', detail: 'Distributed state machines' }],
      locationLabel: 'Kochi, India',
      cvAsset: { id: 'cv-1', label: 'CV', generatedFallback: true },
      heroCtas: [
        {
          id: 'cta-1',
          label: 'Projects',
          destinationType: 'anchor',
          destination: '#projects',
          variant: 'primary',
          enabled: true,
        },
      ],
    };
    expect(() => validateProfileContent(valid)).not.toThrow();
  });

  it('rejects missing required text fields', () => {
    expect(() => validateProfileContent({ displayName: '', professionalTitle: 'Eng' })).toThrowError(PortfolioValidationError);
  });

  it('rejects an unsafe heroCta destination', () => {
    const payload = {
      displayName: 'Shaijo George',
      professionalTitle: 'Software Engineer',
      headline: 'Full-Stack',
      subheadline: 'Systems',
      resumeSummary: 'Summary',
      aboutHeading: 'About',
      aboutParagraphs: ['Para'],
      focusAreas: [],
      locationLabel: 'Kochi',
      cvAsset: { id: 'cv-1', label: 'CV', generatedFallback: true },
      heroCtas: [
        {
          id: 'cta-1',
          label: 'Evil',
          destinationType: 'external',
          destination: 'javascript:alert(1)',
          variant: 'primary',
          enabled: true,
        },
      ],
    };
    expect(() => validateProfileContent(payload)).toThrowError(/destination/);
  });

  it('rejects an unexpected extra key in the payload', () => {
    const payload = {
      displayName: 'Shaijo',
      professionalTitle: 'Eng',
      headline: 'H',
      subheadline: 'S',
      resumeSummary: 'R',
      aboutHeading: 'A',
      aboutParagraphs: ['P'],
      focusAreas: [],
      locationLabel: 'L',
      cvAsset: { id: 'c', label: 'CV', generatedFallback: false },
      heroCtas: [],
      internalNotes: 'secret',
    };
    expect(() => validateProfileContent(payload)).toThrowError(/internalNotes is not an allowed/);
  });
});

describe('validateSiteSettings', () => {
  it('accepts a complete valid site settings payload', () => {
    const valid = {
      siteName: 'Shaijo George',
      defaultSeoTitle: 'Shaijo George – Software Engineer',
      defaultSeoDescription: 'Portfolio of a software engineer.',
      canonicalBaseUrl: 'https://shaijogeorge.com',
      footerTagline: 'Built cleanly.',
      copyrightOwner: 'Shaijo George',
    };
    expect(() => validateSiteSettings(valid)).not.toThrow();
  });

  it('rejects an unsafe canonicalBaseUrl', () => {
    expect(() =>
      validateSiteSettings({
        siteName: 'Site',
        defaultSeoTitle: 'Title',
        defaultSeoDescription: 'Desc',
        canonicalBaseUrl: 'javascript:alert(1)',
        footerTagline: 'Footer',
        copyrightOwner: 'Owner',
      }),
    ).toThrowError(/canonicalBaseUrl/);
  });

  it('rejects empty required string fields', () => {
    expect(() =>
      validateSiteSettings({
        siteName: '',
        defaultSeoTitle: 'Title',
        defaultSeoDescription: 'Desc',
        footerTagline: 'Footer',
        copyrightOwner: 'Owner',
      }),
    ).toThrowError(/siteName is required/);
  });

  it('rejects unexpected extra keys', () => {
    expect(() =>
      validateSiteSettings({
        siteName: 'Site',
        defaultSeoTitle: 'Title',
        defaultSeoDescription: 'Desc',
        footerTagline: 'Footer',
        copyrightOwner: 'Owner',
        secretApiKey: 'hidden',
      }),
    ).toThrowError(/secretApiKey is not an allowed/);
  });
});

describe('validateNavigationItem', () => {
  it('accepts valid anchor, internal, and external destinations', () => {
    const base = { id: 'nav-1', openInNewTab: false, sortOrder: 0, enabled: true };
    expect(() => validateNavigationItem({ ...base, label: 'Projects', destinationType: 'anchor', destination: '#projects' })).not.toThrow();
    expect(() => validateNavigationItem({ ...base, label: 'Blog', destinationType: 'internal', destination: '/blog' })).not.toThrow();
    expect(() => validateNavigationItem({ ...base, label: 'GitHub', destinationType: 'external', destination: 'https://github.com' })).not.toThrow();
  });

  it('rejects an unsafe external destination', () => {
    expect(() =>
      validateNavigationItem({ id: 'nav-1', label: 'Evil', destinationType: 'external', destination: 'javascript:alert(1)', openInNewTab: false, sortOrder: 0, enabled: true }),
    ).toThrowError(/destination/);
  });

  it('rejects mailto: destination (not permitted for navigation_item)', () => {
    expect(() =>
      validateNavigationItem({ id: 'nav-1', label: 'Email', destinationType: 'external', destination: 'mailto:test@example.com', openInNewTab: false, sortOrder: 0, enabled: true }),
    ).toThrowError(/destination/);
  });

  it('rejects a negative sortOrder', () => {
    expect(() =>
      validateNavigationItem({ id: 'nav-1', label: 'X', destinationType: 'anchor', destination: '#x', openInNewTab: false, sortOrder: -1, enabled: true }),
    ).toThrowError(/sortOrder/);
  });

  it('rejects an unexpected extra key', () => {
    expect(() =>
      validateNavigationItem({ id: 'nav-1', label: 'X', destinationType: 'anchor', destination: '#x', openInNewTab: false, sortOrder: 0, enabled: true, internalTag: 'cms' }),
    ).toThrowError(/internalTag is not an allowed/);
  });
});

describe('validateSocialLink', () => {
  it('accepts a valid HTTPS social link', () => {
    expect(() =>
      validateSocialLink({ id: 'sl-1', label: 'GitHub', platform: 'GitHub', url: 'https://github.com/shaijo', iconKey: 'github', sortOrder: 0, enabled: true }),
    ).not.toThrow();
  });

  it('rejects mailto: (not permitted for social_link)', () => {
    expect(() =>
      validateSocialLink({ id: 'sl-1', label: 'Email', platform: 'Email', url: 'mailto:test@example.com', iconKey: 'mail', sortOrder: 0, enabled: true }),
    ).toThrowError(/url.*unsafe or invalid/);
  });

  it('rejects tel: (not permitted for social_link)', () => {
    expect(() =>
      validateSocialLink({ id: 'sl-1', label: 'Phone', platform: 'Phone', url: 'tel:+919876543210', iconKey: 'globe', sortOrder: 0, enabled: true }),
    ).toThrowError(/url.*unsafe or invalid/);
  });

  it('rejects an unlisted iconKey', () => {
    expect(() =>
      validateSocialLink({ id: 'sl-1', label: 'X', platform: 'X', url: 'https://x.com', iconKey: 'x-logo', sortOrder: 0, enabled: true }),
    ).toThrowError(/iconKey.*not allowlisted/);
  });

  it('rejects an empty platform', () => {
    expect(() =>
      validateSocialLink({ id: 'sl-1', label: 'X', platform: '', url: 'https://x.com', iconKey: 'globe', sortOrder: 0, enabled: true }),
    ).toThrowError(/platform is required/);
  });
});

describe('validateContactLink', () => {
  it('accepts valid mailto:, tel:, and HTTPS contact links', () => {
    expect(() =>
      validateContactLink({ id: 'cl-1', label: 'Email', platform: 'Email', url: 'mailto:shaijo@example.com', iconKey: 'mail', sortOrder: 0, enabled: true }),
    ).not.toThrow();

    expect(() =>
      validateContactLink({ id: 'cl-2', label: 'Phone', platform: 'Phone', url: 'tel:+91-98765-43210', iconKey: 'globe', sortOrder: 1, enabled: true }),
    ).not.toThrow();

    expect(() =>
      validateContactLink({ id: 'cl-3', label: 'LinkedIn', platform: 'LinkedIn', url: 'https://linkedin.com/in/shaijo', iconKey: 'linkedin', sortOrder: 2, enabled: true }),
    ).not.toThrow();
  });

  it('rejects javascript: even in contact_link', () => {
    expect(() =>
      validateContactLink({ id: 'cl-1', label: 'Evil', platform: 'Evil', url: 'javascript:alert(1)', iconKey: 'mail', sortOrder: 0, enabled: true }),
    ).toThrowError(/url.*unsafe or invalid/);
  });

  it('rejects a malformed tel: payload (XSS attempt)', () => {
    expect(() =>
      validateContactLink({ id: 'cl-1', label: 'Bad', platform: 'Bad', url: 'tel:alert(1)', iconKey: 'globe', sortOrder: 0, enabled: true }),
    ).toThrowError(/url.*unsafe or invalid/);
  });

  it('rejects a non-boolean enabled field', () => {
    expect(() =>
      validateContactLink({ id: 'cl-1', label: 'Email', platform: 'Email', url: 'mailto:x@example.com', iconKey: 'mail', sortOrder: 0, enabled: 'true' }),
    ).toThrowError(/enabled must be boolean/);
  });
});
