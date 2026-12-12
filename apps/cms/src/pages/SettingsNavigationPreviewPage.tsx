import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { useAuth } from '../hooks/useAuth';
import { fetchSingleContentItemWithRevisions, type CmsContentRevisionRow } from '../lib/contentQueries';
import type { CmsContentType } from '../lib/statusSummary';

const TYPES = new Set([
  'profile',
  'site_settings',
  'navigation_item',
  'social_link',
  'contact_link',
  'section_configuration',
]);

function backHrefFor(contentType: string | undefined): string {
  if (
    contentType === 'navigation_item' ||
    contentType === 'social_link' ||
    contentType === 'contact_link'
  ) {
    return '/navigation';
  }
  if (contentType === 'section_configuration') {
    return '/appearance';
  }
  return '/settings';
}

export function SettingsNavigationPreviewPage() {
  const { contentType, contentItemId } = useParams<{ contentType: string; contentItemId: string }>();
  const { client, status } = useAuth();
  const [revision, setRevision] = useState<CmsContentRevisionRow | null>(null);
  const [message, setMessage] = useState('Loading private draft preview…');

  useEffect(() => {
    if (
      !client ||
      status !== 'authorized_owner' ||
      !contentItemId ||
      !contentType ||
      !TYPES.has(contentType)
    ) {
      return;
    }
    void fetchSingleContentItemWithRevisions(
      client,
      contentItemId,
      contentType as CmsContentType,
    ).then((result) => {
      if (!result.ok) {
        setMessage(result.error.message);
        return;
      }
      setRevision(result.draftRevision);
      setMessage(result.draftRevision ? '' : 'This item has no draft revision to preview.');
    });
  }, [client, contentItemId, contentType, status]);

  const payload =
    revision?.payload &&
    typeof revision.payload === 'object' &&
    !Array.isArray(revision.payload)
      ? (revision.payload as Record<string, unknown>)
      : null;

  const sectionConfigTheme =
    contentType === 'section_configuration' &&
    payload &&
    typeof payload.theme === 'object' &&
    payload.theme !== null
      ? (payload.theme as Record<string, unknown>)
      : null;

  const sectionConfigTokens =
    sectionConfigTheme &&
    typeof sectionConfigTheme.tokens === 'object' &&
    sectionConfigTheme.tokens !== null
      ? (sectionConfigTheme.tokens as Record<string, unknown>)
      : null;

  const sectionConfigSections =
    contentType === 'section_configuration' && payload && Array.isArray(payload.sections)
      ? (payload.sections as Array<Record<string, unknown>>)
      : null;

  return (
    <CmsShell pageTitle="Private draft preview">
      <main className="mx-auto max-w-5xl space-y-6 p-5 sm:p-8">
        <Link to={backHrefFor(contentType)} className="text-sm text-accent">
          ← Return to editor
        </Link>

        <header>
          <p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
            Owner-only private preview
          </p>
          <h1 className="font-display text-3xl font-bold">
            {contentType?.replaceAll('_', ' ')} draft
          </h1>
        </header>

        {!revision && (
          <p role="status" className="rounded border border-border-light bg-surface p-5">
            {message.includes('Loading') ? (
              <>
                <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                {message}
              </>
            ) : (
              message
            )}
          </p>
        )}

        {payload && (
          <section className="rounded-xl border border-border-strong bg-paper p-6 shadow-[var(--shadow-plate)]">
            <p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
              Public presentation data · draft r{revision?.revision_number}
            </p>

            {/* Profile */}
            {contentType === 'profile' && (
              <>
                <h2 className="font-display mt-4 text-4xl font-bold">
                  {String(payload.headline ?? payload.displayName ?? 'Untitled profile')}
                </h2>
                <p className="mt-3 text-lg text-ink-secondary">
                  {String(payload.subheadline ?? '')}
                </p>
                <p className="mt-6 text-sm">
                  {String(payload.professionalTitle ?? '')}{' '}
                  {payload.locationLabel ? `· ${String(payload.locationLabel)}` : ''}
                </p>
              </>
            )}

            {/* Site settings */}
            {contentType === 'site_settings' && (
              <>
                <h2 className="font-display mt-4 text-3xl font-bold">
                  {String(payload.siteName ?? 'Untitled site')}
                </h2>
                <p className="mt-3 text-ink-secondary">
                  {String(payload.defaultSeoDescription ?? '')}
                </p>
                <dl className="mt-6 grid gap-3 text-sm">
                  <div>
                    <dt className="font-semibold">SEO title</dt>
                    <dd>{String(payload.defaultSeoTitle ?? '')}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Footer</dt>
                    <dd>{String(payload.footerTagline ?? '')}</dd>
                  </div>
                </dl>
              </>
            )}

            {/* Navigation / social / contact links */}
            {['navigation_item', 'social_link', 'contact_link'].includes(contentType ?? '') && (
              <>
                <h2 className="font-display mt-4 text-2xl font-bold">
                  {String(payload.label ?? 'Untitled link')}
                </h2>
                <p className="mt-3 text-ink-secondary">
                  {String(payload.destination ?? payload.url ?? '')}
                </p>
                <p className="mt-4 text-sm">
                  Enabled: {payload.enabled === false ? 'No' : 'Yes'}
                </p>
              </>
            )}

            {/* Section configuration */}
            {contentType === 'section_configuration' && sectionConfigTheme && (
              <>
                <h2 className="font-display mt-4 text-2xl font-bold">
                  Appearance configuration
                </h2>
                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-ink-secondary">Theme preset</dt>
                    <dd>{String(sectionConfigTheme.preset ?? '—')}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-ink-secondary">Typography</dt>
                    <dd>{String(sectionConfigTheme.typography ?? '—')}</dd>
                  </div>
                </dl>

                {sectionConfigTokens && (
                  <div className="mt-4">
                    <p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
                      Theme tokens
                    </p>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      {Object.entries(sectionConfigTokens).map(([k, v]) => (
                        <div key={k} className="flex items-center gap-2">
                          <span
                            className="h-4 w-4 shrink-0 rounded border border-border-light"
                            style={{ background: String(v) }}
                            aria-hidden="true"
                          />
                          <dt className="font-mono-tech text-ink-secondary">{k}</dt>
                          <dd className="font-mono-tech">{String(v)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                {sectionConfigSections && (
                  <div className="mt-4">
                    <p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
                      Sections ({sectionConfigSections.filter((s) => s.enabled).length} enabled)
                    </p>
                    <ul className="mt-2 space-y-1 text-xs">
                      {sectionConfigSections.map((s, i) => (
                        <li key={i} className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${s.enabled ? 'bg-viridian' : 'bg-border-strong'}`}
                            aria-hidden="true"
                          />
                          <span className="font-mono-tech">{String(s.key)}</span>
                          <span className="text-ink-secondary">·</span>
                          <span>{String(s.layoutVariant)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            <details className="mt-8">
              <summary className="cursor-pointer text-sm font-semibold">
                Inspect canonical draft payload
              </summary>
              <pre className="mt-3 overflow-auto rounded bg-surface p-4 text-xs">
                {JSON.stringify(payload, null, 2)}
              </pre>
            </details>
          </section>
        )}
      </main>
    </CmsShell>
  );
}
