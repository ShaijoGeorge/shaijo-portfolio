import {
  isValidSlug,
  type ProjectItem,
  type PublishedPortfolioData,
} from '@shaijo-portfolio/content-schema';

export type ResolvedProjectRoute =
  | { readonly kind: 'match'; readonly project: ProjectItem }
  | {
      readonly kind: 'redirect';
      readonly destinationSlug: string;
      readonly project: ProjectItem;
    }
  | { readonly kind: 'not-found' };

export interface VercelRedirectRule {
  readonly source: string;
  readonly destination: string;
  readonly permanent: true;
}

const MAX_REDIRECT_HOPS = 8;

export function resolvePublishedProjectRoute(
  requestedSlug: string | undefined,
  portfolio: PublishedPortfolioData,
): ResolvedProjectRoute {
  const normalizedSlug = requestedSlug?.trim();
  if (!normalizedSlug || !isValidSlug(normalizedSlug)) {
    return { kind: 'not-found' };
  }

  const projectsBySlug = new Map<string, ProjectItem>();
  for (const project of portfolio.projects) {
    projectsBySlug.set(project.slug, project);
  }

  const directMatch = projectsBySlug.get(normalizedSlug);
  if (directMatch) {
    return { kind: 'match', project: directMatch };
  }

  const redirects = portfolio.slugRedirects ?? [];
  if (redirects.length === 0) {
    return { kind: 'not-found' };
  }

  const redirectMap = new Map<string, string>();
  for (const entry of redirects) {
    if (!isValidSlug(entry.oldSlug) || !isValidSlug(entry.newSlug)) {
      continue;
    }
    if (entry.oldSlug === entry.newSlug) {
      continue;
    }
    // Reject ambiguous duplicate oldSlug mappings deterministically.
    if (redirectMap.has(entry.oldSlug)) {
      redirectMap.delete(entry.oldSlug);
      continue;
    }
    redirectMap.set(entry.oldSlug, entry.newSlug);
  }

  let currentSlug = normalizedSlug;
  const visited = new Set<string>([currentSlug]);

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    const nextSlug = redirectMap.get(currentSlug);
    if (!nextSlug) {
      break;
    }

    if (visited.has(nextSlug)) {
      // Redirect loop detected: fail closed to not-found.
      return { kind: 'not-found' };
    }

    visited.add(nextSlug);
    currentSlug = nextSlug;

    const targetProject = projectsBySlug.get(currentSlug);
    if (targetProject) {
      return {
        kind: 'redirect',
        destinationSlug: targetProject.slug,
        project: targetProject,
      };
    }
  }

  return { kind: 'not-found' };
}

export function generateVercelRedirectRules(
  portfolio: PublishedPortfolioData,
): readonly VercelRedirectRule[] {
  const rules: VercelRedirectRule[] = [];
  const seenSources = new Set<string>();

  for (const entry of portfolio.slugRedirects ?? []) {
    if (!isValidSlug(entry.oldSlug) || seenSources.has(entry.oldSlug)) {
      continue;
    }
    const resolved = resolvePublishedProjectRoute(entry.oldSlug, portfolio);
    if (resolved.kind !== 'redirect') {
      continue;
    }
    seenSources.add(entry.oldSlug);
    rules.push({
      source: `/projects/${entry.oldSlug}`,
      destination: `/projects/${resolved.destinationSlug}`,
      permanent: true,
    });
  }

  return rules.sort((a, b) => a.source.localeCompare(b.source));
}
