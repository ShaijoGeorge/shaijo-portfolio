import publishedSnapshotData from 'virtual:published-portfolio';
import type { ProjectItem, PublishedPortfolioData } from '../types/portfolio';
import { validatePortfolioData } from './validatePortfolio';

export interface PortfolioDataSource {
  getPublishedPortfolio(): Promise<PublishedPortfolioData>;
  getPublishedProjectBySlug(slug: string): Promise<ProjectItem | null>;
}

export function createValidatedPortfolioSource(rawData: unknown): PortfolioDataSource {
  let cached: PublishedPortfolioData | null = null;

  const load = (): PublishedPortfolioData => {
    if (!cached) {
      cached = validatePortfolioData(rawData);
    }
    return cached;
  };

  return {
    async getPublishedPortfolio(): Promise<PublishedPortfolioData> {
      return load();
    },

    async getPublishedProjectBySlug(slug: string): Promise<ProjectItem | null> {
      const data = load();
      return data.projects.find((project) => project.slug === slug) ?? null;
    },
  };
}

export const portfolioSource: PortfolioDataSource =
  createValidatedPortfolioSource(publishedSnapshotData);
