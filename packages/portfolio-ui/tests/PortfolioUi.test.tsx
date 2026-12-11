// @vitest-environment jsdom
import './setupDom';
import type { ProjectItem, PublishedPortfolioData } from '@shaijo-portfolio/content-schema';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  CertificationsSection,
  EducationSection,
  ExperienceSection,
  EzquelaDiagram,
  FeaturedProjectPlate,
  ParamparaDiagram,
  ProjectCaseStudyContent,
  ProjectCatalogueCard,
  ProjectMedia,
  SkillsSection,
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

  it('renders ExperienceSection cleanly in timeline and compact variants sorted by sortOrder', () => {
    const sampleData = {
      experience: [
        {
          id: 'exp-2',
          roleTitle: 'Software Engineer',
          company: 'Second Org',
          location: 'Kochi, India',
          isCurrent: true,
          periodLabel: '2025 – Present',
          summary: 'Second summary',
          highlights: ['Implemented isolated worker'],
          stack: ['TypeScript'],
          sortOrder: 1,
        },
        {
          id: 'exp-1',
          roleTitle: 'Founding Engineer',
          company: 'First Org',
          employmentType: 'Full-time',
          location: 'Remote',
          isCurrent: false,
          periodLabel: '2024 – 2025',
          summary: 'First summary',
          highlights: ['Led backend API design'],
          stack: ['PHP', 'PostgreSQL'],
          sortOrder: 0,
        },
      ],
    } as unknown as PublishedPortfolioData;

    const { rerender } = render(
      <ExperienceSection
        data={sampleData}
        config={{ key: 'experience', enabled: true, order: 0, layoutVariant: 'timeline' }}
      />,
    );

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Founding Engineer', 'Software Engineer']);
    expect(screen.getByText('Current role')).toBeInTheDocument();

    rerender(
      <ExperienceSection
        data={sampleData}
        config={{ key: 'experience', enabled: true, order: 0, layoutVariant: 'compact' }}
      />,
    );
    expect(screen.getByText('First summary')).toBeInTheDocument();
  });

  it('renders SkillsSection cleanly in three-column and compact variants sorted by category and skill sortOrder', () => {
    const sampleData = {
      skillCategories: [
        {
          id: 'cat-2',
          name: 'Systems',
          description: 'Runtime and data infrastructure.',
          sortOrder: 1,
          skills: [
            { id: 'sk-2', name: 'Redis', sortOrder: 1 },
            { id: 'sk-1', name: 'PostgreSQL', proficiencyLabel: 'Primary', sortOrder: 0 },
          ],
        },
        {
          id: 'cat-1',
          name: 'Languages',
          description: 'Core implementation languages.',
          sortOrder: 0,
          skills: [{ id: 'sk-0', name: 'TypeScript', sortOrder: 0 }],
        },
      ],
    } as unknown as PublishedPortfolioData;

    const { rerender } = render(
      <SkillsSection
        data={sampleData}
        config={{ key: 'skills', enabled: true, order: 0, layoutVariant: 'three-column' }}
      />,
    );

    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Languages',
      'Systems',
    ]);
    expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
    expect(screen.getByText(/· Primary/)).toBeInTheDocument();

    rerender(
      <SkillsSection
        data={{ skillCategories: [] } as unknown as PublishedPortfolioData}
        config={{ key: 'skills', enabled: true, order: 0, layoutVariant: 'compact' }}
      />,
    );
    expect(screen.getByText(/no published skill categories available/i)).toBeInTheDocument();
  });

  it('renders EducationSection and CertificationsSection cleanly with sorting, optional fields, and safe links', () => {
    const sampleData = {
      education: [
        {
          id: 'edu-1',
          degree: 'B.E. Computer Science',
          institution: 'Tech University',
          fieldOfStudy: 'Systems Engineering',
          location: 'Kochi, India',
          periodLabel: '2020 – 2024',
          details: 'Honors capstone on distributed storage.',
          sortOrder: 0,
        },
      ],
      certifications: [
        {
          id: 'cert-2',
          title: 'Second Cert',
          issuer: 'Issuer B',
          displayDate: '01/2025',
          focus: 'Cloud Security',
          credentialUrl: 'https://example.com/cert-2',
          sortOrder: 1,
        },
        {
          id: 'cert-1',
          title: 'First Cert',
          issuer: 'Issuer A',
          displayDate: '12/2024',
          focus: 'Database Systems',
          sortOrder: 0,
        },
      ],
    } as unknown as PublishedPortfolioData;

    const { rerender } = render(
      <>
        <EducationSection
          data={sampleData}
          config={{ key: 'education', enabled: true, order: 0, layoutVariant: 'split-card' }}
        />
        <CertificationsSection
          data={sampleData}
          config={{ key: 'certifications', enabled: true, order: 1, layoutVariant: 'two-column' }}
        />
      </>,
    );

    expect(screen.getByText(/field of study: systems engineering/i)).toBeInTheDocument();
    expect(screen.getByText(/honors capstone/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual(['B.E. Computer Science', 'First Cert', 'Second Cert']);
    expect(screen.getByRole('link', { name: /view credential/i })).toHaveAttribute(
      'href',
      'https://example.com/cert-2',
    );

    rerender(
      <>
        <EducationSection
          data={{ education: [] } as unknown as PublishedPortfolioData}
          config={{ key: 'education', enabled: true, order: 0, layoutVariant: 'stacked' }}
        />
        <CertificationsSection
          data={{ certifications: [] } as unknown as PublishedPortfolioData}
          config={{ key: 'certifications', enabled: true, order: 1, layoutVariant: 'list' }}
        />
      </>,
    );

    expect(screen.getByText(/no published education entries available/i)).toBeInTheDocument();
    expect(screen.getByText(/no published certifications available/i)).toBeInTheDocument();
  });
});
