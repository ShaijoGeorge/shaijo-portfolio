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

    // #work CTA is hidden because projects section is not registered yet
    expect(
      screen.queryByRole('link', { name: 'Explore case studies' }),
    ).not.toBeInTheDocument();

    // Centered variant with missing portrait & registered projects CTA
    const withoutPortrait: PublishedPortfolioData = {
      ...data,
      profile: {
        ...data.profile,
        portrait: undefined,
      },
    };
    const withProjectsRegistered = new Set<SectionKey>([
      ...DEFAULT_REGISTERED_SECTIONS,
      'projects',
    ]);

    rerender(
      <MemoryRouter>
        <HeroSection
          data={withoutPortrait}
          config={{ key: 'hero', enabled: true, order: 0, layoutVariant: 'centered' }}
          registeredSections={withProjectsRegistered}
        />
      </MemoryRouter>,
    );

    expect(document.getElementById('top')).toHaveAttribute(
      'data-layout-variant',
      'centered',
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Explore case studies' }),
    ).toHaveAttribute('href', '#work');
  });

  it('orders enabled sections, skips unregistered sections, and never renders disabled writing', async () => {
    const data = await loadFixture();

    const { container, rerender } = render(
      <MemoryRouter>
        <SectionRenderer data={data} />
      </MemoryRouter>,
    );

    const sectionsDefault = Array.from(container.querySelectorAll('section'));
    expect(sectionsDefault.map((s) => s.id)).toEqual(['top', 'contact']);
    expect(document.getElementById('writing')).not.toBeInTheDocument();
    expect(document.getElementById('work')).not.toBeInTheDocument();

    // Swap hero & contact order and enable writing (still unregistered & disabled check)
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

    const sectionsReordered = Array.from(container.querySelectorAll('section'));
    expect(sectionsReordered.map((s) => s.id)).toEqual(['contact', 'top']);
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
