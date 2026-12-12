// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { createDeferred, createMockSupabaseHarness, makeSession } from '../../test/mockSupabaseClient';

const OWNER_ID = '00000000-0000-4000-a000-000000000001';
const NON_OWNER_ID = '00000000-0000-4000-a000-000000000002';

const stagedAsset = {
  id: 'media-1', status: 'staged', original_filename: 'private-cover.png', mime_type: 'image/png', byte_size: 1200,
  width: null, height: null, default_alt_text: 'A private cover', caption: 'Review copy',
  created_at: '2026-12-11T10:00:00Z', promoted_at: null, archived_at: null, deletion_requested_at: null,
  cleanup_started_at: null, deleted_at: null,
};

const pendingDeletionAsset = {
  ...stagedAsset,
  id: 'media-pending', status: 'pending_deletion', original_filename: 'pending-cover.png',
  deletion_requested_at: '2026-12-11T11:00:00Z', cleanup_started_at: null,
};

function mediaHarness(
  assets: readonly Record<string, unknown>[],
  referencedAssetIds: readonly string[] = [],
  overrides: NonNullable<Parameters<typeof createMockSupabaseHarness>[0]> = {},
) {
  const tableQueries: string[] = [];
  const harness = createMockSupabaseHarness({
    initialSession: makeSession(OWNER_ID, 'owner@example.test'),
    onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
    onTableQuery: (request) => {
      tableQueries.push(request.table);
      if (request.table === 'content_revision_media') {
        return {
          data: referencedAssetIds.map((media_asset_id) => ({ media_asset_id })),
          error: null,
          count: referencedAssetIds.length,
        };
      }
      return { data: [...assets], error: null, count: assets.length };
    },
    ...overrides,
  });
  return { harness, tableQueries };
}

describe('M9.1 MediaLibraryPage', () => {
  it('does not query or stage media for a non-owner', async () => {
    const tableQueries: string[] = [];
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(NON_OWNER_ID, 'not-owner@example.test'),
      onAdminCheck: () => ({ data: [], error: null }),
      onTableQuery: (request) => { tableQueries.push(request.table); return { data: [], error: null, count: 0 }; },
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('heading', { name: /cms access restricted/i })).toBeInTheDocument());
    expect(tableQueries).toEqual([]);
    expect(harness.spies.storageUpload).not.toHaveBeenCalled();
  });

  it('lists, filters, stages only to private storage, retries registration, and edits staged metadata', async () => {
    let registrationAttempts = 0;
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner@example.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: [stagedAsset, { ...stagedAsset, id: 'media-2', status: 'archived', original_filename: 'archive.pdf' }], error: null, count: 2 }),
      onStorageUpload: () => ({ data: { path: 'private' }, error: null }),
      onRpc: (name) => {
        if (name === 'register_staged_media') {
          registrationAttempts += 1;
          return registrationAttempts === 1
            ? { data: null, error: { message: 'temporary error' } }
            : { data: [{ ...stagedAsset, id: 'media-new', original_filename: 'new.png' }], error: null };
        }
        return { data: [{ id: 'media-1', status: 'staged', original_filename: 'renamed.png', default_alt_text: 'Updated', caption: 'Updated caption' }], error: null };
      },
    });
    vi.stubGlobal('crypto', { randomUUID: () => '123e4567-e89b-42d3-a456-426614174000' });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('private-cover.png')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/search media library/i), { target: { value: 'archive' } });
    expect(screen.queryByText('private-cover.png')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/search media library/i), { target: { value: '' } });

    const file = new File(['hello'], 'new.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/file to stage/i), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: /stage private file/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/private in staging/i));
    expect(harness.spies.storageFrom).toHaveBeenCalledWith('portfolio-staging');
    expect(harness.spies.storageFrom).not.toHaveBeenCalledWith('portfolio-public');
    fireEvent.click(screen.getByRole('button', { name: /retry registration/i }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/staged and registered/i));

    fireEvent.click(screen.getByRole('button', { name: /edit staged metadata/i }));
    fireEvent.change(screen.getByLabelText(/display filename/i), { target: { value: 'renamed.png' } });
    fireEvent.click(screen.getByRole('button', { name: /save staged metadata/i }));
    await waitFor(() => expect(harness.spies.rpc).toHaveBeenCalledWith('update_staged_media_metadata', expect.objectContaining({ p_media_asset_id: 'media-1' })));
    vi.unstubAllGlobals();
  });

  it('renders accessible empty and query-error states without fabricated media rows', async () => {
    const ownerSession = makeSession(OWNER_ID, 'owner@example.test');
    const emptyHarness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: [], error: null, count: 0 }),
    });
    const { unmount } = render(<MemoryRouter initialEntries={['/media']}><App clientOverride={emptyHarness.client} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('heading', { name: /no registered media yet/i })).toBeInTheDocument());
    unmount();

    const errorHarness = createMockSupabaseHarness({
      initialSession: ownerSession,
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: null, error: { message: 'Failed to fetch' }, count: null }),
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={errorHarness.client} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/unable to load the media library/i));
    expect(screen.getByRole('button', { name: /retry media query/i })).toBeInTheDocument();
  });

  it('labels staged metadata as reported and prevents duplicate in-flight uploads and registration retries', async () => {
    const storageDeferred = createDeferred<{ data: { path: string } | null; error: null }>();
    let registrationCalls = 0;
    const retryDeferred = createDeferred<{ data: unknown; error: null }>();
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner@example.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: [stagedAsset], error: null, count: 1 }),
      onStorageUpload: () => storageDeferred.promise,
      onRpc: (name) => {
        if (name !== 'register_staged_media') return { data: [], error: null };
        registrationCalls += 1;
        return registrationCalls === 1
          ? { data: null, error: { message: 'temporary error' } }
          : retryDeferred.promise;
      },
    });
    vi.stubGlobal('crypto', { randomUUID: () => '123e4567-e89b-42d3-a456-426614174000' });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/staged and promoting assets retain browser-reported intake values/i)).toBeInTheDocument());
    expect(screen.getAllByText(/reported MIME type/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/reported file size/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/reported dimensions/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.change(screen.getByLabelText(/file to stage/i), { target: { files: [new File(['x'], 'new.png', { type: 'image/png' })] } });
    fireEvent.click(screen.getByRole('button', { name: /stage private file/i }));
    fireEvent.click(screen.getByRole('button', { name: /stage private file/i }));
    expect(harness.spies.storageUpload).toHaveBeenCalledTimes(1);
    storageDeferred.resolve({ data: { path: 'private' }, error: null });
    await waitFor(() => expect(screen.getByRole('button', { name: /retry registration/i })).toBeInTheDocument());
    expect(screen.getByText(/may remain privately staged but unregistered/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry registration/i }));
    fireEvent.click(screen.getByRole('button', { name: /retry registration/i }));
    expect(registrationCalls).toBe(2);
    retryDeferred.resolve({ data: [{ ...stagedAsset, id: 'new-media' }], error: null });
    await waitFor(() => expect(screen.getByText(/staged and registered/i)).toBeInTheDocument());
    vi.unstubAllGlobals();
  });

  it('requires confirmation before sending the staged asset ID for trusted promotion', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner@example.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: [stagedAsset], error: null, count: 1 }),
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: /promote private-cover.png/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /promote private-cover.png/i }));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/publicly reachable/i));
    expect(harness.spies.functionsInvoke).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('prevents a duplicate metadata save for one asset while permitting another asset save', async () => {
    const firstSave = createDeferred<{ data: unknown; error: null }>();
    const secondSave = createDeferred<{ data: unknown; error: null }>();
    const updatedIds: string[] = [];
    const secondAsset = { ...stagedAsset, id: 'media-2', original_filename: 'second.png' };
    const harness = createMockSupabaseHarness({
      initialSession: makeSession(OWNER_ID, 'owner@example.test'),
      onAdminCheck: () => ({ data: [{ user_id: OWNER_ID }], error: null }),
      onTableQuery: () => ({ data: [stagedAsset, secondAsset], error: null, count: 2 }),
      onRpc: (name, args) => {
        if (name !== 'update_staged_media_metadata') return { data: [], error: null };
        updatedIds.push(String(args.p_media_asset_id));
        return args.p_media_asset_id === 'media-1' ? firstSave.promise : secondSave.promise;
      },
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('second.png')).toBeInTheDocument());
    const editButtons = screen.getAllByRole('button', { name: /edit staged metadata/i });
    fireEvent.click(editButtons[0]);
    fireEvent.click(screen.getByRole('button', { name: /save staged metadata/i }));
    fireEvent.click(screen.getByRole('button', { name: /save staged metadata/i }));
    expect(updatedIds).toEqual(['media-1']);
    fireEvent.click(screen.getByRole('button', { name: /edit staged metadata/i }));
    fireEvent.click(screen.getByRole('button', { name: /save staged metadata/i }));
    expect(updatedIds).toEqual(['media-1', 'media-2']);
    firstSave.resolve({ data: [{ id: 'media-1', status: 'staged', original_filename: 'private-cover.png', default_alt_text: null, caption: null }], error: null });
    secondSave.resolve({ data: [{ id: 'media-2', status: 'staged', original_filename: 'second.png', default_alt_text: null, caption: null }], error: null });
    await waitFor(() => expect(screen.getByText(/staged media metadata saved/i)).toBeInTheDocument());
  });
});

describe('M9.3 MediaLibraryPage deletion lifecycle', () => {
  it('shows deletion controls only for eligible unreferenced assets and hides them for referenced, promoting, and deleted assets', async () => {
    const { harness } = mediaHarness(
      [
        stagedAsset,
        { ...stagedAsset, id: 'media-referenced', original_filename: 'referenced.png' },
        { ...stagedAsset, id: 'media-promoting', original_filename: 'promoting.png', status: 'promoting' },
        {
          ...stagedAsset,
          id: 'media-deleted',
          original_filename: 'deleted.png',
          status: 'deleted',
          deletion_requested_at: '2026-12-10T10:00:00Z',
          deleted_at: '2026-12-10T10:05:00Z',
        },
      ],
      ['media-referenced'],
    );
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('referenced.png')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /request deletion for private-cover.png/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /request deletion for referenced.png/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(/deletion unavailable: this asset is referenced by content/i)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /request deletion for promoting.png/i })).not.toBeInTheDocument();
    expect(screen.getByText(/deletion controls are unavailable until promotion completes/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /request deletion for deleted.png/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(/physical cleanup completed/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/tombstone completed/i)).toBeInTheDocument();
    expect(harness.spies.storageFrom).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation and sends only the asset UUID before refreshing the library', async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    let mediaQueries = 0;
    const { harness } = mediaHarness([stagedAsset], [], {
      onTableQuery: (request) => {
        if (request.table === 'content_revision_media') return { data: [], error: null, count: 0 };
        mediaQueries += 1;
        return {
          data: [{ ...stagedAsset, status: mediaQueries > 1 ? 'pending_deletion' : 'staged', deletion_requested_at: mediaQueries > 1 ? '2026-12-11T11:00:00Z' : null }],
          error: null,
          count: 1,
        };
      },
      onFunctionInvoke: (fnName) => {
        expect(fnName).toBe('request-media-deletion');
        return { data: { outcome: 'deletion_requested', message: 'server message' }, error: null };
      },
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    await waitFor(() => expect(screen.getByRole('button', { name: /request deletion for private-cover.png/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /request deletion for private-cover.png/i }));

    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/irreversible/i));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/must be unreferenced/i));
    expect(harness.spies.functionsInvoke).toHaveBeenCalledWith('request-media-deletion', {
      body: { mediaAssetId: 'media-1' },
    });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/deletion requested/i));
    await waitFor(() => expect(mediaQueries).toBeGreaterThanOrEqual(2));
    expect(harness.spies.storageFrom).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('does nothing when deletion confirmation is declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false));
    const { harness } = mediaHarness([stagedAsset]);
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    await waitFor(() => expect(screen.getByRole('button', { name: /request deletion for private-cover.png/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /request deletion for private-cover.png/i }));
    expect(harness.spies.functionsInvoke).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('prevents duplicate deletion requests for the same asset while one is in flight', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const deferred = createDeferred<{ data: unknown; error: null }>();
    const { harness } = mediaHarness([stagedAsset], [], {
      onFunctionInvoke: () => deferred.promise,
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    await waitFor(() => expect(screen.getByRole('button', { name: /request deletion for private-cover.png/i })).toBeInTheDocument());
    const button = screen.getByRole('button', { name: /request deletion for private-cover.png/i });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(harness.spies.functionsInvoke).toHaveBeenCalledTimes(1);

    deferred.resolve({ data: { outcome: 'deletion_requested', message: 'queued' }, error: null });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/deletion requested/i));
    vi.unstubAllGlobals();
  });

  it('distinguishes a recorded deletion request from completed physical cleanup and exposes retryable cleanup', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const { harness } = mediaHarness([pendingDeletionAsset], [], {
      onFunctionInvoke: (fnName) => {
        expect(fnName).toBe('cleanup-media');
        return { data: { outcome: 'cleanup_complete', message: 'server message' }, error: null };
      },
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText(/physical cleanup is a separate step/i)).toBeInTheDocument());
    expect(screen.getByText(/deletion requested:/i)).toBeInTheDocument();
    const completeButton = screen.getByRole('button', { name: /complete cleanup for pending-cover.png/i });
    fireEvent.click(completeButton);

    expect(harness.spies.functionsInvoke).toHaveBeenCalledWith('cleanup-media', {
      body: { mediaAssetId: 'media-pending' },
    });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/physical cleanup completed/i));
    expect(harness.spies.storageFrom).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('presents cleanup in progress without offering a duplicate cleanup action', async () => {
    const inProgressAsset = {
      ...pendingDeletionAsset,
      cleanup_started_at: new Date().toISOString(),
    };
    const { harness } = mediaHarness([inProgressAsset]);
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText(/cleanup in progress since/i)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /complete cleanup/i })).not.toBeInTheDocument();
    expect(harness.spies.functionsInvoke).not.toHaveBeenCalled();
  });

  it('surfaces partial cleanup retry guidance without leaking private paths or raw Storage errors', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const { harness } = mediaHarness([pendingDeletionAsset], [], {
      onFunctionInvoke: () => ({
        data: null,
        error: {
          message: 'Storage remove failed for portfolio-public/uploads/private-secret-key.png',
          context: {
            status: 503,
            json: async () => ({ outcome: 'retry_required', message: 'raw object path /secret.png' }),
          },
        },
      }),
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    await waitFor(() => expect(screen.getByRole('button', { name: /complete cleanup for pending-cover.png/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /complete cleanup for pending-cover.png/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/cleanup is incomplete/i));
    expect(screen.getByRole('alert')).toHaveTextContent(/do not re-upload or recreate/i);
    expect(document.body.textContent).not.toMatch(/private-secret-key|portfolio-public\/uploads|\/secret\.png/);
    vi.unstubAllGlobals();
  });

  it('announces library loading accessibly before rendering lifecycle controls', async () => {
    const deferred = createDeferred<{ data: unknown[] | null; error: null; count?: number | null }>();
    const { harness } = mediaHarness([stagedAsset], [], {
      onTableQuery: () => deferred.promise,
    });
    render(<MemoryRouter initialEntries={['/media']}><App clientOverride={harness.client} /></MemoryRouter>);

    // Wait for owner authorization to complete so we do not pick up the
    // auth-checking status announcement instead of the media library's own.
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: /checking cms access/i })).not.toBeInTheDocument();
    });

    // Now assert the Media Library's own accessible loading announcement.
    expect(await screen.findByRole('status')).toHaveTextContent(/loading owner-authorized media records/i);

    deferred.resolve({ data: [], error: null, count: 0 });
    await waitFor(() => expect(screen.getByRole('heading', { name: /no registered media yet/i })).toBeInTheDocument());
  });
});
