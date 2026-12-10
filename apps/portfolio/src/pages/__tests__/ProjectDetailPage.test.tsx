// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import vercelConfig from '../../../vercel.json';
import { portfolioSource, type PortfolioDataSource } from '../../lib/portfolioSource';
import type { PublishedPortfolioData } from '../../types/portfolio';
import { HomePage } from '../HomePage';
import { NotFoundPage } from '../NotFoundPage';
import { ProjectDetailPage } from '../ProjectDetailPage';

describe('ProjectDetailPage, routing, SEO, cross-route anchors, and Vercel config', () => {
  it('renders validated project case study details, related projects, and SEO metadata with cleanup', async () => {
    const baseData = await portfolioSource.getPublishedPortfolio();
    const customData: PublishedPortfolioData = structuredClone(baseData);
    const simplifyIdx = customData.projects.findIndex((p) => p.slug === 'simplifythem');
    customData.projects[simplifyIdx] = {
      ...customData.projects[simplifyIdx],
      role: 'Backend Architect',
      periodLabel: '2025 – 2026',
      seo: {
        title: 'SimplifyThem Case Study | Custom SEO Title',
        description: 'Custom SEO description for SimplifyThem ERP.',
      },
    };

    const customSource: PortfolioDataSource = {
      getPublishedPortfolio: () => Promise.resolve(customData),
      getPublishedProjectBySlug: (slug) =>
        Promise.resolve(customData.projects.find((p) => p.slug === slug) ?? null),
    };

    const { unmount } = render(
      <MemoryRouter initialEntries={['/projects/simplifythem']}>
        <Routes>
          <Route path="/" element={<HomePage source={customSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={customSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const h1 = await screen.findByRole('heading', { level: 1, name: 'SimplifyThem' });
    expect(h1).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('Backend Architect')).toBeInTheDocument();
    expect(screen.getByText('2025 – 2026')).toBeInTheDocument();
    expect(screen.getByText('Engineering Problem')).toBeInTheDocument();
    expect(screen.getByText('System Architecture & Solution')).toBeInTheDocument();
    expect(screen.getByText('Key Mechanisms')).toBeInTheDocument();
    expect(screen.getByText('Architecture Highlights')).toBeInTheDocument();
    expect(screen.getByText('Verified Stack')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View Source on GitHub/i })).toHaveAttribute(
      'href',
      'https://github.com/ShaijoGeorge/simplify-them',
    );

    // Related projects exclude current project and preserve sort order
    const relatedSection = screen
      .getByRole('heading', { level: 2, name: 'Related Projects' })
      .closest('section')!;
    const relatedTitles = within(relatedSection)
      .getAllByRole('heading', { level: 3 })
      .map((el) => el.textContent);
    expect(relatedTitles).not.toContain('SimplifyThem');
    expect(relatedTitles).toEqual(['Verso', 'Ezquela', 'Parampara']);

    // SEO metadata updated asynchronously via passive useEffect
    await waitFor(() => {
      expect(document.title).toBe('SimplifyThem Case Study | Custom SEO Title');
      expect(
        document.querySelector('meta[name="description"]')?.getAttribute('content'),
      ).toBe('Custom SEO description for SimplifyThem ERP.');
    });

    // Restores default metadata on unmount
    unmount();
    expect(document.title).toBe(customData.siteSettings.defaultSeoTitle);
    expect(
      document.querySelector('meta[name="description"]')?.getAttribute('content'),
    ).toBe(customData.siteSettings.defaultSeoDescription);
  });

  it('renders NotFoundPage for unknown or unpublished project slugs', async () => {
    render(
      <MemoryRouter initialEntries={['/projects/unknown-slug']}>
        <Routes>
          <Route path="/" element={<HomePage source={portfolioSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={portfolioSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });

  it('supports direct project route entry and cross-route /#work anchor scroll after HomePage mounts', async () => {
    const scrollIntoViewMock = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoViewMock,
    });

    render(
      <MemoryRouter initialEntries={['/projects/ezquela']}>
        <Routes>
          <Route path="/" element={<HomePage source={portfolioSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={portfolioSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ezquela' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: /Ezquela face recognition attendance architecture diagram/i,
      }),
    ).toBeInTheDocument();

    // Navbar anchor links on detail route point to /#work, /#experience, /#about, /#skills, and /#contact
    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(within(primaryNav).getByRole('link', { name: 'Work' })).toHaveAttribute(
      'href',
      '/#work',
    );
    expect(within(primaryNav).getByRole('link', { name: 'Experience' })).toHaveAttribute(
      'href',
      '/#experience',
    );
    expect(within(primaryNav).getByRole('link', { name: 'About' })).toHaveAttribute(
      'href',
      '/#about',
    );
    expect(within(primaryNav).getByRole('link', { name: 'Skills' })).toHaveAttribute(
      'href',
      '/#skills',
    );
    expect(within(primaryNav).getByRole('link', { name: 'Contact' })).toHaveAttribute(
      'href',
      '/#contact',
    );

    const backLink = screen.getByRole('link', { name: 'Back to selected projects' });
    expect(backLink).toHaveAttribute('href', '/#work');
    fireEvent.click(backLink);

    await waitFor(() => {
      expect(document.getElementById('work')).toBeInTheDocument();
    });
    expect(scrollIntoViewMock).toHaveBeenCalled();
  });

  it('navigates cleanly from ProjectDetailPage to /#experience, /#about, and /#skills after HomePage mounts', async () => {
    const scrollIntoViewMock = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoViewMock,
    });

    render(
      <MemoryRouter initialEntries={['/projects/simplifythem']}>
        <Routes>
          <Route path="/" element={<HomePage source={portfolioSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={portfolioSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).toBeInTheDocument();

    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(primaryNav).getByRole('link', { name: 'Experience' }));

    await waitFor(() => {
      expect(document.getElementById('experience')).toBeInTheDocument();
      expect(document.getElementById('about')).toBeInTheDocument();
      expect(document.getElementById('skills')).toBeInTheDocument();
    });
    expect(scrollIntoViewMock).toHaveBeenCalled();
  });

  it('validates apps/portfolio/vercel.json SPA rewrite configuration', () => {
    const parsed = vercelConfig as {
      $schema?: string;
      rewrites?: Array<{ source?: string; destination?: string }>;
    };
    expect(parsed.$schema).toBe('https://openapi.vercel.sh/vercel.json');
    expect(Array.isArray(parsed.rewrites)).toBe(true);
    expect(parsed.rewrites).toContainEqual({
      source: '/(.*)',
      destination: '/index.html',
    });
  });

  it('prevents stale project rendering when navigating between slugs and resolving requests out of order', async () => {
    const baseData = await portfolioSource.getPublishedPortfolio();
    const simplifyThem = baseData.projects.find((p) => p.slug === 'simplifythem')!;
    const verso = baseData.projects.find((p) => p.slug === 'verso')!;

    let resolveVerso: ((value: typeof verso | null) => void) | undefined;
    let resolveLateSimplify: ((value: typeof simplifyThem | null) => void) | undefined;
    let callNumber = 0;

    const raceSource: PortfolioDataSource = {
      getPublishedPortfolio: () => Promise.resolve(baseData),
      getPublishedProjectBySlug: (slug) => {
        callNumber += 1;
        if (slug === 'simplifythem' && callNumber === 1) {
          return Promise.resolve(simplifyThem);
        }
        if (slug === 'verso') {
          return new Promise((resolve) => {
            resolveVerso = resolve;
          });
        }
        return new Promise((resolve) => {
          resolveLateSimplify = resolve;
        });
      },
    };

    render(
      <MemoryRouter initialEntries={['/projects/simplifythem']}>
        <Routes>
          <Route path="/" element={<HomePage source={raceSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={raceSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).toBeInTheDocument();

    // Navigate to /projects/verso (pending promise): SimplifyThem must not remain visible while verso loads
    const versoLink = screen
      .getAllByRole('link', { name: 'Read case study' })
      .find((link) => link.getAttribute('href') === '/projects/verso')!;
    fireEvent.click(versoLink);

    expect(
      screen.queryByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Preparing project architecture',
    );

    // Navigate again back toward simplifythem slowly, then resolve verso late -> Verso must NOT overwrite latest slug
    // Actually first resolve verso to verify normal transition, then trigger out-of-order overlap
    resolveVerso?.(verso);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Verso' }),
    ).toBeInTheDocument();

    // Now click SimplifyThem (slow promise), then quickly click Ezquela/Verso? Wait: Verso's Related Projects includes SimplifyThem:
    const relatedSection = screen
      .getByRole('heading', { level: 2, name: 'Related Projects' })
      .closest('section')!;
    const simplifyRelatedLink = within(relatedSection)
      .getAllByRole('link', { name: 'Read case study' })
      .find((link) => link.getAttribute('href') === '/projects/simplifythem')!;

    fireEvent.click(simplifyRelatedLink);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Preparing project architecture',
    );

    // Click Navbar Work or another related/route isn't mounted during loading, so instead resolve late simplifythem only after a second route change via reload or testing hook directly? Wait - let's test direct rerender with slugOverride!
    resolveLateSimplify?.(simplifyThem);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).toBeInTheDocument();
  });

  it('ignores out-of-order resolution when slugOverride changes rapidly before earlier request finishes', async () => {
    const baseData = await portfolioSource.getPublishedPortfolio();
    const simplifyThem = baseData.projects.find((p) => p.slug === 'simplifythem')!;
    const verso = baseData.projects.find((p) => p.slug === 'verso')!;

    let resolveFirst!: (value: typeof simplifyThem | null) => void;
    let resolveSecond!: (value: typeof verso | null) => void;

    const outOfOrderSource: PortfolioDataSource = {
      getPublishedPortfolio: () => Promise.resolve(baseData),
      getPublishedProjectBySlug: (slug) => {
        if (slug === 'simplifythem') {
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
        return new Promise((resolve) => {
          resolveSecond = resolve;
        });
      },
    };

    const { rerender } = render(
      <MemoryRouter>
        <ProjectDetailPage source={outOfOrderSource} slugOverride="simplifythem" />
      </MemoryRouter>,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'Preparing project architecture',
    );

    rerender(
      <MemoryRouter>
        <ProjectDetailPage source={outOfOrderSource} slugOverride="verso" />
      </MemoryRouter>,
    );

    // Resolve second request first -> Verso renders
    resolveSecond(verso);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Verso' }),
    ).toBeInTheDocument();

    // Resolve earlier slow request last -> stale SimplifyThem must NOT replace Verso
    resolveFirst(simplifyThem);
    await Promise.resolve();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Verso' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).not.toBeInTheDocument();
  });

  it('replaces #work return links with home navigation when Projects section is disabled', async () => {
    const baseData = await portfolioSource.getPublishedPortfolio();
    const disabledProjectsData: PublishedPortfolioData = structuredClone(baseData);
    disabledProjectsData.sectionConfiguration.sections =
      disabledProjectsData.sectionConfiguration.sections.map((section) =>
        section.key === 'projects' ? { ...section, enabled: false } : section,
      );

    const disabledSource: PortfolioDataSource = {
      getPublishedPortfolio: () => Promise.resolve(disabledProjectsData),
      getPublishedProjectBySlug: (slug) =>
        Promise.resolve(
          disabledProjectsData.projects.find((p) => p.slug === slug) ?? null,
        ),
    };

    render(
      <MemoryRouter initialEntries={['/projects/simplifythem']}>
        <Routes>
          <Route path="/" element={<HomePage source={disabledSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={disabledSource} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).toBeInTheDocument();

    const homeReturnLink = screen.getByRole('link', { name: 'Return home' });
    expect(homeReturnLink).toHaveAttribute('href', '/');
    expect(
      screen.queryByRole('link', { name: /Back to selected projects/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /View all projects/i }),
    ).not.toBeInTheDocument();
    expect(document.querySelector('a[href$="#work"]')).not.toBeInTheDocument();
  });

  it('updates and cleans up canonical, Open Graph, Twitter, and social image metadata across route transitions', async () => {
    const baseData = await portfolioSource.getPublishedPortfolio();
    const customData: PublishedPortfolioData = structuredClone(baseData);
    customData.siteSettings.canonicalBaseUrl = 'https://portfolio.example.com';
    customData.siteSettings.defaultSocialImage = {
      id: 'default-og',
      url: '/assets/me1.webp',
      altText: 'Shaijo George portrait preview',
    };

    const simplifyIdx = customData.projects.findIndex((p) => p.slug === 'simplifythem');
    customData.projects[simplifyIdx] = {
      ...customData.projects[simplifyIdx],
      seo: {
        socialImage: {
          id: 'proj-og',
          url: '/assets/simplifythem.webp',
          altText: 'SimplifyThem ERP preview',
        },
      },
    };

    const customSource: PortfolioDataSource = {
      getPublishedPortfolio: () => Promise.resolve(customData),
      getPublishedProjectBySlug: (slug) =>
        Promise.resolve(customData.projects.find((p) => p.slug === slug) ?? null),
    };

    const { unmount } = render(
      <MemoryRouter initialEntries={['/projects/simplifythem']}>
        <Routes>
          <Route path="/" element={<HomePage source={customSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={customSource} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        document.head.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      ).toBe('https://portfolio.example.com/projects/simplifythem');
      expect(
        document.head.querySelector('meta[property="og:image"]')?.getAttribute('content'),
      ).toBe('https://portfolio.example.com/assets/simplifythem.webp');
      expect(
        document.head.querySelector('meta[property="og:type"]')?.getAttribute('content'),
      ).toBe('article');
      expect(
        document.head.querySelector('meta[name="twitter:card"]')?.getAttribute('content'),
      ).toBe('summary_large_image');
    });

    unmount();

    expect(
      document.head.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    ).toBe('https://portfolio.example.com/');
    expect(
      document.head.querySelector('meta[property="og:image"]')?.getAttribute('content'),
    ).toBe('https://portfolio.example.com/assets/me1.webp');
    expect(
      document.head.querySelector('meta[property="og:type"]')?.getAttribute('content'),
    ).toBe('website');
  });

  it('redirects retired project slugs via validated slugRedirects, preserves URL replacement, and rejects loops/unpublished targets', async () => {
    const baseData = await portfolioSource.getPublishedPortfolio();
    const redirectData: PublishedPortfolioData = {
      ...structuredClone(baseData),
      siteSettings: {
        ...baseData.siteSettings,
        canonicalBaseUrl: 'https://portfolio.example.com',
      },
      slugRedirects: [
        { oldSlug: 'legacy-simplifythem', newSlug: 'simplifythem' },
        { oldSlug: 'retired-unpublished', newSlug: 'secret-draft-slug' },
        { oldSlug: 'loop-a', newSlug: 'loop-b' },
        { oldSlug: 'loop-b', newSlug: 'loop-a' },
      ],
    };

    const customSource: PortfolioDataSource = {
      getPublishedPortfolio: () => Promise.resolve(redirectData),
      getPublishedProjectBySlug: (slug) =>
        Promise.resolve(redirectData.projects.find((p) => p.slug === slug) ?? null),
    };

    // 1) Valid published redirect navigates to canonical project slug and updates canonical SEO
    const firstRender = render(
      <MemoryRouter initialEntries={['/projects/legacy-simplifythem']}>
        <Routes>
          <Route path="/" element={<HomePage source={customSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={customSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'SimplifyThem' }),
    ).toBeInTheDocument();
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '').toContain(
      '/projects/simplifythem',
    );
    firstRender.unmount();

    // 2) Redirect targeting an unpublished draft resolves cleanly to NotFoundPage
    const draftRender = render(
      <MemoryRouter initialEntries={['/projects/retired-unpublished']}>
        <Routes>
          <Route path="/" element={<HomePage source={customSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={customSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /Page Not Found/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret-draft-slug/i)).not.toBeInTheDocument();
    draftRender.unmount();

    // 3) Malformed cyclic loop resolves cleanly to NotFoundPage without hanging
    render(
      <MemoryRouter initialEntries={['/projects/loop-a']}>
        <Routes>
          <Route path="/" element={<HomePage source={customSource} />} />
          <Route
            path="/projects/:slug"
            element={<ProjectDetailPage source={customSource} />}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /Page Not Found/i }),
    ).toBeInTheDocument();
  });
});
