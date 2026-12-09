// @vitest-environment jsdom
import './setupDom';
import type { ProjectItem } from '@shaijo-portfolio/content-schema';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  EzquelaDiagram,
  FeaturedProjectPlate,
  ParamparaDiagram,
  ProjectCaseStudyContent,
  ProjectCatalogueCard,
  ProjectMedia,
} from '../src/index';

const SAMPLE_PROJECT: ProjectItem = {
  id: 'proj-sample',
  slug: 'sample-architecture',
  title: 'Sample Architecture',
  subtitle: 'Modular Telemetry Engine',
  category: 'Backend & ERP',
  projectType: 'personal',
  role: 'Architect',
  periodLabel: '2026',
  featured: true,
  sortOrder: 0,
  summary: 'End-to-end distributed backend system.',
  architectureHighlights: ['Deterministic queue workers', 'Zero-trust RLS reads'],
  stack: ['TypeScript', 'PostgreSQL', 'Vitest'],
  repositoryUrl: 'https://github.com/ShaijoGeorge/sample-architecture',
  liveUrl: 'https://example.com',
  caseStudy: {
    problem: 'Manual sync caused dropped audit events.',
    solution: 'Transactional queue with immutable revisions.',
    keyMechanisms: [
      { label: 'Append-Only Revisions', detail: 'Every draft creates a new revision row.' },
    ],
  },
};

describe('@shaijo-portfolio/portfolio-ui', () => {
  it('renders FeaturedProjectPlate with router-independent internal navigation callbacks', () => {
    const onNavigateInternal = vi.fn();

    render(
      <FeaturedProjectPlate
        project={SAMPLE_PROJECT}
        mediaFirst={false}
        onNavigateInternal={onNavigateInternal}
        getProjectHref={(slug) => `/preview/${slug}`}
      />,
    );

    expect(screen.getByRole('heading', { level: 3, name: /sample architecture/i })).toBeInTheDocument();
    expect(screen.getAllByText('Modular Telemetry Engine').length).toBeGreaterThanOrEqual(1);

    const caseStudyLink = screen.getByRole('link', { name: /inspect case study/i });
    expect(caseStudyLink).toHaveAttribute('href', '/preview/sample-architecture');

    fireEvent.click(caseStudyLink);
    expect(onNavigateInternal).toHaveBeenCalledWith('/preview/sample-architecture');

    expect(screen.getByRole('link', { name: /github/i })).toHaveAttribute(
      'href',
      SAMPLE_PROJECT.repositoryUrl,
    );
  });

  it('renders ProjectCatalogueCard in ledger and compact-card variants with custom link renderer', () => {
    const { rerender } = render(
      <ProjectCatalogueCard
        project={SAMPLE_PROJECT}
        variant="ledger"
        renderInternalLink={({ to, children, className }) => (
          <button type="button" data-to={to} className={className}>
            {children}
          </button>
        )}
      />,
    );

    const ledgerButton = screen.getByRole('button', { name: /case study/i });
    expect(ledgerButton).toHaveAttribute('data-to', '/projects/sample-architecture');

    rerender(<ProjectCatalogueCard project={SAMPLE_PROJECT} variant="compact-card" headingLevel="h3" />);
    expect(screen.getByRole('heading', { level: 3, name: /sample architecture/i })).toBeInTheDocument();
    expect(screen.getByText('Featured')).toBeInTheDocument();
  });

  it('renders ProjectMedia with image error fallback to diagrams or placeholder cleanly', () => {
    const withCover: ProjectItem = {
      ...SAMPLE_PROJECT,
      coverMedia: {
        id: 'cover-1',
        url: '/assets/example.webp',
        altText: 'Architecture screenshot',
        width: 1600,
        height: 900,
      },
      diagramKey: 'ezquela',
    };

    render(<ProjectMedia project={withCover} />);
    const img = screen.getByRole('img', { name: /architecture screenshot/i });
    expect(img).toHaveClass('object-contain');

    fireEvent.error(img);
    expect(
      screen.getByRole('img', { name: /ezquela face recognition attendance architecture diagram/i }),
    ).toBeInTheDocument();
  });

  it('renders EzquelaDiagram and ParamparaDiagram directly', () => {
    const { unmount } = render(<EzquelaDiagram />);
    expect(screen.getByText(/3 Role-Based Portals/i)).toBeInTheDocument();
    unmount();

    render(<ParamparaDiagram />);
    expect(screen.getByText(/Dexie\.js · JSON Time-Capsule Export/i)).toBeInTheDocument();
  });

  it('renders ProjectCaseStudyContent cleanly with related projects and pluggable navigation', () => {
    const onNavigateInternal = vi.fn();
    const related: ProjectItem = {
      ...SAMPLE_PROJECT,
      id: 'proj-related',
      slug: 'related-system',
      title: 'Related System',
      sortOrder: 1,
    };

    render(
      <ProjectCaseStudyContent
        project={SAMPLE_PROJECT}
        relatedProjects={[related]}
        onNavigateInternal={onNavigateInternal}
        headerAction={<span>All Items</span>}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: /sample architecture/i })).toBeInTheDocument();
    expect(screen.getByText(/append-only revisions/i)).toBeInTheDocument();
    expect(screen.getByText('All Items')).toBeInTheDocument();

    const relatedLink = screen.getByRole('link', { name: /read case study/i });
    fireEvent.click(relatedLink);
    expect(onNavigateInternal).toHaveBeenCalledWith('/projects/related-system');
  });
});
