import {
  SNAPSHOT_BUCKET_ID,
  resolveImmutableSnapshotUrl,
  resolveSnapshotManifestUrl,
  validateSnapshotManifest,
  verifyAndParsePublishedSnapshotBytes,
  type PublishedPortfolioData,
  type PublishedSnapshotManifest,
} from '@shaijo-portfolio/content-schema';
import { generateVercelRedirectRules, type VercelRedirectRule } from './slugRedirects.ts';

export type PortfolioSnapshotMode =
  | { readonly mode: 'vitest-fixture' }
  | { readonly mode: 'dev-fixture' }
  | { readonly mode: 'snapshot'; readonly baseUrl: string };

export interface LoadedPublishedSnapshot {
  readonly data: PublishedPortfolioData;
  readonly manifest: PublishedSnapshotManifest;
  readonly sha256: string;
  readonly byteSize: number;
  readonly manifestUrl: string;
  readonly snapshotUrl: string;
  readonly loadedAt: string;
}

export interface SnapshotBuildReport {
  readonly schemaVersion: number;
  readonly manifestVersion: number;
  readonly generation: number;
  readonly snapshotPath: string;
  readonly sha256: string;
  readonly byteSize: number;
  readonly projectCount: number;
  readonly totalContentItems: number;
  readonly redirectCount: number;
  readonly vercelRedirectRules: readonly VercelRedirectRule[];
  readonly generatedAt: string;
  readonly builtAt: string;
  readonly containsDraftData: false;
}

const DEFAULT_FETCH_TIMEOUT_MS = 15000;

export function resolveSnapshotBaseUrl(
  env: Readonly<Record<string, string | undefined>>,
): string {
  const explicitBaseUrl = env.PORTFOLIO_SNAPSHOT_BASE_URL?.trim();
  if (explicitBaseUrl) {
    // Validate base URL rules upfront (https: or localhost/127.0.0.1 http:, no creds/queries)
    resolveSnapshotManifestUrl(explicitBaseUrl);
    return explicitBaseUrl.replace(/\/+$/, '');
  }

  const supabaseUrl = env.SUPABASE_URL?.trim();
  if (supabaseUrl) {
    const normalizedSupabaseUrl = supabaseUrl.replace(/\/+$/, '');
    const derivedBaseUrl = `${normalizedSupabaseUrl}/storage/v1/object/public/${SNAPSHOT_BUCKET_ID}`;
    resolveSnapshotManifestUrl(derivedBaseUrl);
    return derivedBaseUrl;
  }

  throw new Error(
    'Published snapshot source is not configured. Set PORTFOLIO_SNAPSHOT_BASE_URL (or SUPABASE_URL) so the build can fetch manifests/latest.json cleanly without falling back to static mock data.',
  );
}

export function resolvePortfolioSourceMode(params: {
  readonly command: 'build' | 'serve';
  readonly env: Readonly<Record<string, string | undefined>>;
}): PortfolioSnapshotMode {
  const { command, env } = params;

  if (env.VITEST === 'true' || env.VITEST === '1') {
    return { mode: 'vitest-fixture' };
  }

  const useDevFixture = env.PORTFOLIO_USE_DEV_FIXTURE?.trim().toLowerCase() === 'true';

  if (command === 'build') {
    if (useDevFixture) {
      throw new Error(
        'PORTFOLIO_USE_DEV_FIXTURE=true is strictly forbidden during production builds. Configure PORTFOLIO_SNAPSHOT_BASE_URL (or SUPABASE_URL) to build from a validated published snapshot.',
      );
    }

    return {
      mode: 'snapshot',
      baseUrl: resolveSnapshotBaseUrl(env),
    };
  }

  if (useDevFixture) {
    return { mode: 'dev-fixture' };
  }

  return {
    mode: 'snapshot',
    baseUrl: resolveSnapshotBaseUrl(env),
  };
}

export async function fetchPublishedSnapshotForBuild(params: {
  readonly baseUrl: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly now?: () => Date;
}): Promise<LoadedPublishedSnapshot> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const timeoutMs = params.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const nowFn = params.now ?? (() => new Date());

  const manifestUrl = resolveSnapshotManifestUrl(params.baseUrl);
  const manifestResponse = await fetchWithTimeout(
    fetchImpl,
    manifestUrl,
    {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    },
    timeoutMs,
    `manifest (${manifestUrl})`,
  );

  if (!manifestResponse.ok) {
    throw new Error(
      `Failed to fetch published snapshot manifest (${manifestUrl}): HTTP ${manifestResponse.status}. Production builds require an active published snapshot and never fall back to mock data.`,
    );
  }

  let rawManifest: unknown;
  try {
    rawManifest = await manifestResponse.json();
  } catch {
    throw new Error(`Published snapshot manifest at ${manifestUrl} is not valid JSON.`);
  }

  const manifest = validateSnapshotManifest(rawManifest);
  const snapshotUrl = resolveImmutableSnapshotUrl(params.baseUrl, manifest);

  const snapshotResponse = await fetchWithTimeout(
    fetchImpl,
    snapshotUrl,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    },
    timeoutMs,
    `immutable snapshot (${snapshotUrl})`,
  );

  if (!snapshotResponse.ok) {
    throw new Error(
      `Failed to fetch immutable snapshot (${snapshotUrl}): HTTP ${snapshotResponse.status}.`,
    );
  }

  const snapshotBuffer = await snapshotResponse.arrayBuffer();
  const snapshotBytes = new Uint8Array(snapshotBuffer);

  const verified = await verifyAndParsePublishedSnapshotBytes({
    manifest,
    snapshotBytes,
  });

  return {
    data: verified.data,
    manifest: verified.manifest,
    sha256: verified.sha256,
    byteSize: verified.byteSize,
    manifestUrl,
    snapshotUrl,
    loadedAt: nowFn().toISOString(),
  };
}

export function buildSnapshotArtifactReport(
  loaded: LoadedPublishedSnapshot,
  builtAt = loaded.loadedAt,
): SnapshotBuildReport {
  const { data, manifest } = loaded;
  const totalSkills = data.skillCategories.reduce(
    (sum, category) => sum + category.skills.length,
    0,
  );
  const totalContentItems =
    3 + // siteSettings + profile + sectionConfiguration
    data.navigation.length +
    data.projects.length +
    data.experience.length +
    data.skillCategories.length +
    totalSkills +
    data.education.length +
    data.certifications.length +
    data.articles.length +
    data.socialLinks.length +
    data.contactLinks.length;

  const vercelRedirectRules = generateVercelRedirectRules(data);

  return {
    schemaVersion: data.schemaVersion,
    manifestVersion: manifest.manifestVersion,
    generation: manifest.generation,
    snapshotPath: manifest.snapshotPath,
    sha256: loaded.sha256,
    byteSize: loaded.byteSize,
    projectCount: data.projects.length,
    totalContentItems,
    redirectCount: data.slugRedirects?.length ?? 0,
    vercelRedirectRules,
    generatedAt: manifest.generatedAt,
    builtAt,
    containsDraftData: false,
  };
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  resourceLabel: string,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Timed out after ${timeoutMs}ms fetching ${resourceLabel}.`);
    }
    throw new Error(
      `Network error fetching ${resourceLabel}: ${err instanceof Error ? err.message : 'unknown error'}`,
    );
  } finally {
    clearTimeout(timer);
  }
}
