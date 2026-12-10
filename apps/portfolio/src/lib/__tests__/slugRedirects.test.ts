import { describe, expect, it } from 'vitest';
import { mockPortfolioData } from '../../data/mockPortfolio';
import type { PublishedPortfolioData } from '../../types/portfolio';
import {
  generateVercelRedirectRules,
  resolvePublishedProjectRoute,
} from '../slugRedirects';

function makePortfolioWithRedirects(
  slugRedirects: PublishedPortfolioData['slugRedirects'],
): PublishedPortfolioData {
  return {
    ...structuredClone(mockPortfolioData),
    slugRedirects,
  };
}

describe('slugRedirects & route resolution', () => {
  it('resolves direct published slugs and valid redirects without touching drafts', () => {
    const data = makePortfolioWithRedirects([
      { oldSlug: 'legacy-simplifythem', newSlug: 'simplifythem' },
      { oldSlug: 'legacy-verso', newSlug: 'verso' },
    ]);

    const direct = resolvePublishedProjectRoute('simplifythem', data);
    expect(direct.kind).toBe('match');
    if (direct.kind === 'match') {
      expect(direct.project.slug).toBe('simplifythem');
    }

    const redirected = resolvePublishedProjectRoute('legacy-simplifythem', data);
    expect(redirected.kind).toBe('redirect');
    if (redirected.kind === 'redirect') {
      expect(redirected.destinationSlug).toBe('simplifythem');
      expect(redirected.project.slug).toBe('simplifythem');
    }

    expect(generateVercelRedirectRules(data)).toEqual([
      {
        source: '/projects/legacy-simplifythem',
        destination: '/projects/simplifythem',
        permanent: true,
      },
      {
        source: '/projects/legacy-verso',
        destination: '/projects/verso',
        permanent: true,
      },
    ]);
  });

  it('rejects self-loops, multi-hop cycles, ambiguous entries, and targets absent from published projects', () => {
    const data = makePortfolioWithRedirects([
      { oldSlug: 'self-loop', newSlug: 'self-loop' },
      { oldSlug: 'cycle-a', newSlug: 'cycle-b' },
      { oldSlug: 'cycle-b', newSlug: 'cycle-a' },
      { oldSlug: 'draft-target', newSlug: 'unpublished-draft-project' },
      { oldSlug: 'dup-slug', newSlug: 'simplifythem' },
      { oldSlug: 'dup-slug', newSlug: 'verso' },
      { oldSlug: 'valid-old', newSlug: 'ezquela' },
    ]);

    expect(resolvePublishedProjectRoute('self-loop', data)).toEqual({ kind: 'not-found' });
    expect(resolvePublishedProjectRoute('cycle-a', data)).toEqual({ kind: 'not-found' });
    expect(resolvePublishedProjectRoute('draft-target', data)).toEqual({ kind: 'not-found' });
    expect(resolvePublishedProjectRoute('dup-slug', data)).toEqual({ kind: 'not-found' });
    expect(resolvePublishedProjectRoute('missing-slug', data)).toEqual({ kind: 'not-found' });
    expect(resolvePublishedProjectRoute('../bad-slug', data)).toEqual({ kind: 'not-found' });

    expect(generateVercelRedirectRules(data)).toEqual([
      {
        source: '/projects/valid-old',
        destination: '/projects/ezquela',
        permanent: true,
      },
    ]);
  });
});
