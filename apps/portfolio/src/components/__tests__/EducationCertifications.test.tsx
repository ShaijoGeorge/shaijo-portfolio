// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createValidatedPortfolioSource, portfolioSource } from '../../lib/portfolioSource';
import type { PublishedPortfolioData } from '../../types/portfolio';
import { Navbar } from '../layout/Navbar';
import { CertificationsSection } from '../sections/CertificationsSection';
import { EducationSection } from '../sections/EducationSection';
import { DEFAULT_REGISTERED_SECTIONS } from '../sections/SectionRenderer';

async function loadFixture(): Promise<PublishedPortfolioData> {
  const data = await portfolioSource.getPublishedPortfolio();
  return structuredClone(data);
}

describe('EducationSection', () => {
  it('renders existing education record without duplicating fieldOfStudy or inventing grades/dates, across split-card and stacked variants', async () => {
    const data = await loadFixture();

    const { rerender } = render(
      <EducationSection
        data={data}
        config={{
          key: 'education',
          enabled: true,
          order: 5,
          layoutVariant: 'split-card',
        }}
      />,
    );

    const section = document.getElementById('education');
    expect(section).toBeInTheDocument();
    expect(section).toHaveAttribute('data-layout-variant', 'split-card');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Education' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Bachelor of Engineering in Computer Science & Engineering',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Dr. A. P. J. Abdul Kalam University · Indore, India'),
    ).toBeInTheDocument();
    expect(screen.getByText('2020 – 2024')).toBeInTheDocument();

    // fieldOfStudy matches text inside degree title, so no duplicate Field of study line is shown
    expect(screen.queryByText(/Field of study:/i)).not.toBeInTheDocument();
    // No invented grades or months
    expect(screen.queryByText(/cgpa|gpa|%|honors|coursework/i)).not.toBeInTheDocument();

    rerender(
      <EducationSection
        data={data}
        config={{
          key: 'education',
          enabled: true,
          order: 5,
          layoutVariant: 'stacked',
        }}
      />,
    );

    expect(document.getElementById('education')).toHaveAttribute(
      'data-layout-variant',
      'stacked',
    );
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Bachelor of Engineering in Computer Science & Engineering',
      }),
    ).toBeInTheDocument();
  });

  it('sorts entries by sortOrder, renders distinct optional fieldOfStudy and details, and handles empty collection', async () => {
    const data = await loadFixture();
    data.education = [
      {
        id: 'edu-second',
        degree: 'Higher Secondary Certificate',
        institution: 'Sample Higher Secondary School',
        fieldOfStudy: 'Mathematics & Computer Applications',
        location: 'Kochi, India',
        periodLabel: '2018 – 2020',
        details: 'Completed physics, chemistry, mathematics, and computing stream.',
        sortOrder: 1,
      },
      {
        ...data.education[0],
        sortOrder: 0,
      },
    ];

    const { rerender } = render(
      <EducationSection
        data={data}
        config={{
          key: 'education',
          enabled: true,
          order: 5,
          layoutVariant: 'split-card',
        }}
      />,
    );

    const degreeHeadings = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(degreeHeadings).toEqual([
      'Bachelor of Engineering in Computer Science & Engineering',
      'Higher Secondary Certificate',
    ]);
    expect(
      screen.getByText('Field of study: Mathematics & Computer Applications'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Completed physics, chemistry, mathematics, and computing stream.'),
    ).toBeInTheDocument();

    // Substring collision guard: short distinct fieldOfStudy inside another word must still render
    rerender(
      <EducationSection
        data={{
          ...data,
          education: [
            {
              id: 'edu-ai-distinct',
              degree: 'B.Tech in Sustainable Architecture',
              institution: 'Sample Technical Institute',
              fieldOfStudy: 'AI',
              location: 'Kochi, India',
              periodLabel: '2024 – 2026',
              sortOrder: 0,
            },
          ],
        }}
        config={{
          key: 'education',
          enabled: true,
          order: 5,
          layoutVariant: 'split-card',
        }}
      />,
    );

    expect(screen.getByText('Field of study: AI')).toBeInTheDocument();

    rerender(
      <EducationSection
        data={{ ...data, education: [] }}
        config={{
          key: 'education',
          enabled: true,
          order: 5,
          layoutVariant: 'stacked',
        }}
      />,
    );

    expect(
      screen.getByText('No published education entries available'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });
});

describe('CertificationsSection', () => {
  it('renders all seven preserved certification records sorted by sortOrder with no credential links or verification claims, across two-column and list variants', async () => {
    const data = await loadFixture();
    const expectedTitles = data.certifications.map((cert) => cert.title);
    expect(expectedTitles).toHaveLength(7);

    // Reverse array order to prove sortOrder drives rendered order
    data.certifications = [...data.certifications].reverse();

    const { rerender } = render(
      <MemoryRouter>
        <CertificationsSection
          data={data}
          config={{
            key: 'certifications',
            enabled: true,
            order: 6,
            layoutVariant: 'two-column',
          }}
        />
      </MemoryRouter>,
    );

    const section = document.getElementById('certifications');
    expect(section).toBeInTheDocument();
    expect(section).toHaveAttribute('data-layout-variant', 'two-column');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Certifications' }),
    ).toBeInTheDocument();

    const renderedTitles = within(section!)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(renderedTitles).toEqual(expectedTitles);

    for (const cert of data.certifications) {
      expect(
        screen.getByText(`${cert.issuer} · ${cert.focus}`),
      ).toBeInTheDocument();
    }
    expect(screen.getAllByText('09/2023')).toHaveLength(3);
    expect(screen.getByText('03/2025')).toBeInTheDocument();
    expect(screen.getByText('05/2022')).toBeInTheDocument();

    expect(within(section!).queryAllByRole('link')).toHaveLength(0);
    expect(within(section!).queryByText(/verified/i)).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <CertificationsSection
          data={data}
          config={{
            key: 'certifications',
            enabled: true,
            order: 6,
            layoutVariant: 'list',
          }}
        />
      </MemoryRouter>,
    );

    const listSection = document.getElementById('certifications');
    expect(listSection).toHaveAttribute('data-layout-variant', 'list');
    expect(
      within(listSection!)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(expectedTitles);
  });

  it('renders safe external credential links and optional media with image-error fallback, and handles empty certifications', async () => {
    const data = await loadFixture();
    data.certifications = [
      {
        ...data.certifications[0],
        credentialUrl: 'https://example.com/credentials/sample-cert',
        media: {
          id: 'media-cert-sample',
          url: '/assets/simplifythem.webp',
          altText: 'Sample certificate preview document',
          width: 800,
          height: 600,
          caption: 'Sample credential attachment',
        },
      },
    ];

    const { rerender } = render(
      <MemoryRouter>
        <CertificationsSection
          data={data}
          config={{
            key: 'certifications',
            enabled: true,
            order: 6,
            layoutVariant: 'two-column',
          }}
        />
      </MemoryRouter>,
    );

    const credentialLink = screen.getByRole('link', { name: /View credential/i });
    expect(credentialLink).toHaveAttribute(
      'href',
      'https://example.com/credentials/sample-cert',
    );
    expect(credentialLink).toHaveAttribute('target', '_blank');
    expect(credentialLink).toHaveAttribute('rel', 'noopener noreferrer');

    const img = screen.getByAltText('Sample certificate preview document');
    expect(img).toHaveAttribute('src', '/assets/simplifythem.webp');
    expect(screen.getByText('Sample credential attachment')).toBeInTheDocument();

    fireEvent.error(img);
    expect(screen.queryByAltText('Sample certificate preview document')).not.toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Sample certificate preview document' }),
    ).toHaveTextContent(/Certificate preview unavailable/);

    rerender(
      <MemoryRouter>
        <CertificationsSection
          data={{ ...data, certifications: [] }}
          config={{
            key: 'certifications',
            enabled: true,
            order: 6,
            layoutVariant: 'list',
          }}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByText('No published certifications available'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('rejects unsafe credential URLs through the existing validation boundary', async () => {
    const data = await loadFixture();
    const unsafePayload = {
      ...data,
      certifications: [
        {
          ...data.certifications[0],
          credentialUrl: 'javascript:alert(1)',
        },
      ],
    };

    const invalidSource = createValidatedPortfolioSource(unsafePayload);
    await expect(invalidSource.getPublishedPortfolio()).rejects.toThrowError(
      /certifications\[0\]\.credentialUrl/,
    );

    // Defense-in-depth: even if unvalidated data reached CertificationsSection, ActionLinkControl blocks unsafe URLs
    render(
      <MemoryRouter>
        <CertificationsSection
          data={unsafePayload}
          config={{
            key: 'certifications',
            enabled: true,
            order: 6,
            layoutVariant: 'two-column',
          }}
        />
      </MemoryRouter>,
    );
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('supports optional Education and Certifications links in Navbar when configured without changing default navigation', async () => {
    const data = await loadFixture();

    const { rerender } = render(
      <MemoryRouter>
        <Navbar
          siteSettings={data.siteSettings}
          profile={data.profile}
          navigation={data.navigation}
          socialLinks={data.socialLinks}
          sectionConfiguration={data.sectionConfiguration}
          registeredSections={DEFAULT_REGISTERED_SECTIONS}
        />
      </MemoryRouter>,
    );

    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(within(primaryNav).queryByRole('link', { name: 'Education' })).not.toBeInTheDocument();
    expect(within(primaryNav).queryByRole('link', { name: 'Certifications' })).not.toBeInTheDocument();

    const customNav = [
      ...data.navigation,
      {
        id: 'nav-education',
        label: 'Education',
        destinationType: 'anchor' as const,
        destination: '#education',
        openInNewTab: false,
        sortOrder: 10,
        enabled: true,
      },
      {
        id: 'nav-certifications',
        label: 'Certifications',
        destinationType: 'anchor' as const,
        destination: '#certifications',
        openInNewTab: false,
        sortOrder: 11,
        enabled: true,
      },
    ];

    rerender(
      <MemoryRouter>
        <Navbar
          siteSettings={data.siteSettings}
          profile={data.profile}
          navigation={customNav}
          socialLinks={data.socialLinks}
          sectionConfiguration={data.sectionConfiguration}
          registeredSections={DEFAULT_REGISTERED_SECTIONS}
        />
      </MemoryRouter>,
    );

    expect(within(primaryNav).getByRole('link', { name: 'Education' })).toHaveAttribute(
      'href',
      '#education',
    );
    expect(within(primaryNav).getByRole('link', { name: 'Certifications' })).toHaveAttribute(
      'href',
      '#certifications',
    );

    // Disabling education & certifications sections hides those optional nav links
    const disabledSections = {
      ...data.sectionConfiguration,
      sections: data.sectionConfiguration.sections.map((section) =>
        section.key === 'education' || section.key === 'certifications'
          ? { ...section, enabled: false }
          : section,
      ),
    };

    rerender(
      <MemoryRouter>
        <Navbar
          siteSettings={data.siteSettings}
          profile={data.profile}
          navigation={customNav}
          socialLinks={data.socialLinks}
          sectionConfiguration={disabledSections}
          registeredSections={DEFAULT_REGISTERED_SECTIONS}
        />
      </MemoryRouter>,
    );

    expect(within(primaryNav).queryByRole('link', { name: 'Education' })).not.toBeInTheDocument();
    expect(within(primaryNav).queryByRole('link', { name: 'Certifications' })).not.toBeInTheDocument();
  });
});
