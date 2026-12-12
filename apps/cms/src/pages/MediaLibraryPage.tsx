import { AlertTriangle, CheckCircle2, Edit3, FileUp, Image as ImageIcon, Loader2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MediaLifecycleControls } from '../components/media/MediaLifecycleControls';
import { CmsShell } from '../components/layout/CmsShell';
import { useAuth } from '../hooks/useAuth';
import { cleanupMediaAsset, MEDIA_CLEANUP_CONFIRMATION, MEDIA_DELETION_CONFIRMATION, requestMediaDeletion } from '../lib/mediaDeletion';
import { canCompleteMediaCleanup, createStagingObjectPath, DEFAULT_MEDIA_LIBRARY_FILTERS, filterMediaAssets, getMediaDeletionBlockReason, getMediaLifecycleLabel, getMediaMetadataTrustLabel, isSafeMediaFilename, normalizeOptionalMediaText, STAGING_BUCKET_ID, type CmsMediaAsset, type MediaLibraryFilterState, validateStagedFile } from '../lib/mediaLibrary';
import { fetchMediaLibrary, registerStagedMedia, updateStagedMediaMetadata, type RegisterStagedMediaInput } from '../lib/mediaLibraryQueries';
import { promoteMediaAsset } from '../lib/mediaPromotion';
import { formatActivityTimestamp, formatByteSize, MEDIA_STATUS_LABELS, MEDIA_STATUSES } from '../lib/statusSummary';

type LoadState =
  | { phase: 'loading' }
  | { phase: 'ready'; assets: readonly CmsMediaAsset[]; referencedAssetIds: ReadonlySet<string>; loadedAt: string }
  | { phase: 'error'; message: string };
interface PendingRegistration extends RegisterStagedMediaInput {}

function MetadataEditor({ asset, saving, onSave }: { asset: CmsMediaAsset; saving: boolean; onSave: (value: { originalFilename: string; altText: string; caption: string }) => void }) {
  const [name, setName] = useState(asset.original_filename);
  const [altText, setAltText] = useState(asset.default_alt_text ?? '');
  const [caption, setCaption] = useState(asset.caption ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setName(asset.original_filename); setAltText(asset.default_alt_text ?? ''); setCaption(asset.caption ?? ''); setError(null); }, [asset]);
  return <form aria-label={`Edit metadata for ${asset.original_filename}`} className="mt-4 grid gap-3 rounded-lg border border-border-light bg-paper p-4" onSubmit={(event) => { event.preventDefault(); if (!isSafeMediaFilename(name)) { setError('Filename is required and cannot contain path characters.'); return; } setError(null); onSave({ originalFilename: name.trim(), altText, caption }); }}>
    <label className="text-xs font-medium text-ink-primary">Display filename<input value={name} disabled={saving} onChange={(event) => setName(event.target.value)} className="mt-1.5 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm" /></label>
    <label className="text-xs font-medium text-ink-primary">Default alt text<input value={altText} disabled={saving} onChange={(event) => setAltText(event.target.value)} className="mt-1.5 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm" /></label>
    <label className="text-xs font-medium text-ink-primary">Caption<textarea value={caption} disabled={saving} rows={2} onChange={(event) => setCaption(event.target.value)} className="mt-1.5 w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm" /></label>
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    <div><button type="submit" disabled={saving} className="rounded-lg bg-prussian px-3.5 py-2 text-xs font-semibold text-ink-on-dark disabled:opacity-60">{saving && <Loader2 aria-hidden="true" className="mr-2 inline h-3.5 w-3.5 animate-spin" />}Save staged metadata</button></div>
  </form>;
}

export function MediaLibraryPage() {
  const { status, client, user, retryOwnerVerification } = useAuth();
  const [loadState, setLoadState] = useState<LoadState>({ phase: 'loading' });
  const [filters, setFilters] = useState<MediaLibraryFilterState>(DEFAULT_MEDIA_LIBRARY_FILTERS);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadAltText, setUploadAltText] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [pendingRegistration, setPendingRegistration] = useState<PendingRegistration | null>(null);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [savingAssetIds, setSavingAssetIds] = useState<ReadonlySet<string>>(() => new Set());
  const [metadataMessage, setMetadataMessage] = useState<string | null>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [promotingAssetIds, setPromotingAssetIds] = useState<ReadonlySet<string>>(() => new Set());
  const [deletionBusyAssetIds, setDeletionBusyAssetIds] = useState<ReadonlySet<string>>(() => new Set());
  const [deletionMessage, setDeletionMessage] = useState<string | null>(null);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const uploadInFlightRef = useRef(false);
  const registrationInFlightRef = useRef(false);
  const savingAssetIdsRef = useRef(new Set<string>());
  const promotingAssetIdsRef = useRef(new Set<string>());
  const deletionBusyAssetIdsRef = useRef(new Set<string>());
  const ownerId = status === 'authorized_owner' ? user?.id ?? null : null;
  const visibleAssets = useMemo(() => loadState.phase === 'ready' ? filterMediaAssets(loadState.assets, filters) : [], [filters, loadState]);
  const reload = useCallback(() => setReloadNonce((value) => value + 1), []);

  useEffect(() => {
    if (status !== 'authorized_owner' || !client || !ownerId) { requestIdRef.current += 1; setLoadState({ phase: 'loading' }); return; }
    let cancelled = false;
    const requestId = ++requestIdRef.current;
    setLoadState({ phase: 'loading' });
    void fetchMediaLibrary(client).then((result) => {
      if (cancelled || requestId !== requestIdRef.current) return;
      if (!result.ok) { setLoadState({ phase: 'error', message: result.error.message }); if (result.error.kind === 'auth_invalid') retryOwnerVerification(); return; }
      setLoadState({ phase: 'ready', assets: result.assets, referencedAssetIds: result.referencedAssetIds, loadedAt: result.loadedAt });
    });
    return () => { cancelled = true; };
  }, [client, ownerId, reloadNonce, retryOwnerVerification, status]);

  const register = useCallback(async (input: PendingRegistration) => {
    if (!client || registrationInFlightRef.current) return;
    registrationInFlightRef.current = true; setIsUploading(true); setUploadError(null); setUploadMessage(null);
    let result: Awaited<ReturnType<typeof registerStagedMedia>>;
    try { result = await registerStagedMedia(client, input); } finally { registrationInFlightRef.current = false; setIsUploading(false); }
    if (!result.ok) { setPendingRegistration(input); setUploadError('The file is private in staging, but its media record could not be saved. Retry registration before leaving this page.'); if (result.error.kind === 'auth_invalid') retryOwnerVerification(); return; }
    setPendingRegistration(null); setSelectedFile(null); setUploadAltText(''); setUploadCaption(''); setUploadMessage('File staged and registered in the private media library.'); reload();
  }, [client, reload, retryOwnerVerification]);

  const upload = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (uploadInFlightRef.current || registrationInFlightRef.current) return;
    if (!client || !selectedFile) { setUploadError('Choose a file to stage.'); return; }
    const validation = validateStagedFile(selectedFile);
    if (!validation.ok) { setUploadError(validation.message); return; }
    if (typeof globalThis.crypto?.randomUUID !== 'function') { setUploadError('Secure file-key generation is unavailable in this browser.'); return; }
    const input: PendingRegistration = { originalFilename: selectedFile.name.trim(), mimeType: validation.mimeType, byteSize: selectedFile.size, stagingObjectPath: createStagingObjectPath(validation.mimeType, globalThis.crypto.randomUUID()), defaultAltText: normalizeOptionalMediaText(uploadAltText), caption: normalizeOptionalMediaText(uploadCaption) };
    uploadInFlightRef.current = true; setIsUploading(true); setUploadError(null); setUploadMessage(null);
    let error: { message: string } | null;
    try { ({ error } = await client.storage.from(STAGING_BUCKET_ID).upload(input.stagingObjectPath, selectedFile, { upsert: false, contentType: validation.mimeType })); } finally { uploadInFlightRef.current = false; }
    if (error) { setIsUploading(false); setUploadError('The file could not be staged. Confirm it meets the allowed type and size requirements, then try again.'); return; }
    await register(input);
  }, [client, register, selectedFile, uploadAltText, uploadCaption]);

  const save = useCallback(async (asset: CmsMediaAsset, value: { originalFilename: string; altText: string; caption: string }) => {
    if (!client || savingAssetIdsRef.current.has(asset.id)) return;
    savingAssetIdsRef.current.add(asset.id); setSavingAssetIds(new Set(savingAssetIdsRef.current)); setMetadataError(null); setMetadataMessage(null);
    let result: Awaited<ReturnType<typeof updateStagedMediaMetadata>>;
    try { result = await updateStagedMediaMetadata(client, { mediaAssetId: asset.id, originalFilename: value.originalFilename, defaultAltText: normalizeOptionalMediaText(value.altText), caption: normalizeOptionalMediaText(value.caption) }); } finally { savingAssetIdsRef.current.delete(asset.id); setSavingAssetIds(new Set(savingAssetIdsRef.current)); }
    if (!result.ok) { setMetadataError('Staged metadata could not be saved. The asset may no longer be staged; refresh the library and try again.'); if (result.error.kind === 'auth_invalid') retryOwnerVerification(); return; }
    setEditingAssetId((current) => current === asset.id ? null : current); setMetadataMessage('Staged media metadata saved.'); reload();
  }, [client, reload, retryOwnerVerification]);

  const promote = useCallback(async (asset: CmsMediaAsset) => {
    if (!client || promotingAssetIdsRef.current.has(asset.id)) return;
    if (!globalThis.confirm('Promote this asset? Promotion makes the verified object publicly reachable from the public Storage bucket immediately after upload, even if database completion or later content publication has not occurred.')) return;
    promotingAssetIdsRef.current.add(asset.id); setPromotingAssetIds(new Set(promotingAssetIdsRef.current)); setMetadataError(null); setMetadataMessage(null);
    try { const result = await promoteMediaAsset(client, asset.id); if (result.ok) { setMetadataMessage(result.message); if (result.outcome === 'promoted' || result.outcome === 'already_promoted') reload(); } else setMetadataError(result.message); }
    finally { promotingAssetIdsRef.current.delete(asset.id); setPromotingAssetIds(new Set(promotingAssetIdsRef.current)); }
  }, [client, reload]);

  const requestDeletion = useCallback(async (asset: CmsMediaAsset) => {
    if (!client || deletionBusyAssetIdsRef.current.has(asset.id) || loadState.phase !== 'ready') return;
    const referenced = loadState.referencedAssetIds.has(asset.id);
    if (getMediaDeletionBlockReason(asset, referenced) !== null) return;
    if (!globalThis.confirm(`${asset.original_filename}\n\n${MEDIA_DELETION_CONFIRMATION}`)) return;
    deletionBusyAssetIdsRef.current.add(asset.id); setDeletionBusyAssetIds(new Set(deletionBusyAssetIdsRef.current)); setDeletionMessage(null); setDeletionError(null);
    let result: Awaited<ReturnType<typeof requestMediaDeletion>>;
    try { result = await requestMediaDeletion(client, asset.id); }
    finally { deletionBusyAssetIdsRef.current.delete(asset.id); setDeletionBusyAssetIds(new Set(deletionBusyAssetIdsRef.current)); }
    if (result.tone === 'success') { setDeletionMessage(result.message); reload(); return; }
    setDeletionError(result.message);
    if (result.outcome === 'unauthorized') retryOwnerVerification();
  }, [client, loadState, reload, retryOwnerVerification]);

  const completeCleanup = useCallback(async (asset: CmsMediaAsset) => {
    if (!client || deletionBusyAssetIdsRef.current.has(asset.id) || loadState.phase !== 'ready') return;
    const referenced = loadState.referencedAssetIds.has(asset.id);
    if (!canCompleteMediaCleanup(asset, referenced)) return;
    if (!globalThis.confirm(`${asset.original_filename}\n\n${MEDIA_CLEANUP_CONFIRMATION}`)) return;
    deletionBusyAssetIdsRef.current.add(asset.id); setDeletionBusyAssetIds(new Set(deletionBusyAssetIdsRef.current)); setDeletionMessage(null); setDeletionError(null);
    let result: Awaited<ReturnType<typeof cleanupMediaAsset>>;
    try { result = await cleanupMediaAsset(client, asset.id); }
    finally { deletionBusyAssetIdsRef.current.delete(asset.id); setDeletionBusyAssetIds(new Set(deletionBusyAssetIdsRef.current)); }
    if (result.tone === 'success' || result.tone === 'info') { setDeletionMessage(result.message); reload(); return; }
    setDeletionError(result.message);
    if (result.outcome === 'unauthorized') retryOwnerVerification();
  }, [client, loadState, reload, retryOwnerVerification]);

  return <CmsShell pageTitle="Media Library" sectionBadge="M9.3 · Trusted Cleanup"><div className="space-y-6">
    <section aria-labelledby="media-library-heading" className="rounded-xl border border-border-strong bg-prussian px-6 py-7 text-ink-on-dark shadow-[var(--shadow-plate)]"><p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light"><ShieldCheck aria-hidden="true" className="h-4 w-4" />Owner-only media intake and cleanup</p><h1 id="media-library-heading" className="mt-2 font-display text-2xl font-bold">Private Media Library</h1><p className="mt-2 text-sm text-ink-on-dark-muted">Stage files privately, promote verified images explicitly, and request irreversible deletion only for unreferenced assets. The browser never removes Storage objects.</p></section>
    <section aria-labelledby="stage-file-heading" className="rounded-xl border border-border-light bg-surface p-5 shadow-xs"><div className="flex gap-3"><FileUp aria-hidden="true" className="h-5 w-5 text-accent" /><div><h2 id="stage-file-heading" className="font-display text-lg font-bold">Stage a file</h2><p className="mt-1 text-sm text-ink-secondary">WebP, PNG, JPEG, or PDF up to 10 MiB. Browser-reported file details are intake hints, not verified media facts.</p></div></div><form className="mt-5 grid gap-4" onSubmit={(event) => { void upload(event); }}><label className="text-sm font-medium">File<input aria-label="File to stage" type="file" accept="image/webp,image/png,image/jpeg,application/pdf" disabled={isUploading || Boolean(pendingRegistration)} onChange={(event) => { setSelectedFile(event.target.files?.[0] ?? null); setUploadError(null); }} className="mt-1 block w-full text-sm" /></label><label className="text-sm font-medium">Default alt text (optional)<input value={uploadAltText} disabled={isUploading || Boolean(pendingRegistration)} onChange={(event) => setUploadAltText(event.target.value)} className="mt-1 block w-full rounded-lg border border-border-strong bg-paper px-3 py-2" /></label><label className="text-sm font-medium">Caption (optional)<input value={uploadCaption} disabled={isUploading || Boolean(pendingRegistration)} onChange={(event) => setUploadCaption(event.target.value)} className="mt-1 block w-full rounded-lg border border-border-strong bg-paper px-3 py-2" /></label><div><button type="submit" disabled={isUploading || Boolean(pendingRegistration)} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{isUploading && <Loader2 aria-hidden="true" className="mr-2 inline h-4 w-4 animate-spin" />}Stage private file</button>{pendingRegistration && <button type="button" disabled={isUploading} onClick={() => { void register(pendingRegistration); }} className="ml-3 rounded-lg border border-border-strong bg-paper px-4 py-2.5 text-sm font-semibold disabled:opacity-60"><RefreshCw aria-hidden="true" className="mr-2 inline h-4 w-4" />Retry registration</button>}</div></form>{uploadMessage && <p role="status" aria-live="polite" className="mt-4 text-sm text-viridian"><CheckCircle2 aria-hidden="true" className="mr-2 inline h-4 w-4" />{uploadMessage}</p>}{uploadError && <p role="alert" className="mt-4 text-sm text-red-700">{uploadError}</p>}{pendingRegistration && <p className="mt-3 text-xs leading-relaxed text-ink-secondary">If registration repeatedly fails and you leave or refresh this page, the object may remain privately staged but unregistered until future reconciliation tooling is available.</p>}</section>
    <section aria-labelledby="media-assets-heading" className="rounded-xl border border-border-light bg-surface p-5 shadow-xs"><div className="flex items-end justify-between gap-4"><div><h2 id="media-assets-heading" className="font-display text-lg font-bold">Registered media</h2><p className="mt-1 text-sm text-ink-secondary">Private object paths and URLs are intentionally never displayed. Deletion eligibility is checked against every content revision, not only published content.</p></div>{loadState.phase === 'ready' && <button type="button" onClick={reload} className="rounded-lg border border-border-strong bg-paper px-3 py-2 text-xs font-semibold"><RefreshCw aria-hidden="true" className="mr-2 inline h-3.5 w-3.5" />Refresh library</button>}</div><div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="relative"><span className="sr-only">Search media library</span><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-tertiary" /><input aria-label="Search media library" value={filters.search} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Search filename, MIME, alt text, caption, or ID" className="w-full rounded-lg border border-border-strong bg-paper py-2 pl-9 pr-3 text-sm" /></label><label className="text-xs font-medium text-ink-secondary">Lifecycle status<select aria-label="Filter media by lifecycle status" value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value as MediaLibraryFilterState['status'] }))} className="mt-1 block w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm"> <option value="all">All statuses</option>{MEDIA_STATUSES.map((value) => <option key={value} value={value}>{MEDIA_STATUS_LABELS[value]}</option>)}</select></label></div>
    {loadState.phase === 'loading' && <div role="status" aria-live="polite" className="mt-6 p-8 text-center"><Loader2 aria-hidden="true" className="mx-auto h-6 w-6 animate-spin text-accent" />Loading owner-authorized media records and reference checks…</div>}
    {loadState.phase === 'error' && <div role="alert" className="mt-6 rounded-lg border border-red-300 bg-red-50 p-5"><AlertTriangle aria-hidden="true" className="mr-2 inline h-5 w-5 text-red-700" /><h3 className="inline font-semibold text-red-900">Unable to load the media library</h3><p className="mt-1 text-sm text-red-800">{loadState.message}</p><button type="button" onClick={reload} className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-800">Retry media query</button></div>}
    {loadState.phase === 'ready' && visibleAssets.length === 0 && <div className="mt-6 rounded-lg border border-dashed border-border-strong bg-paper p-8 text-center"><ImageIcon aria-hidden="true" className="mx-auto h-7 w-7 text-ink-tertiary" /><h3 className="mt-3 font-semibold">{loadState.assets.length === 0 ? 'No registered media yet' : 'No media matches these filters'}</h3><p className="mt-1 text-sm text-ink-secondary">{loadState.assets.length === 0 ? 'Stage a private file above to create the first media record.' : 'Adjust the search or lifecycle filter to see other registered assets.'}</p>{loadState.assets.length > 0 && <button type="button" onClick={() => setFilters(DEFAULT_MEDIA_LIBRARY_FILTERS)} className="mt-3 text-sm font-semibold text-accent">Reset filters</button>}</div>}
    {loadState.phase === 'ready' && visibleAssets.length > 0 && <div className="mt-6 space-y-3"><p className="text-xs text-ink-tertiary">Loaded {visibleAssets.length} matching asset{visibleAssets.length === 1 ? '' : 's'} · {formatActivityTimestamp(loadState.loadedAt)}</p><p className="rounded-lg border border-border-light bg-paper px-3 py-2 text-xs text-ink-secondary"><span className="font-medium text-ink-primary">Reported metadata:</span> staged and promoting assets retain browser-reported intake values. Assets promoted by this workflow show verified values.</p>{visibleAssets.map((asset) => <article key={asset.id} className="rounded-lg border border-border-light bg-paper p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{asset.original_filename}</h3><p className="mt-1 font-mono-tech text-[11px] text-ink-tertiary">{getMediaMetadataTrustLabel(asset)} MIME type: {asset.mime_type} · {getMediaMetadataTrustLabel(asset)} file size: {formatByteSize(asset.byte_size)} · {getMediaMetadataTrustLabel(asset)} dimensions: {asset.width && asset.height ? `${asset.width}×${asset.height}` : 'Not reported'}</p></div><span className="rounded-full border border-border-strong bg-surface px-2.5 py-1 font-mono-tech text-[10px] uppercase text-ink-secondary">{getMediaLifecycleLabel(asset)}</span></div><dl className="mt-3 grid gap-2 text-xs text-ink-secondary sm:grid-cols-2"><div><dt className="font-medium text-ink-primary">Alt text</dt><dd>{asset.default_alt_text ?? 'Not provided'}</dd></div><div><dt className="font-medium text-ink-primary">Caption</dt><dd>{asset.caption ?? 'Not provided'}</dd></div><div><dt className="font-medium text-ink-primary">Registered</dt><dd>{formatActivityTimestamp(asset.created_at)}</dd></div><div><dt className="font-medium text-ink-primary">Asset ID</dt><dd className="break-all font-mono-tech text-[11px]">{asset.id}</dd></div>{asset.deletion_requested_at && <div><dt className="font-medium text-ink-primary">Deletion requested</dt><dd>{formatActivityTimestamp(asset.deletion_requested_at)}</dd></div>}{asset.cleanup_started_at && <div><dt className="font-medium text-ink-primary">Cleanup started</dt><dd>{formatActivityTimestamp(asset.cleanup_started_at)}</dd></div>}{asset.deleted_at && <div><dt className="font-medium text-ink-primary">Physical cleanup completed</dt><dd>{formatActivityTimestamp(asset.deleted_at)}</dd></div>}</dl>{asset.status === 'staged' && <div className="mt-4"><button type="button" onClick={() => setEditingAssetId((current) => current === asset.id ? null : asset.id)} className="rounded-lg border border-border-strong bg-surface px-3 py-2 text-xs font-semibold"><Edit3 aria-hidden="true" className="mr-2 inline h-3.5 w-3.5" />{editingAssetId === asset.id ? 'Close metadata editor' : 'Edit staged metadata'}</button>{editingAssetId === asset.id && <MetadataEditor asset={asset} saving={savingAssetIds.has(asset.id)} onSave={(value) => { void save(asset, value); }} />}</div>}<MediaLifecycleControls asset={asset} referenced={loadState.referencedAssetIds.has(asset.id)} busy={deletionBusyAssetIds.has(asset.id)} onRequestDeletion={() => { void requestDeletion(asset); }} onCompleteCleanup={() => { void completeCleanup(asset); }} /></article>)}</div>}
    {loadState.phase === 'ready' && visibleAssets.some((asset) => asset.status === 'staged') && <section aria-label="Trusted promotion" className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><h3 className="font-semibold">Trusted promotion</h3><p className="mt-1">Promotion verifies image bytes server-side, then creates an object in the public bucket. That object may be directly reachable immediately after upload, before later content publication or database completion. PDF promotion is unavailable until approved server-side validation exists.</p><div className="mt-3 flex flex-wrap gap-2">{visibleAssets.filter((asset) => asset.status === 'staged').map((asset) => <button key={asset.id} type="button" onClick={() => { void promote(asset); }} disabled={promotingAssetIds.has(asset.id)} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">{promotingAssetIds.has(asset.id) ? `Promoting ${asset.original_filename}…` : `Promote ${asset.original_filename}`}</button>)}</div></section>}
    {metadataMessage && <p role="status" aria-live="polite" className="mt-4 text-sm text-viridian">{metadataMessage}</p>}{metadataError && <p role="alert" className="mt-4 text-sm text-red-700">{metadataError}</p>}
    {deletionMessage && <p role="status" aria-live="polite" className="mt-4 text-sm text-viridian"><CheckCircle2 aria-hidden="true" className="mr-2 inline h-4 w-4" />{deletionMessage}</p>}{deletionError && <p role="alert" className="mt-4 text-sm text-red-700"><AlertTriangle aria-hidden="true" className="mr-2 inline h-4 w-4" />{deletionError}</p>}
    </section>
  </div></CmsShell>;
}
