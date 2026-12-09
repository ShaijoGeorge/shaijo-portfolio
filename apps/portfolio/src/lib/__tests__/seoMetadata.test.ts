// @vitest-environment jsdom
import '../../test/setupDom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyDocumentMetadata,
  resolveCanonicalUrl,
  resolveSocialImageMetadata,
} from '../seoMetadata';

function getMetaContent(attr: 'name' | 'property', key: string): string | null {
  return (
    document.head
      .querySelector(`meta[${attr}="${key}"]`)
      ?.getAttribute('content') ?? null
  );
}

describe('seoMetadata', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.title = '';
  });

  it('sets canonical, Open Graph, and Twitter metadata with project social image and cleans up when omitted', () => {
    applyDocumentMetadata({
      title: 'SimplifyThem Case Study | Shaijo George',
      description: 'Multi-tenant ERP case study.',
      siteName: 'Shaijo George',
      type: 'article',
      canonicalBaseUrl: 'https://portfolio.example.com',
      routePath: '/projects/simplifythem',
      socialImage: {
        id: 'img-proj',
        url: '/assets/simplifythem.webp',
        altText: 'SimplifyThem workspace',
      },
      fallbackSocialImage: {
        id: 'img-default',
        url: '/assets/me1.webp',
        altText: 'Default site preview',
      },
    });

    expect(document.title).toBe('SimplifyThem Case Study | Shaijo George');
    expect(getMetaContent('name', 'description')).toBe(
      'Multi-tenant ERP case study.',
    );
    expect(
      document.head.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    ).toBe('https://portfolio.example.com/projects/simplifythem');
    expect(getMetaContent('property', 'og:type')).toBe('article');
    expect(getMetaContent('property', 'og:site_name')).toBe('Shaijo George');
    expect(getMetaContent('property', 'og:url')).toBe(
      'https://portfolio.example.com/projects/simplifythem',
    );
    expect(getMetaContent('property', 'og:image')).toBe(
      'https://portfolio.example.com/assets/simplifythem.webp',
    );
    expect(getMetaContent('property', 'og:image:alt')).toBe(
      'SimplifyThem workspace',
    );
    expect(getMetaContent('name', 'twitter:card')).toBe('summary_large_image');
    expect(getMetaContent('name', 'twitter:image')).toBe(
      'https://portfolio.example.com/assets/simplifythem.webp',
    );

    // Transition back to metadata without canonicalBaseUrl or any social image -> removes stale canonical, og:url, and images
    applyDocumentMetadata({
      title: 'Shaijo George — Software Developer',
      description: 'Default description.',
      siteName: 'Shaijo George',
      type: 'website',
    });

    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(getMetaContent('property', 'og:url')).toBeNull();
    expect(getMetaContent('property', 'og:image')).toBeNull();
    expect(getMetaContent('property', 'og:image:alt')).toBeNull();
    expect(getMetaContent('name', 'twitter:card')).toBe('summary');
    expect(getMetaContent('name', 'twitter:image')).toBeNull();
    expect(getMetaContent('property', 'og:type')).toBe('website');
  });

  it('uses fallbackSocialImage when project socialImage is absent and rejects unsafe URLs', () => {
    expect(resolveCanonicalUrl('javascript:alert(1)', '/')).toBeUndefined();
    expect(resolveCanonicalUrl('https://user:pass@example.com', '/')).toBeUndefined();

    expect(
      resolveSocialImageMetadata(
        { id: 'bad', url: 'http://insecure.example.com/a.png', altText: 'Bad' },
        { id: 'fallback', url: '/assets/me1.webp', altText: 'Fallback alt' },
        'https://portfolio.example.com',
      ),
    ).toEqual({
      url: 'https://portfolio.example.com/assets/me1.webp',
      altText: 'Fallback alt',
    });

    applyDocumentMetadata({
      title: 'Verso | Shaijo George',
      description: 'Verso mobile app.',
      type: 'article',
      fallbackSocialImage: {
        id: 'fallback',
        url: '/assets/me1.webp',
        altText: 'Fallback alt',
      },
    });

    expect(getMetaContent('property', 'og:image')).toBe('/assets/me1.webp');
    expect(getMetaContent('name', 'twitter:card')).toBe('summary_large_image');
  });
});
