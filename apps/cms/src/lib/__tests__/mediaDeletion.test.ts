import { describe, expect, it } from 'vitest';
import { createMockSupabaseHarness } from '../../test/mockSupabaseClient';
import {
  cleanupMediaAsset,
  MEDIA_CLEANUP_CONFIRMATION,
  MEDIA_DELETION_CONFIRMATION,
  requestMediaDeletion,
} from '../mediaDeletion';

const ASSET_ID = '123e4567-e89b-42d3-a456-426614174000';

describe('mediaDeletion', () => {
  it('sends only the opaque asset UUID to the deletion-request function', async () => {
    const harness = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: { outcome: 'deletion_requested', message: 'Media deletion requested.' },
        error: null,
      }),
    });

    const result = await requestMediaDeletion(harness.client, ASSET_ID);
    expect(result.outcome).toBe('deletion_requested');
    expect(result.tone).toBe('success');
    expect(harness.spies.functionsInvoke).toHaveBeenCalledWith('request-media-deletion', {
      body: { mediaAssetId: ASSET_ID },
    });
    expect(harness.spies.storageFrom).not.toHaveBeenCalled();
    expect(harness.spies.storageUpload).not.toHaveBeenCalled();
  });

  it('maps request outcomes without surfacing raw server details', async () => {
    const ineligible = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: null,
        error: {
          message: 'Edge Function returned a non-2xx status code',
          context: {
            status: 409,
            json: async () => ({
              outcome: 'not_eligible',
              message: 'asset stored at portfolio-public/private/secret.png is referenced',
            }),
          },
        },
      }),
    });
    const ineligibleResult = await requestMediaDeletion(ineligible.client, ASSET_ID);
    expect(ineligibleResult.outcome).toBe('not_eligible');
    expect(ineligibleResult.tone).toBe('error');
    expect(ineligibleResult.message).toMatch(/referenced by content/i);
    expect(ineligibleResult.message).not.toMatch(/portfolio-public|secret\.png/);

    const unauthorized = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: null,
        error: { message: 'unauthorized', context: { status: 401 } },
      }),
    });
    expect((await requestMediaDeletion(unauthorized.client, ASSET_ID)).outcome).toBe('unauthorized');

    const unavailable = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: null,
        error: { message: 'service role key leaked?', context: { status: 503 } },
      }),
    });
    const unavailableResult = await requestMediaDeletion(unavailable.client, ASSET_ID);
    expect(unavailableResult.outcome).toBe('unavailable');
    expect(unavailableResult.message).not.toMatch(/service role key/i);
  });

  it('maps cleanup completion, retry, in-progress, and tombstone replays', async () => {
    const complete = createMockSupabaseHarness({
      onFunctionInvoke: () => ({ data: { outcome: 'cleanup_complete', message: 'done' }, error: null }),
    });
    expect((await cleanupMediaAsset(complete.client, ASSET_ID)).tone).toBe('success');

    const replay = createMockSupabaseHarness({
      onFunctionInvoke: () => ({ data: { outcome: 'already_deleted', message: 'done' }, error: null }),
    });
    const replayResult = await cleanupMediaAsset(replay.client, ASSET_ID);
    expect(replayResult.outcome).toBe('already_deleted');
    expect(replayResult.tone).toBe('success');

    const inProgress = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: null,
        error: {
          message: 'conflict',
          context: { status: 409, json: async () => ({ outcome: 'cleanup_in_progress', message: 'busy' }) },
        },
      }),
    });
    const inProgressResult = await cleanupMediaAsset(inProgress.client, ASSET_ID);
    expect(inProgressResult.outcome).toBe('cleanup_in_progress');
    expect(inProgressResult.tone).toBe('info');

    const partial = createMockSupabaseHarness({
      onFunctionInvoke: () => ({
        data: null,
        error: {
          message: 'storage failure',
          context: { status: 503, json: async () => ({ outcome: 'retry_required', message: 'partial' }) },
        },
      }),
    });
    const partialResult = await cleanupMediaAsset(partial.client, ASSET_ID);
    expect(partialResult.outcome).toBe('retry_required');
    expect(partialResult.tone).toBe('error');
    expect(partialResult.message).toMatch(/do not re-upload or recreate/i);
  });

  it('documents the irreversible limitations in both confirmations', () => {
    for (const confirmation of [MEDIA_DELETION_CONFIRMATION, MEDIA_CLEANUP_CONFIRMATION]) {
      expect(confirmation).toMatch(/irreversible/i);
      expect(confirmation).toMatch(/cdn invalidation may take time/i);
      expect(confirmation).toMatch(/browser caches, downloads/i);
      expect(confirmation).toMatch(/third-party copies/i);
      expect(confirmation).toMatch(/immediate global erasure cannot be guaranteed/i);
    }
    expect(MEDIA_DELETION_CONFIRMATION).toMatch(/must be unreferenced/i);
    expect(MEDIA_DELETION_CONFIRMATION).toMatch(/public storage object will be removed/i);
  });
});
