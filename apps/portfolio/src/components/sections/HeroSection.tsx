import { useState } from 'react';
import { ArrowDownRight, FileText } from 'lucide-react';
import {
  isDestinationAvailable,
  SECTION_DOM_IDS,
} from '../../lib/sectionAnchors';
import { isSafeUrl } from '../../lib/validatePortfolio';
import type {
  PublishedPortfolioData,
  SectionConfigEntry,
  SectionKey,
} from '../../types/portfolio';
import { ActionLinkControl } from '../common/ActionLinkControl';
import { ResumeModal } from '../cv/ResumeModal';

export interface HeroSectionProps {
  data: PublishedPortfolioData;
  config: SectionConfigEntry<'hero'>;
  registeredSections: ReadonlySet<SectionKey>;
  onOpenGeneratedCv?: () => void;
}

export function HeroSection({
  data,
  config,
  registeredSections,
  onOpenGeneratedCv,
}: HeroSectionProps) {
  const [localCvOpen, setLocalCvOpen] = useState(false);
  const { profile, sectionConfiguration } = data;
  const isCentered = config.layoutVariant === 'centered';

  const portrait =
    profile.portrait && isSafeUrl(profile.portrait.url, { allowRelative: true })
      ? profile.portrait
      : undefined;

  const availableCtas = profile.heroCtas.filter(
    (cta) =>
      cta.enabled &&
      isDestinationAvailable(
        cta.destinationType,
        cta.destination,
        sectionConfiguration,
        registeredSections,
      ),
  );

  const hasCvUrl = Boolean(
    profile.cvAsset.url && isSafeUrl(profile.cvAsset.url, { allowRelative: true }),
  );
  const hasCvFallback = !hasCvUrl && profile.cvAsset.generatedFallback === true;

  const handleOpenCvFallback = () => {
    if (onOpenGeneratedCv) {
      onOpenGeneratedCv();
      return;
    }
    setLocalCvOpen(true);
  };

  const renderCtas = (centered: boolean) => {
      if (availableCtas.length === 0 && !hasCvUrl && !hasCvFallback) {
        return null;
      }

      return (
        <div
          className={`mt-8 flex flex-wrap items-center gap-3.5 ${centered ? 'justify-center' : ''
            }`}
        >
          {availableCtas.map((cta) => {
            const isPrimary = cta.variant === 'primary';
            const buttonClass = isPrimary
              ? 'inline-flex min-h-11 items-center gap-2 rounded-md bg-[var(--accent-blue)] px-5 py-2.5 text-sm font-semibold text-white no-underline transition-colors hover:bg-[var(--accent-blue-hover)]'
              : 'inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]';

            return (
              <ActionLinkControl
                key={cta.id}
                destinationType={cta.destinationType}
                destination={cta.destination}
                openInNewTab={cta.openInNewTab}
                showExternalIndicator={cta.destinationType === 'external'}
                className={buttonClass}
              >
                <span>{cta.label}</span>
                {cta.destinationType === 'anchor' ? (
                  <ArrowDownRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : null}
              </ActionLinkControl>
            );
          })}

          {hasCvUrl && profile.cvAsset.url ? (
            <a
              href={profile.cvAsset.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)] no-underline transition-colors hover:border-[var(--ink-primary)]"
            >
              <FileText className="h-4 w-4 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
              <span>{profile.cvAsset.label}</span>
            </a>
          ) : hasCvFallback ? (
            <button
              type="button"
              onClick={handleOpenCvFallback}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
            >
              <FileText className="h-4 w-4 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
              <span>{profile.cvAsset.label}</span>
            </button>
          ) : null}
        </div>
      );
    };

    const renderFocusAreas = (centered: boolean) => {
      if (profile.focusAreas.length === 0) {
        return null;
      }

      return (
        <div
          className={`mt-10 border-t border-[var(--border-light)] pt-6 ${centered ? 'mx-auto max-w-4xl text-left' : ''
            }`}
        >
          <h2 className="font-mono-tech text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
            Core Engineering Focus
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {profile.focusAreas.map((focus) => (
              <div
                key={focus.id}
                className="rounded-lg border border-[var(--border-light)] bg-[var(--bg-surface)]/85 p-4"
              >
                <h3 className="font-display text-sm font-bold text-[var(--ink-primary)]">
                  {focus.area}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {focus.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      );
    };

    return (
      <section
        id={SECTION_DOM_IDS[config.key]}
        data-layout-variant={config.layoutVariant}
        className="no-print drafting-grid-light relative border-b border-[var(--border-light)] bg-[var(--bg-paper)]"
      >
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 md:py-20">
          {isCentered ? (
            <div className="hero-reveal mx-auto max-w-3xl text-center">
              <div className="flex flex-wrap items-center justify-center gap-2 font-mono-tech text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
                <span>{profile.professionalTitle}</span>
                <span aria-hidden="true">·</span>
                <span>{profile.locationLabel}</span>
                {profile.availabilityLabel ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--accent-viridian)]">
                      {profile.availabilityLabel}
                    </span>
                  </>
                ) : null}
              </div>

              {portrait ? (
                <div className="mx-auto mt-6 h-32 w-32 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-stone)] shadow-[var(--shadow-plate)] sm:h-36 sm:w-36">
                  <img
                    src={portrait.url}
                    alt={portrait.altText}
                    width={portrait.width}
                    height={portrait.height}
                    className="h-full w-full object-cover object-top"
                    loading="eager"
                    decoding="async"
                  />
                </div>
              ) : null}

              <h1 className="font-display mt-6 text-[2.1rem] font-bold leading-[1.06] text-[var(--ink-primary)] sm:text-5xl lg:text-[3.25rem]">
                {profile.headline}
              </h1>

              <p className="mx-auto mt-5 max-w-[64ch] text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
                {profile.subheadline}
              </p>

              {renderCtas(true)}
              {renderFocusAreas(true)}
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 items-center gap-10 lg:gap-12 ${portrait ? 'lg:grid-cols-12' : ''
                }`}
            >
              <div
                className={`hero-reveal min-w-0 ${portrait ? 'lg:col-span-7' : 'max-w-4xl'
                  }`}
              >
                <div className="flex flex-wrap items-center gap-2 font-mono-tech text-xs font-medium tracking-wider text-[var(--ink-tertiary)] uppercase">
                  <span>{profile.professionalTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span>{profile.locationLabel}</span>
                  {profile.availabilityLabel ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--accent-viridian)]">
                        {profile.availabilityLabel}
                      </span>
                    </>
                  ) : null}
                </div>

                <h1 className="font-display mt-4 text-[2.1rem] font-bold leading-[1.06] text-[var(--ink-primary)] sm:text-5xl lg:text-[3.5rem]">
                  {profile.headline}
                </h1>

                <p className="mt-5 max-w-[64ch] text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
                  {profile.subheadline}
                </p>

                {renderCtas(false)}
                {renderFocusAreas(false)}
              </div>

              {portrait ? (
                <div className="min-w-0 lg:col-span-5">
                  <div className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-plate)]">
                    <div className="aspect-[4/4.2] w-full overflow-hidden bg-[var(--bg-stone)]">
                      <img
                        src={portrait.url}
                        alt={portrait.altText}
                        width={portrait.width}
                        height={portrait.height}
                        className="h-full w-full object-cover object-top"
                        loading="eager"
                        decoding="async"
                      />
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
        {!onOpenGeneratedCv && hasCvFallback ? (
          <ResumeModal
            open={localCvOpen}
            onClose={() => setLocalCvOpen(false)}
            data={data}
          />
        ) : null}
      </section>
    );
  }
