import type { PublicMediaRef } from '../types/portfolio';
import { isSafeUrl } from './validatePortfolio';

export interface DocumentMetadata {
  title: string;
  description: string;
  siteName?: string;
  type?: 'website' | 'article';
  canonicalBaseUrl?: string;
  routePath?: string;
  socialImage?: PublicMediaRef;
  fallbackSocialImage?: PublicMediaRef;
}

function upsertMetaTag(
  attribute: 'name' | 'property',
  key: string,
  content: string,
): void {
  const selector = `meta[${attribute}="${key}"]`;
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function removeMetaTag(attribute: 'name' | 'property', key: string): void {
  document.head.querySelector(`meta[${attribute}="${key}"]`)?.remove();
}

function upsertCanonicalLink(href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', 'canonical');
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

function removeCanonicalLink(): void {
  document.head.querySelector('link[rel="canonical"]')?.remove();
}

export function resolveCanonicalUrl(
  canonicalBaseUrl?: string,
  routePath = '/',
): string | undefined {
  if (!canonicalBaseUrl || !isSafeUrl(canonicalBaseUrl)) {
    return undefined;
  }

  const normalizedRoute =
    routePath && isSafeUrl(routePath, { allowRelative: true })
      ? routePath
      : '/';

  try {
    const parsedBase = new URL(canonicalBaseUrl);
    const trimmedBasePath = parsedBase.pathname.replace(/\/+$/, '');
    const combinedPath =
      normalizedRoute === '/'
        ? `${trimmedBasePath}/`
        : `${trimmedBasePath}${normalizedRoute}`;
    return new URL(combinedPath, parsedBase.origin).toString();
  } catch {
    return undefined;
  }
}

export function resolveSocialImageMetadata(
  socialImage?: PublicMediaRef,
  fallbackSocialImage?: PublicMediaRef,
  canonicalBaseUrl?: string,
): { url: string; altText: string } | undefined {
  const candidate =
    socialImage && isSafeUrl(socialImage.url, { allowRelative: true })
      ? socialImage
      : fallbackSocialImage &&
          isSafeUrl(fallbackSocialImage.url, { allowRelative: true })
        ? fallbackSocialImage
        : undefined;

  if (!candidate) {
    return undefined;
  }

  if (
    candidate.url.startsWith('/') &&
    canonicalBaseUrl &&
    isSafeUrl(canonicalBaseUrl)
  ) {
    try {
      const origin = new URL(canonicalBaseUrl).origin;
      return {
        url: new URL(candidate.url, origin).toString(),
        altText: candidate.altText,
      };
    } catch {
      return { url: candidate.url, altText: candidate.altText };
    }
  }

  return {
    url: candidate.url,
    altText: candidate.altText,
  };
}

export function applyDocumentMetadata({
  title,
  description,
  siteName,
  type = 'website',
  canonicalBaseUrl,
  routePath = '/',
  socialImage,
  fallbackSocialImage,
}: DocumentMetadata): void {
  if (typeof document === 'undefined') {
    return;
  }

  document.title = title;

  upsertMetaTag('name', 'description', description);

  const canonicalUrl = resolveCanonicalUrl(canonicalBaseUrl, routePath);
  if (canonicalUrl) {
    upsertCanonicalLink(canonicalUrl);
    upsertMetaTag('property', 'og:url', canonicalUrl);
  } else {
    removeCanonicalLink();
    removeMetaTag('property', 'og:url');
  }

  upsertMetaTag('property', 'og:type', type);
  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);

  if (siteName) {
    upsertMetaTag('property', 'og:site_name', siteName);
  } else {
    removeMetaTag('property', 'og:site_name');
  }

  const resolvedImage = resolveSocialImageMetadata(
    socialImage,
    fallbackSocialImage,
    canonicalBaseUrl,
  );
  if (resolvedImage) {
    upsertMetaTag('property', 'og:image', resolvedImage.url);
    upsertMetaTag('property', 'og:image:alt', resolvedImage.altText);
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:image', resolvedImage.url);
    upsertMetaTag('name', 'twitter:image:alt', resolvedImage.altText);
  } else {
    removeMetaTag('property', 'og:image');
    removeMetaTag('property', 'og:image:alt');
    upsertMetaTag('name', 'twitter:card', 'summary');
    removeMetaTag('name', 'twitter:image');
    removeMetaTag('name', 'twitter:image:alt');
  }

  upsertMetaTag('name', 'twitter:title', title);
  upsertMetaTag('name', 'twitter:description', description);
}
