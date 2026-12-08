// @vitest-environment jsdom
import '../../test/setupDom';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { portfolioSource } from '../../lib/portfolioSource';
import type { PublishedPortfolioData, SectionKey } from '../../types/portfolio';
import { ContactSection } from '../sections/ContactSection';
import { HeroSection } from '../sections/HeroSection';
import {
  DEFAULT_REGISTERED_SECTIONS,
  SectionRenderer,
} from '../sections/SectionRenderer';

async function loadFixture(): Promise<PublishedPortfolioData> {
  const data = await portfolioSource.getPublishedPortfolio();
  return structuredClone(data);
}

describe('SectionRenderer, HeroSection, and ContactSection', () => {
  it('renders HeroSection split and centered variants, focus areas, single h1, and optional portrait', async () => {
    const data = await loadFixture();

    const { rerender } = render(
      <MemoryRouter>
        <HeroSection
          data={data}
          config={{ key: 'hero', enabled: true, order: 0, layoutVariant: 'split' }}
          registeredSections={DEFAULT_REGISTERED_SECTIONS}
        />
      </MemoryRouter>,
    );

    const heroSection = document.getElementById('top');
    expect(heroSection).toHaveAttribute('data-layout-variant', 'split');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(data.profile.headline);
    expect(screen.getByText(data.profile.subheadline)).toBeInTheDocument();
    expect(screen.getByAltText(data.profile.portrait!.altText)).toHaveAttribute(
      'src',
      '/assets/me1.webp',
    );
    for (const focus of data.profile.focusAreas) {
      expect(screen.getByRole('heading', { level: 3, name: focus.area })).toBeInTheDocument();
    }

    // #work CTA is shown when projects section is registered and enabled
    expect(
      screen.getByRole('link', { name: 'Explore case studies' }),
    ).toHaveAttribute('href', '#work');

    // Centered variant with missing portrait & unregistered projects CTA
    const withoutPortrait: PublishedPortfolioData = {
      ...data,
      profile: {
        ...data.profile,
        portrait: undefined,
      },
    };
    const withoutProjectsRegistered = new Set<SectionKey>(['hero', 'contact']);

    rerender(
      <MemoryRouter>
        <HeroSection
          data={withoutPortrait}
          config={{ key: 'hero', enabled: true, order: 0, layoutVariant: 'centered' }}
          registeredSections={withoutProjectsRegistered}
        />
      </MemoryRouter>,
    );

    expect(document.getElementById('top')).toHaveAttribute(
      'data-layout-variant',
      'centered',
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Explore case studies' }),
    ).not.toBeInTheDocument();
  });

  it('orders enabled sections, skips unregistered sections, and never renders disabled sections', async () => {
    const data = await loadFixture();

    const { container, rerender } = render(
      <MemoryRouter>
        <SectionRenderer data={data} />
      </MemoryRouter>,
    );

    const topLevelSections = Array.from(
      container.querySelectorAll(':scope > section'),
    );
    expect(topLevelSections.map((s) => s.id)).toEqual([
      'top',
      'work',
      'experience',
      'about',
      'skills',
      'education',
      'certifications',
      'contact',
    ]);
    expect(document.getElementById('about')).toHaveAttribute(
      'data-layout-variant',
      'editorial',
    );
    expect(document.getElementById('education')).toHaveAttribute(
      'data-layout-variant',
      'split-card',
    );
    expect(document.getElementById('certifications')).toHaveAttribute(
      'data-layout-variant',
      'two-column',
    );
    expect(document.getElementById('writing')).not.toBeInTheDocument();

    // Disable about & certifications, swap skills/experience/education/contact order, and enable writing (still unregistered)
    const reordered: PublishedPortfolioData = {
      ...data,
      sectionConfiguration: {
        ...data.sectionConfiguration,
        sections: data.sectionConfiguration.sections.map((entry) => {
          if (entry.key === 'contact') {
            return { ...entry, order: 0 };
          }
          if (entry.key === 'hero') {
            return { ...entry, order: 9 };
          }
          if (entry.key === 'about' || entry.key === 'certifications') {
            return { ...entry, enabled: false };
          }
          if (entry.key === 'skills') {
            return { ...entry, order: 2 };
          }
          if (entry.key === 'education') {
            return { ...entry, order: 3 };
          }
          if (entry.key === 'experience') {
            return { ...entry, order: 4 };
          }
          if (entry.key === 'writing') {
            return { ...entry, enabled: true };
          }
          return entry;
        }),
      },
    };

    rerender(
      <MemoryRouter>
        <SectionRenderer data={reordered} />
      </MemoryRouter>,
    );

    const sectionsReordered = Array.from(
      container.querySelectorAll(':scope > section'),
    );
    expect(sectionsReordered.map((s) => s.id)).toEqual([
      'contact',
      'work',
      'skills',
      'education',
      'experience',
      'top',
    ]);
    expect(document.getElementById('about')).not.toBeInTheDocument();
    expect(document.getElementById('certifications')).not.toBeInTheDocument();
    expect(document.getElementById('writing')).not.toBeInTheDocument();

    // Disabling education also omits #education
    const withoutEducation: PublishedPortfolioData = {
      ...reordered,
      sectionConfiguration: {
        ...reordered.sectionConfiguration,
        sections: reordered.sectionConfiguration.sections.map((entry) =>
          entry.key === 'education' ? { ...entry, enabled: false } : entry,
        ),
      },
    };

    rerender(
      <MemoryRouter>
        <SectionRenderer data={withoutEducation} />
      </MemoryRouter>,
    );

    expect(document.getElementById('education')).not.toBeInTheDocument();
    expect(document.getElementById('certifications')).not.toBeInTheDocument();
    expect(document.getElementById('writing')).not.toBeInTheDocument();
  });

  it('renders ContactSection with #contact anchor, approved links only, and zero forms/emails', async () => {
    const data = await loadFixture();

    const { container } = render(
      <MemoryRouter>
        <ContactSection
          data={data}
          config={{ key: 'contact', enabled: true, order: 8, layoutVariant: 'direct-links' }}
        />
      </MemoryRouter>,
    );

    const section = document.getElementById('contact');
    expect(section).toBeInTheDocument();
    expect(section).toHaveAttribute('data-layout-variant', 'direct-links');
    expect(container.querySelector('form')).not.toBeInTheDocument();
    expect(container.querySelector('input')).not.toBeInTheDocument();

    const contactNav = within(section!).getByRole('navigation', {
      name: 'Direct contact links',
    });
    const links = within(contactNav).getAllByRole('link');
    expect(links).toHaveLength(3);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://github.com/ShaijoGeorge',
      'https://www.linkedin.com/in/shaijogeorge',
      'https://medium.com/@shaijokuttikkatt',
    ]);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link.getAttribute('href')).not.toMatch(/^mailto:/i);
    }
  });
});
