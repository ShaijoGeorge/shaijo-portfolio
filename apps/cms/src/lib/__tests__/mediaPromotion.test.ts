import { describe, expect, it } from 'vitest';
import { promoteMediaAsset } from '../mediaPromotion';

describe('promoteMediaAsset', () => {
  it('sends only the media asset ID to the Edge Function', async () => {
    const invoke = async (name: string, options?: { body?: unknown }) => {
      expect(name).toBe('promote-media');
      expect(options?.body).toEqual({ mediaAssetId: '00000000-0000-4000-8000-000000000001' });
      return { data: { outcome: 'promoted', message: 'Asset promoted with verified metadata.' }, error: null };
    };
    const result = await promoteMediaAsset({ functions: { invoke } } as never, '00000000-0000-4000-8000-000000000001');
    expect(result).toEqual({ ok: true, outcome: 'promoted', message: 'Asset promoted with verified metadata.' });
  });

  it('does not expose raw function errors', async () => {
    const result = await promoteMediaAsset({ functions: { invoke: async () => { throw new Error('private/path'); } } } as never, 'id');
    expect(result).toEqual({ ok: false, message: 'Promotion could not be completed. Retry later or contact an administrator.' });
  });
});
