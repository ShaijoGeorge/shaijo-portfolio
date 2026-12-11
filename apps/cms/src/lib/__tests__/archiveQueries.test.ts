import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  archiveContentItem,
  restoreContentItem,
} from '../archiveQueries';
import type { CmsSupabaseClient } from '../supabaseClient';

describe('archiveQueries', () => {
  let mockClient: CmsSupabaseClient;

  beforeEach(() => {
    mockClient = {
      rpc: vi.fn(),
    } as unknown as CmsSupabaseClient;
  });

  describe('archiveContentItem', () => {
    it('returns success when the RPC succeeds', async () => {
      const mockData = { content_item_id: 'item-1', archived_at: '2027-01-01T00:00:00Z' };
      vi.mocked(mockClient.rpc).mockResolvedValue({ data: mockData, error: null } as any);

      const result = await archiveContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.content_item_id).toBe('item-1');
        expect(result.data.archived_at).toBe('2027-01-01T00:00:00Z');
      }
      expect(mockClient.rpc).toHaveBeenCalledWith('archive_content_item', {
        p_content_item_id: 'item-1',
      });
    });

    it('classifies already_archived error', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { code: '23514', message: 'Content item is already archived' } as any,
      } as any);

      const result = await archiveContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('already_archived');
      }
    });

    it('classifies not_found error', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { code: 'P0002', message: 'Content item not found' } as any,
      } as any);

      const result = await archiveContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('not_found');
      }
    });

    it('classifies auth_invalid error', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { code: '42501', message: 'Only authorized admin may archive' } as any,
      } as any);

      const result = await archiveContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('auth_invalid');
      }
    });

    it('handles network errors', async () => {
      vi.mocked(mockClient.rpc).mockRejectedValue(new Error('Network error'));

      const result = await archiveContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('network_error');
      }
    });

    it('handles generic RPC errors', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { message: 'Database connection lost' } as any,
      } as any);

      const result = await archiveContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('query_error');
      }
    });
  });

  describe('restoreContentItem', () => {
    it('returns success when the RPC succeeds', async () => {
      const mockData = { content_item_id: 'item-1', restored_at: '2027-01-01T01:00:00Z' };
      vi.mocked(mockClient.rpc).mockResolvedValue({ data: mockData, error: null } as any);

      const result = await restoreContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.content_item_id).toBe('item-1');
        expect(result.data.restored_at).toBe('2027-01-01T01:00:00Z');
      }
      expect(mockClient.rpc).toHaveBeenCalledWith('restore_content_item', {
        p_content_item_id: 'item-1',
      });
    });

    it('classifies not_archived error', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { code: '23514', message: 'Content item is not archived and cannot be restored' } as any,
      } as any);

      const result = await restoreContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('not_archived');
      }
    });

    it('classifies an explicit restore collision without treating it as a successful restore', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { code: '23505', message: 'Cannot restore content item item-1: active item already uses published slug taken-slug' } as any,
      } as any);

      const result = await restoreContentItem(mockClient, 'item-1');

      expect(result).toEqual({
        ok: false,
        error: expect.objectContaining({ kind: 'restore_conflict' }),
      });
    });

    it('classifies not_found error', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { code: 'P0002', message: 'Content item not found' } as any,
      } as any);

      const result = await restoreContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('not_found');
      }
    });

    it('classifies auth_invalid error', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { code: '42501', message: 'Only authorized admin may restore' } as any,
      } as any);

      const result = await restoreContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('auth_invalid');
      }
    });

    it('handles generic RPC errors', async () => {
      vi.mocked(mockClient.rpc).mockResolvedValue({
        data: null,
        error: { message: 'Database connection lost' } as any,
      } as any);

      const result = await restoreContentItem(mockClient, 'item-1');

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe('query_error');
      }
    });
  });
});
