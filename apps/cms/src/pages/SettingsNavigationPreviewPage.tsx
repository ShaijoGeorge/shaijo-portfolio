import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { useAuth } from '../hooks/useAuth';
import { fetchSingleContentItemWithRevisions, type CmsContentRevisionRow } from '../lib/contentQueries';
import type { CmsContentType } from '../lib/statusSummary';

const TYPES = new Set(['profile', 'site_settings', 'navigation_item', 'social_link', 'contact_link']);

export function SettingsNavigationPreviewPage() {
  const { contentType, contentItemId } = useParams<{ contentType: string; contentItemId: string }>();
  const { client, status } = useAuth();
  const [revision, setRevision] = useState<CmsContentRevisionRow | null>(null);
  const [message, setMessage] = useState('Loading private draft preview…');

  useEffect(() => {
    if (!client || status !== 'authorized_owner' || !contentItemId || !contentType || !TYPES.has(contentType)) return;
    void fetchSingleContentItemWithRevisions(client, contentItemId, contentType as CmsContentType).then((result) => {
      if (!result.ok) { setMessage(result.error.message); return; }
      setRevision(result.draftRevision);
      setMessage(result.draftRevision ? '' : 'This item has no draft revision to preview.');
    });
  }, [client, contentItemId, contentType, status]);

  const payload = revision?.payload && typeof revision.payload === 'object' && !Array.isArray(revision.payload)
    ? revision.payload as Record<string, unknown> : null;
  return <CmsShell pageTitle="Private draft preview"><main className="mx-auto max-w-5xl space-y-6 p-5 sm:p-8"><Link to={contentType === 'navigation_item' || contentType === 'social_link' || contentType === 'contact_link' ? '/navigation' : '/settings'} className="text-sm text-accent">← Return to editor</Link><header><p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">Owner-only private preview</p><h1 className="font-display text-3xl font-bold">{contentType?.replaceAll('_', ' ')} draft</h1></header>{!revision && <p role="status" className="rounded border border-border-light bg-surface p-5">{message.includes('Loading') ? <><Loader2 className="mr-2 inline h-4 w-4 animate-spin"/>{message}</> : message}</p>}{payload && <section className="rounded-xl border border-border-strong bg-paper p-6 shadow-[var(--shadow-plate)]"><p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">Public presentation data · draft r{revision?.revision_number}</p>{contentType === 'profile' && <><h2 className="font-display mt-4 text-4xl font-bold">{String(payload.headline ?? payload.displayName ?? 'Untitled profile')}</h2><p className="mt-3 text-lg text-ink-secondary">{String(payload.subheadline ?? '')}</p><p className="mt-6 text-sm">{String(payload.professionalTitle ?? '')} {payload.locationLabel ? `· ${String(payload.locationLabel)}` : ''}</p></>}{contentType === 'site_settings' && <><h2 className="font-display mt-4 text-3xl font-bold">{String(payload.siteName ?? 'Untitled site')}</h2><p className="mt-3 text-ink-secondary">{String(payload.defaultSeoDescription ?? '')}</p><dl className="mt-6 grid gap-3 text-sm"><div><dt className="font-semibold">SEO title</dt><dd>{String(payload.defaultSeoTitle ?? '')}</dd></div><div><dt className="font-semibold">Footer</dt><dd>{String(payload.footerTagline ?? '')}</dd></div></dl></>}{['navigation_item', 'social_link', 'contact_link'].includes(contentType ?? '') && <><h2 className="font-display mt-4 text-2xl font-bold">{String(payload.label ?? 'Untitled link')}</h2><p className="mt-3 text-ink-secondary">{String(payload.destination ?? payload.url ?? '')}</p><p className="mt-4 text-sm">Enabled: {payload.enabled === false ? 'No' : 'Yes'}</p></>}<details className="mt-8"><summary className="cursor-pointer text-sm font-semibold">Inspect canonical draft payload</summary><pre className="mt-3 overflow-auto rounded bg-surface p-4 text-xs">{JSON.stringify(payload, null, 2)}</pre></details></section>}</main></CmsShell>;
}
