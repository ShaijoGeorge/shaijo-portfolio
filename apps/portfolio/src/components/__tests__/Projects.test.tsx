// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { portfolioSource } from '../../lib/portfolioSource';
import type { ProjectItem, PublishedPortfolioData } from '../../types/portfolio';
import { EzquelaDiagram } from '../projects/EzquelaDiagram';
import { ParamparaDiagram } from '../projects/ParamparaDiagram';
import { ProjectMedia } from '../projects/ProjectMedia';
import { ProjectsSection } from '../sections/ProjectsSection';

async function loadFixture(): Promise<PublishedPortfolioData> {
  const data = await portfolioSource.getPublishedPortfolio();
  return structuredClone(data);
}

describe('ProjectMedia and architecture diagrams', () => {
  it('renders safe coverMedia with object-contain and falls back to diagram or placeholder on error', async () => {
    const data = await loadFixture();
    const simplifyThem = data.projects.find((p) => p.slug === 'simplifythem')!;
    const letsCook = data.projects.find((p) => p.slug === 'letscooktogether')!;

    // Image + onError fallback to placeholder (no diagramKey on SimplifyThem)
    const { rerender } = render(<ProjectMedia project={simplifyThem} />);
    const img = screen.getByRole('img', { name: simplifyThem.coverMedia!.altText });
    expect(img).toHaveAttribute('src', '/assets/simplifythem.webp');
    expect(img).toHaveClass('object-contain');
    expect(img).toHaveAttribute('width', '1600');
    expect(img).toHaveAttribute('height', '900');

    fireEvent.error(img);
    expect(screen.queryByAltText(simplifyThem.coverMedia!.altText)).not.toBeInTheDocument();
    expect(screen.getByText('SimplifyThem')).toBeInTheDocument();

    // Broken image with diagramKey falls back to diagram
    const hybridProject: ProjectItem = {
      ...simplifyThem,
      id: 'proj-hybrid',
      coverMedia: {
        id: 'media-broken',
        url: '/assets/missing-image.webp',
        altText: 'Broken preview',
      },
      diagramKey: 'ezquela',
    };
    rerender(<ProjectMedia project={hybridProject} />);
    const brokenImg = screen.getByRole('img', { name: 'Broken preview' });
    fireEvent.error(brokenImg);
    expect(
      screen.getByRole('img', { name: /Ezquela face recognition attendance architecture diagram/i }),
    ).toBeInTheDocument();

    // Unsafe coverMedia URL is rejected cleanly and falls back to placeholder
    const unsafeMediaProject: ProjectItem = {
      ...letsCook,
      coverMedia: {
        id: 'media-unsafe',
        url: 'javascript:alert(1)',
        altText: 'Unsafe',
      },
    };
    rerender(<ProjectMedia project={unsafeMediaProject} />);
    expect(screen.queryByAltText('Unsafe')).not.toBeInTheDocument();
    expect(screen.getByText("Let's Cook Together")).toBeInTheDocument();
  });

  it('renders EzquelaDiagram and ParamparaDiagram without personal sample names', () => {
    const { rerender } = render(<EzquelaDiagram />);
    expect(
      screen.getByRole('img', {
        name: /Ezquela face recognition attendance architecture diagram/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Admin Portal')).toBeInTheDocument();

    rerender(<ParamparaDiagram />);
    const diagram = screen.getByRole('img', {
      name: /Parampara Descendants Flow generational graph illustration/i,
    });
    expect(diagram).toBeInTheDocument();

    const text = diagram.textContent ?? '';
    expect(text).not.toMatch(/Thomas K\.|Mariam T\.|George T\.|Annamma|Joseph T\./i);
    expect(text).toMatch(/Ancestor A/);
    expect(text).toMatch(/Spouse Node/);
    expect(text).toMatch(/Generation 02/);
    expect(text).toMatch(/Child A/);
  });
});

describe('ProjectsSection ordering, filtering, and presentation variants', () => {
  it('sorts featured and catalogue projects by sortOrder and handles all 4 category filters', async () => {
    const data = await loadFixture();
    // Shuffle project array order to prove sortOrder sorting drives output
    data.projects = [...data.projects].reverse();

    render(
      <MemoryRouter>
        <ProjectsSection
          data={data}
          config={{
            key: 'projects',
            enabled: true,
            order: 1,
            layoutVariant: 'featured-plates-and-ledger',
          }}
        />
      </MemoryRouter>,
    );

    const filterGroup = screen.getByRole('group', {
      name: 'Filter projects by category',
    });
    const filterButtons = within(filterGroup).getAllByRole('button');
    expect(filterButtons.map((b) => b.textContent)).toEqual([
      'All',
      'Backend & ERP',
      'Mobile',
      'AI & Web',
    ]);
    expect(within(filterGroup).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Featured plates appear in sortOrder (SimplifyThem, Verso, Ezquela),
    // followed by non-featured ledger (Parampara, JoCAPTCHA, Let's Cook Together)
    const allHeadings = screen
      .getAllByRole('article')
      .map((article) => article.querySelector('h3, h4')?.textContent);
    expect(allHeadings).toEqual([
      'SimplifyThem',
      'Verso',
      'Ezquela',
      'Parampara',
      'JoCAPTCHA',
      "Let's Cook Together",
    ]);

    // Case study links point to /projects/:slug
    expect(
      screen.getAllByRole('link', { name: /Inspect Case Study|Case Study/i })[0],
    ).toHaveAttribute('href', '/projects/simplifythem');

    // Filtering by Backend & ERP shows matching featured project and hides unrelated featured plates
    fireEvent.click(within(filterGroup).getByRole('button', { name: 'Backend & ERP' }));
    expect(within(filterGroup).getByRole('button', { name: 'Backend & ERP' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getAllByRole('article').map((a) => a.querySelector('h3, h4')?.textContent),
    ).toEqual(['SimplifyThem']);

    // Filtering by Mobile shows Verso + Let's Cook Together
    fireEvent.click(within(filterGroup).getByRole('button', { name: 'Mobile' }));
    expect(
      screen.getAllByRole('article').map((a) => a.querySelector('h3, h4')?.textContent),
    ).toEqual(['Verso', "Let's Cook Together"]);

    // Filtering by AI & Web shows Ezquela, Parampara, JoCAPTCHA
    fireEvent.click(within(filterGroup).getByRole('button', { name: 'AI & Web' }));
    expect(
      screen.getAllByRole('article').map((a) => a.querySelector('h3, h4')?.textContent),
    ).toEqual(['Ezquela', 'Parampara', 'JoCAPTCHA']);
  });

  it('renders explicit empty-filter state with working reset filter button', async () => {
    const data = await loadFixture();
    data.projects = data.projects.filter((project) => project.category !== 'Mobile');

    render(
      <MemoryRouter>
        <ProjectsSection
          data={data}
          config={{
            key: 'projects',
            enabled: true,
            order: 1,
            layoutVariant: 'featured-plates-and-ledger',
          }}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mobile' }));
    expect(screen.getByText('No projects match "Mobile"')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset filter' }));
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('article')).toHaveLength(4);
  });

  it('supports grid layout and compact-card presentation precedence, plus optional metadata', async () => {
    const data = await loadFixture();
    data.projects[0] = {
      ...data.projects[0],
      periodLabel: '2025 – 2026',
      role: 'Solo Architect',
    };
    data.sectionConfiguration.projectPresentation.cardVariant = 'compact-card';

    const { rerender } = render(
      <MemoryRouter>
        <ProjectsSection
          data={data}
          config={{
            key: 'projects',
            enabled: true,
            order: 1,
            layoutVariant: 'featured-plates-and-ledger',
          }}
        />
      </MemoryRouter>,
    );

    const section = document.getElementById('work');
    expect(section).toHaveAttribute('data-resolved-mode', 'unified-grid');
    expect(screen.getAllByText('Featured')).toHaveLength(3);
    expect(screen.getByText('Backend & ERP · 2025 – 2026')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Inspect Case Study/i })).not.toBeInTheDocument();

    // Also test explicit layoutVariant: 'grid' even when cardVariant is 'alternating-plate'
    data.sectionConfiguration.projectPresentation.cardVariant = 'alternating-plate';
    rerender(
      <MemoryRouter>
        <ProjectsSection
          data={data}
          config={{
            key: 'projects',
            enabled: true,
            order: 1,
            layoutVariant: 'grid',
          }}
        />
      </MemoryRouter>,
    );

    expect(document.getElementById('work')).toHaveAttribute(
      'data-resolved-mode',
      'unified-grid',
    );
  });

  it('shows all featured plates without empty More Engineering Builds heading or filters when every project is featured', async () => {
    const data = await loadFixture();
    data.projects = data.projects.map((project) => ({
      ...project,
      featured: true,
    }));

    render(
      <MemoryRouter>
        <ProjectsSection
          data={data}
          config={{
            key: 'projects',
            enabled: true,
            order: 1,
            layoutVariant: 'featured-plates-and-ledger',
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getAllByRole('article')).toHaveLength(data.projects.length);
    expect(
      screen.queryByRole('heading', { name: 'More Engineering Builds' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'Filter projects by category' }),
    ).not.toBeInTheDocument();
  });
});
