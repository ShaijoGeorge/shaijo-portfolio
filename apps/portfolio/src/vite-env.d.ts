/// <reference types="vite/client" />

declare module 'virtual:published-portfolio' {
  import type { PublishedPortfolioData } from '@shaijo-portfolio/content-schema';

  const publishedPortfolioData: PublishedPortfolioData;
  export default publishedPortfolioData;
}
