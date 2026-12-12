import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { isSafeUrl } from '../../lib/validatePortfolio';
import type { PublishedPortfolioData, ThemeTokens } from '../../types/portfolio';
import { ResumeModal } from '../cv/ResumeModal';
import {
  DEFAULT_SECTION_REGISTRY,
  getRegisteredSectionKeys,
  SectionRenderer,
  type SectionRegistry,
} from '../sections/SectionRenderer';
import { Footer } from './Footer';
import { Navbar } from './Navbar';

interface AllowedThemeCssProperties extends CSSProperties {
  '--bg-paper': string;
  '--bg-stone': string;
  '--bg-surface': string;
  '--bg-prussian': string;
  '--ink-primary': string;
  '--ink-on-dark': string;
  '--accent-blue': string;
  '--accent-blue-hover': string;
}

function buildThemeStyle(tokens: ThemeTokens): AllowedThemeCssProperties {
  return {
    '--bg-paper': tokens.paper,
    '--bg-stone': tokens.stone,
    '--bg-surface': tokens.surface,
    '--bg-prussian': tokens.prussian,
    '--ink-primary': tokens.textPrimary,
    '--ink-on-dark': tokens.textInverse ?? tokens.paper,
    '--accent-blue': tokens.accent,
    '--accent-blue-hover': tokens.accentHover,
  };
}

export interface PortfolioShellProps {
  data: PublishedPortfolioData;
  sectionRegistry?: SectionRegistry;
  children?: ReactNode;
}

export function PortfolioShell({
  data,
  sectionRegistry = DEFAULT_SECTION_REGISTRY,
  children,
}: PortfolioShellProps) {
  const [cvModalOpen, setCvModalOpen] = useState(false);
  const registeredSections = getRegisteredSectionKeys(sectionRegistry);
  const themeStyle = buildThemeStyle(data.sectionConfiguration.theme.tokens);
  const location = useLocation();
  const hasCvUrl = Boolean(
    data.profile.cvAsset.url &&
      isSafeUrl(data.profile.cvAsset.url, { allowRelative: true }),
  );
  const openGeneratedCv =
    !hasCvUrl && data.profile.cvAsset.generatedFallback === true
      ? () => setCvModalOpen(true)
      : undefined;

  useEffect(() => {
    if (children !== undefined || !location.hash) {
      return;
    }

    const targetId = location.hash.slice(1);
    if (!targetId) {
      return;
    }

    const target = document.getElementById(targetId);
    if (target && typeof target.scrollIntoView === 'function') {
      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }, [children, location.hash, data]);

  return (
    <div
      style={themeStyle}
      className="flex min-h-screen flex-col bg-[var(--bg-paper)] text-[var(--ink-primary)]"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--bg-prussian)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <Navbar
        siteSettings={data.siteSettings}
        profile={data.profile}
        navigation={data.navigation}
        socialLinks={data.socialLinks}
        sectionConfiguration={data.sectionConfiguration}
        registeredSections={registeredSections}
        onOpenGeneratedCv={openGeneratedCv}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="no-print flex-1 focus:outline-none"
      >
        {children !== undefined ? (
          children
        ) : (
          <SectionRenderer
            data={data}
            registry={sectionRegistry}
            onOpenGeneratedCv={openGeneratedCv}
          />
        )}
      </main>

      <Footer siteSettings={data.siteSettings} />

      <ResumeModal
        open={cvModalOpen}
        onClose={() => setCvModalOpen(false)}
        data={data}
      />
    </div>
  );
}
