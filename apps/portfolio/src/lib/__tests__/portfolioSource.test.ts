import { describe, expect, it } from 'vitest';
import { createValidatedPortfolioSource, portfolioSource } from '../portfolioSource';

describe('portfolioSource', () => {
  it('returns validated published portfolio data matching established scope decisions', async () => {
    const data = await portfolioSource.getPublishedPortfolio();

    expect(data.profile.displayName).toBe('Shaijo George');
    expect(data.articles).toEqual([]);
    expect(data.contactLinks.map((link) => link.platform)).toEqual(['GitHub', 'LinkedIn', 'Medium']);
    expect(data.experience.every((item) => item.isCurrent === false)).toBe(true);
    expect(data.certifications.every((cert) => cert.credentialUrl === undefined)).toBe(true);

    const verso = data.projects.find((p) => p.slug === 'verso');
    const jocaptcha = data.projects.find((p) => p.slug === 'jocaptcha');
    expect(verso?.liveUrl).toBe('https://versobibletracker.netlify.app/');
    expect(jocaptcha?.liveUrl).toBe('https://jo-captcha.vercel.app');
  });

  it('resolves published projects by slug and returns null for unknown slugs', async () => {
    const simplifyThem = await portfolioSource.getPublishedProjectBySlug('simplifythem');
    expect(simplifyThem?.title).toBe('SimplifyThem');

    const missing = await portfolioSource.getPublishedProjectBySlug('nonexistent-project');
    expect(missing).toBeNull();
  });

  it('rejects malformed input passed to createValidatedPortfolioSource', async () => {
    const invalidSource = createValidatedPortfolioSource({ schemaVersion: 1 });
    await expect(invalidSource.getPublishedPortfolio()).rejects.toThrowError(/Portfolio validation failed/);
  });
});
