import { isSafeUrl } from '@shaijo-portfolio/content-schema';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  FileImage,
  Lock,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import {
  buildCertificationDraftVsPublishedComparison,
  parseCertificationRevisionPayload,
  type CmsCertificationListEntry,
  type ReadOnlyCertificateMediaSummary,
} from '../../lib/certificationManagement';
import type { CmsDashboardQueryError } from '../../lib/cmsQueries';
import type { CmsContentRevisionRow } from '../../lib/contentQueries';
import { ContentRevisionListLayout } from '../content/ContentRevisionListLayout';

export type CertificationRevisionsLoadState =
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready';
      readonly revisions: readonly CmsContentRevisionRow[];
      readonly mediaByRevisionId: ReadonlyMap<
        string,
        readonly ReadOnlyCertificateMediaSummary[]
      >;
    }
  | { readonly phase: 'error'; readonly error: CmsDashboardQueryError };

export interface CertificationRevisionHistoryPanelProps {
  readonly certification: CmsCertificationListEntry;
  readonly revisionsState: CertificationRevisionsLoadState;
  readonly selectedRevisionId: string | null;
  readonly onSelectRevision: (revisionId: string) => void;
  readonly onRetryRevisions: () => void;
  readonly onClose: () => void;
  readonly currentUser: { readonly id: string; readonly email?: string | null } | null;
}

export function CertificationRevisionHistoryPanel({
  certification,
  revisionsState,
  selectedRevisionId,
  onSelectRevision,
  onRetryRevisions,
  onClose,
  currentUser,
}: CertificationRevisionHistoryPanelProps) {
  const revisions = revisionsState.phase === 'ready' ? revisionsState.revisions : [];
  const mediaByRevisionId =
    revisionsState.phase === 'ready' ? revisionsState.mediaByRevisionId : null;

  const activeRevision = useMemo(() => {
    if (revisions.length === 0) {
      return null;
    }
    if (selectedRevisionId) {
      const explicit = revisions.find((rev) => rev.id === selectedRevisionId);
      if (explicit) {
        return explicit;
      }
    }
    if (certification.item.draft_revision_id) {
      const draft = revisions.find((rev) => rev.id === certification.item.draft_revision_id);
      if (draft) {
        return draft;
      }
    }
    return revisions[0];
  }, [certification.item.draft_revision_id, revisions, selectedRevisionId]);

  const activeParsed = useMemo(() => {
    if (!activeRevision) {
      return null;
    }
    const isPublishedPtr = activeRevision.id === certification.item.published_revision_id;
    const sortOrderForValidation = isPublishedPtr
      ? certification.item.published_sort_order ?? certification.item.draft_sort_order
      : certification.item.draft_sort_order ?? certification.item.published_sort_order;

    return parseCertificationRevisionPayload(activeRevision, {
      itemId: certification.item.id,
      sortOrder: sortOrderForValidation,
    });
  }, [activeRevision, certification.item]);

  const activeLinkedMedia: readonly ReadOnlyCertificateMediaSummary[] = useMemo(() => {
    if (!activeRevision || !mediaByRevisionId) {
      return [];
    }
    return mediaByRevisionId.get(activeRevision.id) ?? [];
  }, [activeRevision, mediaByRevisionId]);

  const comparisonRows = useMemo(() => {
    const draftRev =
      revisions.find((rev) => rev.id === certification.item.draft_revision_id) ??
      certification.draftRevision;
    const publishedRev =
      revisions.find((rev) => rev.id === certification.item.published_revision_id) ??
      certification.publishedRevision;

    const draftMediaCount =
      draftRev && mediaByRevisionId ? (mediaByRevisionId.get(draftRev.id) ?? []).length : 0;
    const publishedMediaCount =
      publishedRev && mediaByRevisionId
        ? (mediaByRevisionId.get(publishedRev.id) ?? []).length
        : 0;

    return buildCertificationDraftVsPublishedComparison({
      item: certification.item,
      draftRevision: draftRev,
      publishedRevision: publishedRev,
      draftMediaCount,
      publishedMediaCount,
    });
  }, [certification, mediaByRevisionId, revisions]);

  const safeCredentialUrl =
    activeParsed?.credentialUrl && isSafeUrl(activeParsed.credentialUrl)
      ? activeParsed.credentialUrl
      : null;

  return (
    <ContentRevisionListLayout
      panelHeading="Immutable Certification Revision History"
      title={certification.displayTitle}
      subtitle={
        [certification.displayIssuer, certification.displayDateLabel]
          .filter(Boolean)
          .join(' · ') || null
      }
      itemStatus={certification.status}
      hasMalformedPayload={
        certification.draftInspection
          ? certification.draftInspection.validationIssues.length > 0
          : false
      }
      draftRevisionId={certification.item.draft_revision_id}
      publishedRevisionId={certification.item.published_revision_id}
      revisionsPhase={revisionsState.phase}
      revisionsError={
        revisionsState.phase === 'error' ? revisionsState.error : undefined
      }
      revisions={revisions}
      selectedRevisionId={selectedRevisionId}
      activeRevision={activeRevision}
      activeRawPayloadJson={activeParsed?.rawPayloadJson ?? 'null'}
      comparisonRows={comparisonRows}
      onSelectRevision={onSelectRevision}
      onRetryRevisions={onRetryRevisions}
      onClose={onClose}
      currentUser={currentUser}
      headerActions={
        <>
          <Link
            to={`/certifications/${certification.item.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-accent-hover"
          >
            <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
            Edit Draft
          </Link>
          <Link
            to={`/certifications/${certification.item.id}/preview`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink-primary no-underline hover:bg-stone"
          >
            <Eye aria-hidden="true" className="h-3.5 w-3.5 text-viridian" />
            Preview Draft
          </Link>
        </>
      }
      renderRevisionDetails={() => {
        if (!activeParsed) {
          return null;
        }
        return (
          <div className="space-y-4">
            {activeParsed.validCertification ? (
              <div className="flex items-center gap-2 rounded-md border border-viridian/30 bg-viridian/10 px-3 py-2 text-xs font-medium text-viridian">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                Passes canonical `@shaijo-portfolio/content-schema` Certification validation.
              </div>
            ) : (
              <div
                role="status"
                className="rounded-md border border-amber-700/30 bg-amber-50 p-3 text-xs text-amber-950 space-y-1"
              >
                <p className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  Schema validation warnings on this revision:
                </p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {activeParsed.validationIssues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            <dl className="grid gap-3 sm:grid-cols-2 text-xs">
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Certification Title
                </dt>
                <dd className="mt-0.5 font-semibold text-ink-primary">
                  {activeParsed.title ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Issuing Organization
                </dt>
                <dd className="mt-0.5 text-ink-primary">{activeParsed.issuer ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Display Date &amp; Issue Date
                </dt>
                <dd className="mt-0.5 text-ink-primary">
                  {activeParsed.displayDate ?? '—'}
                  {activeParsed.issueDate && (
                    <span className="ml-1.5 font-mono-tech text-[11px] text-ink-tertiary">
                      ({activeParsed.issueDate})
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                  Credential Verification Link
                </dt>
                <dd className="mt-0.5 break-all text-ink-primary">
                  {safeCredentialUrl ? (
                    <a
                      href={safeCredentialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-accent underline hover:text-accent-hover"
                    >
                      {safeCredentialUrl}
                      <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
                    </a>
                  ) : activeParsed.credentialUrl ? (
                    <span className="font-mono-tech text-red-700">
                      Blocked unsafe URL ({activeParsed.credentialUrl})
                    </span>
                  ) : (
                    'None'
                  )}
                </dd>
              </div>
            </dl>

            <div className="space-y-1 text-xs">
              <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">Focus</p>
              <p className="leading-relaxed text-ink-primary">{activeParsed.focus ?? '—'}</p>
            </div>

            {/* Read-only Certificate Media Summary (M9 boundary preserved) */}
            <div className="space-y-2 rounded-lg border border-border-light bg-paper p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] uppercase tracking-[0.08em] text-ink-primary">
                  <FileImage aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
                  Certificate Media Attachments (Read-Only in M8.3)
                </p>
                <span className="inline-flex items-center gap-1 rounded border border-border-strong bg-surface px-2 py-0.5 font-mono-tech text-[10px] text-ink-tertiary">
                  <Lock aria-hidden="true" className="h-2.5 w-2.5" />
                  Uploads / Promotion in M9
                </span>
              </div>

              {activeLinkedMedia.length === 0 && !activeParsed.inlineMedia ? (
                <p className="text-ink-tertiary">
                  No linked <code className="font-mono-tech">content_revision_media</code> rows or
                  inline <code className="font-mono-tech">media</code> metadata on this revision.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeLinkedMedia.map((media) => (
                    <div
                      key={`${media.mediaAssetId}-${media.usageRole}-${media.sortOrder}`}
                      className="rounded border border-border-light bg-surface px-3 py-2 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-ink-primary">
                          {media.originalFilename ?? media.mediaAssetId}
                        </span>
                        <span className="rounded border border-border-strong bg-paper px-1.5 py-0.5 font-mono-tech text-[10px] uppercase text-ink-secondary">
                          {media.usageRole} · status: {media.status ?? 'unknown'}
                        </span>
                      </div>
                      <p className="font-mono-tech text-[11px] text-ink-tertiary">
                        Asset ID: {media.mediaAssetId}
                        {media.mimeType ? ` · ${media.mimeType}` : ''}
                        {media.width && media.height ? ` · ${media.width}×${media.height}` : ''}
                      </p>
                      {(media.altTextOverride || media.defaultAltText) && (
                        <p className="text-ink-secondary">
                          Alt text: {media.altTextOverride ?? media.defaultAltText}
                        </p>
                      )}
                      {media.publicObjectPath ? (
                        <p className="font-mono-tech text-[11px] text-viridian break-all">
                          Public path: {media.publicObjectPath}
                        </p>
                      ) : media.stagingPresent ? (
                        <p className="text-amber-900">
                          Staged asset present (private staging path intentionally hidden; M9 promotes to public storage).
                        </p>
                      ) : null}
                    </div>
                  ))}

                  {activeParsed.inlineMedia && (
                    <div className="rounded border border-border-light bg-surface px-3 py-2 space-y-1">
                      <p className="font-mono-tech text-[11px] uppercase text-ink-tertiary">
                        Inline Payload Media Reference (Preserved Across Draft Saves)
                      </p>
                      <p className="text-ink-primary">
                        Alt text: {activeParsed.inlineMedia.altText}
                      </p>
                      <p className="font-mono-tech text-[11px] text-ink-secondary break-all">
                        Ref ID: {activeParsed.inlineMedia.id} · URL: {activeParsed.inlineMedia.url}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      }}
    />
  );
}
