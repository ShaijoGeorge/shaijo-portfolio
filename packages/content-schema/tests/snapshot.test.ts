import { describe, expect, it } from 'vitest';
import { mockPortfolioData } from '../../../apps/portfolio/src/data/mockPortfolio';
import {
  buildImmutableSnapshotPath,
  buildSnapshotManifest,
  computeSha256Hex,
  SNAPSHOT_MAX_BYTES,
  serializePublishedSnapshot,
  validateSnapshotManifest,
} from '../src/snapshot.ts';

describe('snapshot helpers and manifest contract', () => {
  it('deterministically serializes, hashes, and sizes a valid PublishedPortfolioData snapshot', async () => {
    const first = await serializePublishedSnapshot(mockPortfolioData);
    const second = await serializePublishedSnapshot(structuredClone(mockPortfolioData));

    expect(first.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(first.sha256).toBe(second.sha256);
    expect(first.jsonText).toBe(second.jsonText);
    expect(first.byteSize).toBe(first.utf8Bytes.byteLength);
    expect(first.byteSize).toBeLessThanOrEqual(SNAPSHOT_MAX_BYTES);
    expect(first.snapshotPath).toBe(`snapshots/v1/portfolio-${first.sha256}.json`);

    const recomputed = await computeSha256Hex(new TextEncoder().encode(first.jsonText));
    expect(recomputed).toBe(first.sha256);
  });

  it('rejects invalid snapshots or oversized byte payloads before upload', async () => {
    const invalidData = structuredClone(mockPortfolioData);
    invalidData.projects = [];

    await expect(serializePublishedSnapshot(invalidData)).rejects.toThrow();

    const hugeSummary = 'x'.repeat(SNAPSHOT_MAX_BYTES + 100);
    const oversizedData = structuredClone(mockPortfolioData);
    oversizedData.projects[0].summary = hugeSummary;

    await expect(serializePublishedSnapshot(oversizedData)).rejects.toThrow(/exceeds/i);
  });

  it('builds and validates consistent snapshot manifests while rejecting mismatched hashes/paths', async () => {
    const serialized = await serializePublishedSnapshot(mockPortfolioData);
    const manifest = buildSnapshotManifest({
      generation: 4,
      snapshotPath: serialized.snapshotPath,
      sha256: serialized.sha256,
      byteSize: serialized.byteSize,
      projectCount: serialized.data.projects.length,
    });

    expect(manifest.manifestVersion).toBe(1);
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.generation).toBe(4);
    expect(validateSnapshotManifest(manifest)).toEqual(manifest);

    expect(() => buildImmutableSnapshotPath('not-a-sha')).toThrow();
    expect(() =>
      validateSnapshotManifest({
        ...manifest,
        snapshotPath: 'snapshots/v1/portfolio-' + '0'.repeat(64) + '.json',
      }),
    ).toThrow(/must match/i);
    expect(() =>
      validateSnapshotManifest({
        ...manifest,
        projectCount: 0,
      }),
    ).toThrow(/projectCount/i);
  });
});
