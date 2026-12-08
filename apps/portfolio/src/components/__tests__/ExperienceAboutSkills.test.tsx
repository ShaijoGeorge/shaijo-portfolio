// @vitest-environment jsdom
import '../../test/setupDom';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { portfolioSource } from '../../lib/portfolioSource';
import type { PublishedPortfolioData } from '../../types/portfolio';
import { AboutSection } from '../sections/AboutSection';
import { ExperienceSection } from '../sections/ExperienceSection';
import { SkillsSection } from '../sections/SkillsSection';

async function loadFixture(): Promise<PublishedPortfolioData> {
  const data = await portfolioSource.getPublishedPortfolio();
  return structuredClone(data);
}

describe('ExperienceSection', () => {
  it('sorts roles by sortOrder and preserves COFSO period labels across timeline and compact variants', async () => {
    const data = await loadFixture();
    // Reverse order to prove sortOrder drives visual order
    data.experience = [...data.experience].reverse();

    const { rerender } = render(
      <ExperienceSection
        data={data}
        config={{
          key: 'experience',
          enabled: true,
          order: 2,
          layoutVariant: 'timeline',
        }}
      />,
    );

    const section = document.getElementById('experience');
    expect(section).toHaveAttribute('data-layout-variant', 'timeline');

    const roleTitles = screen
      .getAllByRole('article')
      .map((article) => within(article).getByRole('heading', { level: 3 }).textContent);
    expect(roleTitles).toEqual(['Software Engineer', 'Junior Software Engineer']);

    expect(screen.getByText('Approx. Jun 2025 – Oct 2026')).toBeInTheDocument();
    expect(screen.getByText('Sep 2024 – Approx. Jun 2025')).toBeInTheDocument();
    expect(screen.getAllByText(/COFSO Technologies · Kochi, India · Full-time/)).toHaveLength(2);
    expect(screen.queryByText('Current role')).not.toBeInTheDocument();

    rerender(
      <ExperienceSection
        data={data}
        config={{
          key: 'experience',
          enabled: true,
          order: 2,
          layoutVariant: 'compact',
        }}
      />,
    );

    expect(document.getElementById('experience')).toHaveAttribute(
      'data-layout-variant',
      'compact',
    );
    expect(
      screen
        .getAllByRole('article')
        .map((article) => within(article).getByRole('heading', { level: 3 }).textContent),
    ).toEqual(['Software Engineer', 'Junior Software Engineer']);
  });

  it('renders optional employmentType and Current role badge only when present, and handles empty experience', async () => {
    const data = await loadFixture();
    data.experience = [
      {
        ...data.experience[0],
        isCurrent: true,
        endDate: undefined,
        employmentType: undefined,
        periodLabel: '2026 – Present',
      },
    ];

    const { rerender } = render(
      <ExperienceSection
        data={data}
        config={{
          key: 'experience',
          enabled: true,
          order: 2,
          layoutVariant: 'timeline',
        }}
      />,
    );

    expect(screen.getByText('Current role')).toBeInTheDocument();
    expect(screen.getByText('COFSO Technologies · Kochi, India')).toBeInTheDocument();
    expect(screen.queryByText(/Full-time/)).not.toBeInTheDocument();

    rerender(
      <ExperienceSection
        data={{ ...data, experience: [] }}
        config={{
          key: 'experience',
          enabled: true,
          order: 2,
          layoutVariant: 'timeline',
        }}
      />,
    );

    expect(
      screen.getByText('No published experience entries available'),
    ).toBeInTheDocument();
  });
});

describe('AboutSection', () => {
  it('renders heading, paragraphs, location, optional availability, and toggles focusAreas between editorial and split-focus variants', async () => {
    const data = await loadFixture();
    data.profile.availabilityLabel = 'Available for backend & full-stack roles';

    const { rerender } = render(
      <AboutSection
        data={data}
        config={{
          key: 'about',
          enabled: true,
          order: 3,
          layoutVariant: 'editorial',
        }}
      />,
    );

    const aboutSection = document.getElementById('about');
    expect(aboutSection).toHaveAttribute('data-layout-variant', 'editorial');
    expect(
      screen.getByRole('heading', { level: 2, name: data.profile.aboutHeading }),
    ).toBeInTheDocument();
    for (const paragraph of data.profile.aboutParagraphs) {
      expect(screen.getByText(paragraph)).toBeInTheDocument();
    }
    expect(screen.getByText(data.profile.locationLabel)).toBeInTheDocument();
    expect(
      screen.getByText('Available for backend & full-stack roles'),
    ).toBeInTheDocument();

    // Focus areas are omitted in editorial variant to avoid duplicating Hero focus cards
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0);

    // Switch to split-focus without availabilityLabel
    data.profile.availabilityLabel = undefined;
    rerender(
      <AboutSection
        data={data}
        config={{
          key: 'about',
          enabled: true,
          order: 3,
          layoutVariant: 'split-focus',
        }}
      />,
    );

    expect(document.getElementById('about')).toHaveAttribute(
      'data-layout-variant',
      'split-focus',
    );
    expect(
      screen.queryByText('Available for backend & full-stack roles'),
    ).not.toBeInTheDocument();
    const h3Headings = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(h3Headings).toEqual(data.profile.focusAreas.map((f) => f.area));
  });
});

describe('SkillsSection', () => {
  it('sorts categories and nested skills by sortOrder, renders no inferred proficiency indicators, and supports three-column and compact variants', async () => {
    const data = await loadFixture();
    // Reverse both category and nested skill arrays
    data.skillCategories = [...data.skillCategories]
      .reverse()
      .map((category) => ({
        ...category,
        skills: [...category.skills].reverse(),
      }));

    const { container, rerender } = render(
      <SkillsSection
        data={data}
        config={{
          key: 'skills',
          enabled: true,
          order: 4,
          layoutVariant: 'three-column',
        }}
      />,
    );

    const skillsSection = document.getElementById('skills');
    expect(skillsSection).toHaveAttribute('data-layout-variant', 'three-column');

    const categoryHeadings = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(categoryHeadings).toEqual([
      'Backend & Languages',
      'Frontend & Mobile',
      'Data, Security & DevOps',
    ]);

    const firstCategoryCard = screen
      .getByRole('heading', { level: 3, name: 'Backend & Languages' })
      .parentElement!;
    const firstFiveSkills = within(firstCategoryCard)
      .getAllByRole('listitem')
      .slice(0, 5)
      .map((li) => li.textContent);
    expect(firstFiveSkills).toEqual([
      'PHP 8.4',
      'Symfony',
      'Doctrine ORM',
      'EasyAdmin',
      'Python',
    ]);

    // No proficiency progress bars or percentage/star indicators when proficiencyLabel is absent
    expect(container.querySelector('[role="progressbar"]')).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();

    // Render explicit owner-authored proficiencyLabel only when provided, in compact variant
    const withExplicitProficiency: PublishedPortfolioData = structuredClone(data);
    withExplicitProficiency.skillCategories[2].skills[0] = {
      ...withExplicitProficiency.skillCategories[2].skills[0],
      proficiencyLabel: 'Primary',
    };

    rerender(
      <SkillsSection
        data={withExplicitProficiency}
        config={{
          key: 'skills',
          enabled: true,
          order: 4,
          layoutVariant: 'compact',
        }}
      />,
    );

    expect(document.getElementById('skills')).toHaveAttribute(
      'data-layout-variant',
      'compact',
    );
    expect(screen.getByText('· Primary')).toBeInTheDocument();
  });
});
