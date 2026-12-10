import { describe, expect, it } from 'vitest';
import { mockPortfolioData } from '../../../apps/portfolio/src/data/mockPortfolio';
import {
  buildImmutableSnapshotPath,
  buildSnapshotManifest,
  computeSha256Hex,
  resolveImmutableSnapshotUrl,
  resolveSnapshotManifestUrl,
  SNAPSHOT_MAX_BYTES,
  serializePublishedSnapshot,
  validateSnapshotManifest,
  verifyAndParsePublishedSnapshotBytes,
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

  it('resolves safe manifest/snapshot URLs and verifies exact bytes against SHA-256 and schema', async () => {
    const serialized = await serializePublishedSnapshot(mockPortfolioData);
    const manifest = buildSnapshotManifest({
      generation: 12,
      snapshotPath: serialized.snapshotPath,
      sha256: serialized.sha256,
      byteSize: serialized.byteSize,
      projectCount: serialized.data.projects.length,
    });

    expect(
      resolveSnapshotManifestUrl(
        'https://project.supabase.co/storage/v1/object/public/portfolio-snapshots/',
      ),
    ).toBe(
      'https://project.supabase.co/storage/v1/object/public/portfolio-snapshots/manifests/latest.json',
    );
    expect(
      resolveImmutableSnapshotUrl(
        'http://127.0.0.1:54321/storage/v1/object/public/portfolio-snapshots',
        manifest,
      ),
    ).toBe(
      `http://127.0.0.1:54321/storage/v1/object/public/portfolio-snapshots/${serialized.snapshotPath}`,
    );

    // Reject insecure remote HTTP or credentialed URLs
    expect(() =>
      resolveSnapshotManifestUrl(
        'http://remote.supabase.co/storage/v1/object/public/portfolio-snapshots',
      ),
    ).toThrow(/https:/i);
    expect(() =>
      resolveSnapshotManifestUrl(
        'https://user:pass@project.supabase.co/storage/v1/object/public/portfolio-snapshots',
      ),
    ).toThrow(/credentials/i);

    const verified = await verifyAndParsePublishedSnapshotBytes({
      manifest,
      snapshotBytes: serialized.utf8Bytes,
    });
    expect(verified.sha256).toBe(serialized.sha256);
    expect(verified.data.projects).toHaveLength(mockPortfolioData.projects.length);

    // Reject tampered bytes even with identical byteLength
    const tampered = new Uint8Array(serialized.utf8Bytes);
    tampered[tampered.length - 2] = tampered[tampered.length - 2] === 32 ? 120 : 32;
    await expect(
      verifyAndParsePublishedSnapshotBytes({ manifest, snapshotBytes: tampered }),
    ).rejects.toThrow(/SHA-256 mismatch/i);
  });
});
