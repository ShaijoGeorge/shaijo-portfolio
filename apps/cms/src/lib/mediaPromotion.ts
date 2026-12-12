import type { CmsSupabaseClient } from './supabaseClient';

export type MediaPromotionOutcome =
  | 'promoted'
  | 'already_promoted'
  | 'in_progress'
  | 'reconciliation_required'
  | 'rejected'
  | 'failed';

export async function promoteMediaAsset(
  client: CmsSupabaseClient,
  mediaAssetId: string,
): Promise<{ readonly ok: true; readonly outcome: MediaPromotionOutcome; readonly message: string } | { readonly ok: false; readonly message: string }> {
  try {
    const response = await client.functions.invoke('promote-media', { body: { mediaAssetId } });
    const value = response.data;
    if (!response.error && value && typeof value === 'object' && typeof (value as { outcome?: unknown }).outcome === 'string' && typeof (value as { message?: unknown }).message === 'string') {
      const outcome = (value as { outcome: string }).outcome;
      if (['promoted', 'already_promoted', 'in_progress', 'reconciliation_required', 'rejected', 'failed'].includes(outcome)) {
        return { ok: true, outcome: outcome as MediaPromotionOutcome, message: (value as { message: string }).message };
      }
    }
  } catch { /* Safe generic error below. */ }
  return { ok: false, message: 'Promotion could not be completed. Retry later or contact an administrator.' };
}
