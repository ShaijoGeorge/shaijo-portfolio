import { PORTFOLIO_SCHEMA_VERSION, type PublishedPortfolioData } from './types.ts';
import { validatePortfolioData } from './validate.ts';

export const SNAPSHOT_BUCKET_ID = 'portfolio-snapshots' as const;
export const SNAPSHOT_MAX_BYTES = 2097152 as const; // 2 MiB bucket limit
export const LATEST_MANIFEST_OBJECT_PATH = 'manifests/latest.json' as const;
export const SNAPSHOT_OBJECT_PREFIX = 'snapshots/v1/' as const;
export const IMMUTABLE_SNAPSHOT_CACHE_CONTROL = '31536000' as const;
export const MANIFEST_CACHE_CONTROL = '0' as const;

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const SNAPSHOT_PATH_PATTERN = /^snapshots\/v1\/portfolio-([0-9a-f]{64})\.json$/;

export interface PublishedSnapshotManifest {
  readonly schemaVersion: typeof PORTFOLIO_SCHEMA_VERSION;
  readonly manifestVersion: 1;
  readonly generation: number;
  readonly snapshotPath: string;
  readonly sha256: string;
  readonly byteSize: number;
  readonly generatedAt: string;
  readonly projectCount: number;
}

export interface SerializedPublishedSnapshot {
  readonly data: PublishedPortfolioData;
  readonly jsonText: string;
  readonly utf8Bytes: Uint8Array;
  readonly byteSize: number;
  readonly sha256: string;
  readonly snapshotPath: string;
}

export function isValidSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && SHA256_HEX_PATTERN.test(value);
}

export function buildImmutableSnapshotPath(sha256Hex: string): string {
  if (!isValidSha256Hex(sha256Hex)) {
    throw new Error('Invalid SHA-256 hex digest for snapshot path');
  }
  return `${SNAPSHOT_OBJECT_PREFIX}portfolio-${sha256Hex}.json`;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digestBuffer = await crypto.subtle.digest('SHA-256', copy);
  const digestArray = new Uint8Array(digestBuffer);
  let hex = '';
  for (let i = 0; i < digestArray.length; i += 1) {
    hex += digestArray[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function serializePublishedSnapshot(
  candidate: PublishedPortfolioData,
): Promise<SerializedPublishedSnapshot> {
  const validated = validatePortfolioData(candidate);
  const jsonText = JSON.stringify(validated);
  const utf8Bytes = new TextEncoder().encode(jsonText);
  const byteSize = utf8Bytes.byteLength;

  if (byteSize > SNAPSHOT_MAX_BYTES) {
    throw new Error(
      `Generated snapshot size (${byteSize} bytes) exceeds ${SNAPSHOT_MAX_BYTES} byte limit for ${SNAPSHOT_BUCKET_ID}`,
    );
  }

  const sha256 = await computeSha256Hex(utf8Bytes);
  const snapshotPath = buildImmutableSnapshotPath(sha256);

  return {
    data: validated,
    jsonText,
    utf8Bytes,
    byteSize,
    sha256,
    snapshotPath,
  };
}

export function buildSnapshotManifest(params: {
  readonly generation: number;
  readonly snapshotPath: string;
  readonly sha256: string;
  readonly byteSize: number;
  readonly projectCount: number;
  readonly generatedAt?: string;
}): PublishedSnapshotManifest {
  const manifest: PublishedSnapshotManifest = {
    schemaVersion: PORTFOLIO_SCHEMA_VERSION,
    manifestVersion: 1,
    generation: params.generation,
    snapshotPath: params.snapshotPath,
    sha256: params.sha256,
    byteSize: params.byteSize,
    generatedAt: params.generatedAt ?? new Date().toISOString(),
    projectCount: params.projectCount,
  };
  return validateSnapshotManifest(manifest);
}

export function validateSnapshotManifest(input: unknown): PublishedSnapshotManifest {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('Snapshot manifest must be a JSON object');
  }

  const record = input as Record<string, unknown>;
  if (record.schemaVersion !== PORTFOLIO_SCHEMA_VERSION) {
    throw new Error(`Manifest schemaVersion must equal ${PORTFOLIO_SCHEMA_VERSION}`);
  }
  if (record.manifestVersion !== 1) {
    throw new Error('Manifest manifestVersion must equal 1');
  }
  if (
    typeof record.generation !== 'number' ||
    !Number.isInteger(record.generation) ||
    record.generation < 0
  ) {
    throw new Error('Manifest generation must be a non-negative integer');
  }
  if (!isValidSha256Hex(record.sha256)) {
    throw new Error('Manifest sha256 must be a 64-character lowercase hex digest');
  }
  if (typeof record.snapshotPath !== 'string') {
    throw new Error('Manifest snapshotPath is required');
  }
  const pathMatch = SNAPSHOT_PATH_PATTERN.exec(record.snapshotPath);
  if (!pathMatch || pathMatch[1] !== record.sha256) {
    throw new Error('Manifest snapshotPath must match snapshots/v1/portfolio-<sha256>.json');
  }
  if (
    typeof record.byteSize !== 'number' ||
    !Number.isInteger(record.byteSize) ||
    record.byteSize <= 0 ||
    record.byteSize > SNAPSHOT_MAX_BYTES
  ) {
    throw new Error(`Manifest byteSize must be between 1 and ${SNAPSHOT_MAX_BYTES}`);
  }
  if (
    typeof record.generatedAt !== 'string' ||
    Number.isNaN(Date.parse(record.generatedAt))
  ) {
    throw new Error('Manifest generatedAt must be a valid ISO timestamp');
  }
  if (
    typeof record.projectCount !== 'number' ||
    !Number.isInteger(record.projectCount) ||
    record.projectCount < 1
  ) {
    throw new Error('Manifest projectCount must be a positive integer');
  }

  return input as PublishedSnapshotManifest;
}

function normalizeSnapshotBaseUrl(rawBaseUrl: string): string {
  const trimmed = rawBaseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Snapshot base URL is required');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Snapshot base URL must be a valid absolute URL');
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new Error('Snapshot base URL must not contain embedded credentials');
  }

  if (parsed.search !== '' || parsed.hash !== '') {
    throw new Error('Snapshot base URL must not contain query parameters or hash fragments');
  }

  const isLocalhost =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhost)) {
    throw new Error(
      'Snapshot base URL must use https: (http: is permitted only for localhost / 127.0.0.1)',
    );
  }

  return trimmed;
}

export function resolveSnapshotManifestUrl(snapshotBaseUrl: string): string {
  const normalizedBase = normalizeSnapshotBaseUrl(snapshotBaseUrl);
  return `${normalizedBase}/${LATEST_MANIFEST_OBJECT_PATH}`;
}

export function resolveImmutableSnapshotUrl(
  snapshotBaseUrl: string,
  manifestInput: unknown,
): string {
  const normalizedBase = normalizeSnapshotBaseUrl(snapshotBaseUrl);
  const manifest = validateSnapshotManifest(manifestInput);
  return `${normalizedBase}/${manifest.snapshotPath}`;
}

export interface VerifiedPublishedSnapshot {
  readonly data: PublishedPortfolioData;
  readonly manifest: PublishedSnapshotManifest;
  readonly sha256: string;
  readonly byteSize: number;
}

export async function verifyAndParsePublishedSnapshotBytes(params: {
  readonly manifest: unknown;
  readonly snapshotBytes: Uint8Array;
}): Promise<VerifiedPublishedSnapshot> {
  const manifest = validateSnapshotManifest(params.manifest);
  const byteSize = params.snapshotBytes.byteLength;

  if (byteSize <= 0 || byteSize > SNAPSHOT_MAX_BYTES) {
    throw new Error(
      `Snapshot payload size (${byteSize} bytes) must be between 1 and ${SNAPSHOT_MAX_BYTES} bytes`,
    );
  }

  if (byteSize !== manifest.byteSize) {
    throw new Error(
      `Downloaded snapshot byte size (${byteSize}) does not match manifest byteSize (${manifest.byteSize})`,
    );
  }

  const actualSha256 = await computeSha256Hex(params.snapshotBytes);
  if (actualSha256 !== manifest.sha256) {
    throw new Error(
      `Snapshot SHA-256 mismatch: expected ${manifest.sha256}, computed ${actualSha256}`,
    );
  }

  let decodedText: string;
  try {
    decodedText = new TextDecoder('utf-8', { fatal: true }).decode(params.snapshotBytes);
  } catch {
    throw new Error('Snapshot bytes are not valid UTF-8');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(decodedText);
  } catch {
    throw new Error('Snapshot payload is not valid JSON');
  }

  const validatedData = validatePortfolioData(parsedJson);

  if (validatedData.schemaVersion !== manifest.schemaVersion) {
    throw new Error(
      `Snapshot schemaVersion (${validatedData.schemaVersion}) does not match manifest schemaVersion (${manifest.schemaVersion})`,
    );
  }

  if (validatedData.projects.length !== manifest.projectCount) {
    throw new Error(
      `Snapshot project count (${validatedData.projects.length}) does not match manifest projectCount (${manifest.projectCount})`,
    );
  }

  return {
    data: validatedData,
    manifest,
    sha256: actualSha256,
    byteSize,
  };
}
