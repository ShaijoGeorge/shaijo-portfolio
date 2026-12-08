import { useState } from 'react';
import { Award } from 'lucide-react';
import { SECTION_DOM_IDS } from '../../lib/sectionAnchors';
import { isSafeUrl } from '../../lib/validatePortfolio';
import type {
  CertificationItem,
  PublicMediaRef,
  PublishedPortfolioData,
  SectionConfigEntry,
} from '../../types/portfolio';
import { ActionLinkControl } from '../common/ActionLinkControl';

export interface CertificationsSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'certifications'>;
}

function CertificationMedia({ media }: { media: PublicMediaRef }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!isSafeUrl(media.url, { allowRelative: true })) {
    return null;
  }

  const hasError = failedUrl === media.url;

  return (
    <figure className="m-0 mt-3 overflow-hidden rounded-lg border border-[var(--border-light)] bg-[var(--bg-surface)]">
      {hasError ? (
        <div
          role="img"
          aria-label={media.altText}
          className="flex items-center justify-center px-4 py-6 text-center text-xs text-[var(--ink-secondary)]"
        >
          Certificate preview unavailable ({media.altText})
        </div>
      ) : (
        <img
          src={media.url}
          alt={media.altText}
          width={media.width}
          height={media.height}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(media.url)}
          className="max-h-48 w-full object-contain bg-[var(--bg-surface)]"
        />
      )}
      {media.caption ? (
        <figcaption className="border-t border-[var(--border-light)] px-3 py-2 font-mono-tech text-[11px] text-[var(--ink-secondary)]">
          {media.caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

function CertificationCardContent({
  cert,
  className,
}: {
  cert: CertificationItem;
  className: string;
}) {
  return (
    <article className={className}>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start sm:gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <Award
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-blue)]"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold break-words text-[var(--ink-primary)]">
              {cert.title}
            </h3>
            <p className="mt-1 text-sm break-words text-[var(--ink-secondary)]">
              {cert.issuer} · {cert.focus}
            </p>
          </div>
        </div>

        <span className="font-mono-tech self-start shrink-0 rounded border border-[var(--border-light)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)]">
          {cert.displayDate}
        </span>
      </div>

      {cert.media ? <CertificationMedia media={cert.media} /> : null}

      {cert.credentialUrl ? (
        <div className="mt-auto pt-3 pl-7">
          <ActionLinkControl
            destinationType="external"
            destination={cert.credentialUrl}
            openInNewTab
            showExternalIndicator
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
          >
            <span>
              View credential
              <span className="sr-only"> for {cert.title}</span>
            </span>
          </ActionLinkControl>
        </div>
      ) : null}
    </article>
  );
}

export function CertificationsSection({
  data,
  config,
}: CertificationsSectionProps) {
  const sortedCertifications = [...data.certifications].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const isList = config.layoutVariant === 'list';

  return (
    <section
      id={SECTION_DOM_IDS[config.key]}
      data-layout-variant={config.layoutVariant}
      aria-labelledby="certifications-heading"
      className="no-print border-b border-[var(--border-light)] bg-[var(--bg-surface)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <h2
            id="certifications-heading"
            className="font-display text-3xl font-bold text-[var(--ink-primary)] sm:text-4xl"
          >
            Certifications
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--ink-secondary)]">
            Selected certifications and training across cybersecurity, data analytics, cloud AI, and software engineering fundamentals.
          </p>
        </div>

        {sortedCertifications.length === 0 ? (
          <div className="mt-8 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper)] p-8 text-center">
            <p className="font-display text-lg font-bold text-[var(--ink-primary)]">
              No published certifications available
            </p>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Certifications and training records will appear here once published.
            </p>
          </div>
        ) : isList ? (
          <ul className="m-0 mt-8 list-none divide-y divide-[var(--border-light)] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper)] p-0">
            {sortedCertifications.map((cert) => (
              <li key={cert.id} className="min-w-0">
                <CertificationCardContent cert={cert} className="p-5 sm:p-6" />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="m-0 mt-8 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2">
            {sortedCertifications.map((cert) => (
              <li key={cert.id} className="min-w-0">
                <CertificationCardContent
                  cert={cert}
                  className="flex h-full flex-col rounded-xl border border-[var(--border-light)] bg-[var(--bg-paper)] p-5"
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
