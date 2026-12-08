// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { portfolioSource } from '../../lib/portfolioSource';
import type { PublishedPortfolioData, SectionKey } from '../../types/portfolio';
import { ActionLinkControl } from '../common/ActionLinkControl';
import { Footer } from '../layout/Footer';
import { Navbar } from '../layout/Navbar';
import { PortfolioShell } from '../layout/PortfolioShell';
import {
  DEFAULT_REGISTERED_SECTIONS,
  DEFAULT_SECTION_REGISTRY,
} from '../sections/SectionRenderer';

async function loadFixture(): Promise<PublishedPortfolioData> {
  const data = await portfolioSource.getPublishedPortfolio();
  return structuredClone(data);
}

describe('PortfolioShell, Navbar, and Footer', () => {
  it('renders semantic landmarks, skip link, and mapped theme CSS custom properties', async () => {
    const data = await loadFixture();
    data.sectionConfiguration.theme.tokens = {
      ...data.sectionConfiguration.theme.tokens,
      paper: '#eef2f7',
      accent: '#2050ff',
      prussian: '#0c2357',
    };

    const { container } = render(
      <MemoryRouter>
        <PortfolioShell data={data} />
      </MemoryRouter>,
    );

    const shellRoot = container.firstElementChild as HTMLElement;
    expect(shellRoot.style.getPropertyValue('--bg-paper')).toBe('#eef2f7');
    expect(shellRoot.style.getPropertyValue('--bg-stone')).toBe(
      data.sectionConfiguration.theme.tokens.stone,
    );
    expect(shellRoot.style.getPropertyValue('--bg-surface')).toBe(
      data.sectionConfiguration.theme.tokens.surface,
    );
    expect(shellRoot.style.getPropertyValue('--bg-prussian')).toBe('#0c2357');
    expect(shellRoot.style.getPropertyValue('--ink-primary')).toBe(
      data.sectionConfiguration.theme.tokens.textPrimary,
    );
    expect(shellRoot.style.getPropertyValue('--accent-blue')).toBe('#2050ff');
    expect(shellRoot.style.getPropertyValue('--accent-blue-hover')).toBe(
      data.sectionConfiguration.theme.tokens.accentHover,
    );

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink).toHaveAttribute('href', '#main-content');

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('sorts navbar links by sortOrder and filters out unregistered or disabled section anchors', async () => {
    const data = await loadFixture();
    // Reverse navigation sortOrder for testing order sensitivity
    data.navigation = data.navigation.map((item, idx) => ({
      ...item,
      sortOrder: 10 - idx,
    }));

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
    const allRegisteredLinks = within(primaryNav)
      .getAllByRole('link')
      .map((el) => el.textContent?.replace(' (opens in a new tab)', '').trim());

    expect(allRegisteredLinks).toEqual([
      'Contact',
      'Skills',
      'About',
      'Experience',
      'Work',
      'GitHub',
      'LinkedIn',
      'Medium',
    ]);
    expect(within(primaryNav).getByRole('link', { name: 'Work' })).toHaveAttribute('href', '#work');
    expect(within(primaryNav).getByRole('link', { name: 'Experience' })).toHaveAttribute(
      'href',
      '#experience',
    );
    expect(within(primaryNav).getByRole('link', { name: 'About' })).toHaveAttribute(
      'href',
      '#about',
    );
    expect(within(primaryNav).getByRole('link', { name: 'Skills' })).toHaveAttribute(
      'href',
      '#skills',
    );
    expect(within(primaryNav).getByRole('link', { name: 'Contact' })).toHaveAttribute(
      'href',
      '#contact',
    );
    expect(within(primaryNav).queryByRole('button', { name: /cv|resume/i })).not.toBeInTheDocument();

    // Filtering check when Experience is disabled in sectionConfiguration and Skills is unregistered
    data.sectionConfiguration.sections = data.sectionConfiguration.sections.map((section) =>
      section.key === 'experience' ? { ...section, enabled: false } : section,
    );
    const reducedRegistered = new Set<SectionKey>(['hero', 'projects', 'about', 'contact']);

    rerender(
      <MemoryRouter>
        <Navbar
          siteSettings={data.siteSettings}
          profile={data.profile}
          navigation={data.navigation}
          socialLinks={data.socialLinks}
          sectionConfiguration={data.sectionConfiguration}
          registeredSections={reducedRegistered}
        />
      </MemoryRouter>,
    );

    const updatedLinks = within(primaryNav)
      .getAllByRole('link')
      .map((el) => el.textContent?.replace(' (opens in a new tab)', '').trim());

    expect(updatedLinks).toEqual([
      'Contact',
      'About',
      'Work',
      'GitHub',
      'LinkedIn',
      'Medium',
    ]);
    expect(within(primaryNav).queryByRole('link', { name: 'Experience' })).not.toBeInTheDocument();
    expect(within(primaryNav).queryByRole('link', { name: 'Skills' })).not.toBeInTheDocument();
  });

  it('toggles mobile menu, restores focus on Escape, and closes without stealing focus on link click', async () => {
    const data = await loadFixture();

    render(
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

    const toggle = screen.getByRole('button', { name: 'Open navigation menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const controlledId = toggle.getAttribute('aria-controls');
    expect(controlledId).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(mobileNav).toHaveAttribute('id', controlledId);

    // Move focus inside mobile menu, then press Escape -> closes & restores focus to toggle
    const mobileContact = within(mobileNav).getByRole('link', { name: 'Contact' });
    mobileContact.focus();
    expect(document.activeElement).toBe(mobileContact);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(toggle);

    // Reopen and click destination -> closes without stealing focus back to toggle
    fireEvent.click(toggle);
    const mobileNavReopened = screen.getByRole('navigation', { name: 'Mobile navigation' });
    const contactLink = within(mobileNavReopened).getByRole('link', { name: 'Contact' });
    contactLink.focus();
    fireEvent.click(contactLink);

    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(toggle);
  });

  it('renders Footer tagline and copyright without duplicating ContactSection links or #contact', async () => {
    const data = await loadFixture();

    render(<Footer siteSettings={data.siteSettings} />);

    const footer = screen.getByRole('contentinfo');
    expect(footer).not.toHaveAttribute('id', 'contact');
    expect(within(footer).getByText(data.siteSettings.siteName)).toBeInTheDocument();
    expect(within(footer).getByText(data.siteSettings.footerTagline)).toBeInTheDocument();
    expect(
      within(footer).getByText(
        new RegExp(`©\\s*\\d{4}\\s*${data.siteSettings.copyrightOwner}`),
      ),
    ).toBeInTheDocument();
    expect(within(footer).queryAllByRole('link')).toHaveLength(0);
    expect(DEFAULT_SECTION_REGISTRY.contact).toBeDefined();
  });

  it('closes mobile menu when viewport resizes to desktop width (>=768px)', async () => {
    const data = await loadFixture();
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });

    try {
      render(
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

      const toggle = screen.getByRole('button', { name: 'Open navigation menu' });
      fireEvent.click(toggle);
      expect(screen.getByRole('navigation', { name: 'Mobile navigation' })).toBeInTheDocument();
      expect(toggle).toHaveAttribute('aria-expanded', 'true');

      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: 1024,
      });
      fireEvent(window, new Event('resize'));

      expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      });
    }
  });

  it('keeps hook order stable in ActionLinkControl when transitioning between unsafe and valid destinations', () => {
    const { rerender } = render(
      <MemoryRouter>
        <ActionLinkControl
          destinationType="external"
          destination="javascript:alert(1)"
          openInNewTab
        >
          Dynamic Link
        </ActionLinkControl>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: /Dynamic Link/i })).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <ActionLinkControl
          destinationType="internal"
          destination="/projects/simplifythem"
        >
          Dynamic Link
        </ActionLinkControl>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Dynamic Link' })).toHaveAttribute(
      'href',
      '/projects/simplifythem',
    );

    rerender(
      <MemoryRouter>
        <ActionLinkControl
          destinationType="external"
          destination="https://github.com/ShaijoGeorge"
          openInNewTab
        >
          Dynamic Link
        </ActionLinkControl>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Dynamic Link' })).toHaveAttribute(
      'href',
      'https://github.com/ShaijoGeorge',
    );

    rerender(
      <MemoryRouter>
        <ActionLinkControl
          destinationType="external"
          destination="javascript:alert(1)"
          openInNewTab
        >
          Dynamic Link
        </ActionLinkControl>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: /Dynamic Link/i })).not.toBeInTheDocument();
  });
});
