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
};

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
