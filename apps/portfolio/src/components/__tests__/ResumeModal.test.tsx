// @vitest-environment jsdom
import '../../test/setupDom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { portfolioSource } from '../../lib/portfolioSource';
import type { PublishedPortfolioData } from '../../types/portfolio';
import { buildPlainTextCv, ResumeModal } from '../cv/ResumeModal';
import { PortfolioShell } from '../layout/PortfolioShell';
import { HeroSection } from '../sections/HeroSection';
import { DEFAULT_REGISTERED_SECTIONS } from '../sections/SectionRenderer';

async function loadFixture(): Promise<PublishedPortfolioData> {
  const data = await portfolioSource.getPublishedPortfolio();
  return structuredClone(data);
}

describe('CV / Resume access and generated ResumeModal', () => {
  it('opens generated CV fallback from Navbar and Hero inside PortfolioShell when cvAsset.url is omitted and generatedFallback is true', async () => {
    const data = await loadFixture();

    render(
      <MemoryRouter>
        <PortfolioShell data={data} />
      </MemoryRouter>,
    );

    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    const navCvButton = within(primaryNav).getByRole('button', { name: 'Industry CV' });
    const heroSection = document.getElementById('top')!;
    const heroCvButton = within(heroSection).getByRole('button', { name: 'Industry CV' });

    expect(navCvButton).toBeInTheDocument();
    expect(heroCvButton).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    heroCvButton.focus();
    fireEvent.click(heroCvButton);

    const dialog = screen.getByRole('dialog', { name: 'Industry CV' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveClass('print-cv-root');
    expect(dialog.firstElementChild).toHaveClass('print-cv-sheet');
    expect(document.body.style.overflow).toBe('hidden');

    // Close button receives initial focus
    const closeButton = within(dialog).getByRole('button', { name: 'Close Industry CV' });
    expect(document.activeElement).toBe(closeButton);

    // Tab and Shift+Tab wrap cleanly within dialog focusable controls
    const printButton = within(dialog).getByRole('button', { name: 'Print / Save PDF' });
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(printButton);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(closeButton);

    // Escape closes dialog and restores focus to Hero trigger button & resets overflow
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(heroCvButton);

    // Opening from Navbar also works, and backdrop click closes cleanly
    fireEvent.click(navCvButton);
    const reopenedDialog = screen.getByRole('dialog', { name: 'Industry CV' });
    fireEvent.click(reopenedDialog);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders direct external/relative CV links instead of fallback modal when cvAsset.url is provided', async () => {
    const data = await loadFixture();
    data.profile.cvAsset = {
      id: 'doc-published-cv',
      label: 'Download CV (PDF)',
      url: 'https://example.com/assets/cv.pdf',
      mimeType: 'application/pdf',
      generatedFallback: true,
    };

    render(
      <MemoryRouter>
        <PortfolioShell data={data} />
      </MemoryRouter>,
    );

    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    const navLink = within(primaryNav).getByRole('link', { name: 'Download CV (PDF)' });
    expect(navLink).toHaveAttribute('href', 'https://example.com/assets/cv.pdf');
    expect(navLink).toHaveAttribute('target', '_blank');
    expect(navLink).toHaveAttribute('rel', 'noopener noreferrer');

    const heroLink = within(document.getElementById('top')!).getByRole('link', {
      name: 'Download CV (PDF)',
    });
    expect(heroLink).toHaveAttribute('href', 'https://example.com/assets/cv.pdf');
    expect(screen.queryByRole('button', { name: /CV/i })).not.toBeInTheDocument();
  });

  it('omits CV actions completely when cvAsset.url is absent and generatedFallback is false', async () => {
    const data = await loadFixture();
    data.profile.cvAsset = {
      id: 'doc-disabled-cv',
      label: 'Industry CV',
      mimeType: 'application/pdf',
      generatedFallback: false,
    };

    render(
      <MemoryRouter>
        <PortfolioShell data={data} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Industry CV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Industry CV' })).not.toBeInTheDocument();
  });

  it('supports standalone HeroSection generated CV fallback when rendered outside PortfolioShell', async () => {
    const data = await loadFixture();

    render(
      <MemoryRouter>
        <HeroSection
          data={data}
          config={{ key: 'hero', enabled: true, order: 0, layoutVariant: 'split' }}
          registeredSections={DEFAULT_REGISTERED_SECTIONS}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Industry CV' }));
    expect(screen.getByRole('dialog', { name: 'Industry CV' })).toBeInTheDocument();
  });

  it('generates CV exclusively from validated PublishedPortfolioData, preserves factual dates/7 certifications, and omits missing optional fields', async () => {
    const data = await loadFixture();
    data.profile.displayName = 'Custom Owner Name';
    data.profile.availabilityLabel = 'Available Q1';
    data.education[0].details = undefined;

    render(<ResumeModal open onClose={() => {}} data={data} />);

    const dialog = screen.getByRole('dialog', { name: 'Industry CV' });
    expect(within(dialog).getByRole('heading', { level: 1, name: 'Custom Owner Name' })).toBeInTheDocument();
    expect(within(dialog).getByText('Available Q1')).toBeInTheDocument();
    expect(within(dialog).getByText(data.profile.resumeSummary)).toBeInTheDocument();

    // Confirmed continuous COFSO period and progression preserved without unconfirmed promotion month
    expect(within(dialog).getByText('September 2024 – October 2026')).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /Joined as a Junior Software Engineer and was promoted to Software Engineer after approximately nine months\./,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/Approx\.\s*Jun\s*2025/i)).not.toBeInTheDocument();

    // Education & all 7 certifications preserved without fabricated dates/grades
    expect(
      within(dialog).getByText('Dr. A. P. J. Abdul Kalam University · Indore, India (2020 – 2024)'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/Field of study:/i)).not.toBeInTheDocument();
    for (const cert of data.certifications) {
      expect(
        within(dialog).getByText(`${cert.title} — ${cert.issuer} (${cert.displayDate})`),
      ).toBeInTheDocument();
    }

    const plainText = buildPlainTextCv(data);
    expect(plainText).toContain('Custom Owner Name — Software Developer');
    expect(plainText).toContain('September 2024 – October 2026');
    expect(plainText).toContain(
      'Joined as a Junior Software Engineer and was promoted to Software Engineer after approximately nine months.',
    );
    expect(plainText).not.toMatch(/Approx\.\s*Jun\s*2025/i);
    expect(plainText).toContain('ICT Academy of Kerala (05/2022)');
  });

  it('handles Print / Save PDF class lifecycle with no-print page shell and Clipboard copy feedback', async () => {
    const data = await loadFixture();
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    try {
      render(
        <MemoryRouter>
          <PortfolioShell data={data} />
        </MemoryRouter>,
      );

      expect(screen.getByRole('banner')).toHaveClass('no-print');
      expect(screen.getByRole('main')).toHaveClass('no-print');
      expect(screen.getByRole('contentinfo')).toHaveClass('no-print');

      fireEvent.click(
        within(document.getElementById('top')!).getByRole('button', {
          name: 'Industry CV',
        }),
      );

      const dialog = screen.getByRole('dialog', { name: 'Industry CV' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Print / Save PDF' }));
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(document.body).toHaveClass('printing-cv');

      fireEvent(window, new Event('afterprint'));
      expect(document.body).not.toHaveClass('printing-cv');

      fireEvent.click(within(dialog).getByRole('button', { name: 'Copy Plain Text' }));
      await waitFor(() => {
        expect(writeTextMock).toHaveBeenCalledWith(buildPlainTextCv(data));
        expect(within(dialog).getByText('Copied Text')).toBeInTheDocument();
      });

      // Clipboard rejection fallback
      writeTextMock.mockRejectedValueOnce(new Error('Denied'));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Copied Text' }));
      await waitFor(() => {
        expect(within(dialog).getByText('Clipboard Unavailable')).toBeInTheDocument();
      });
    } finally {
      printSpy.mockRestore();
      document.body.classList.remove('printing-cv');
    }
  });
});
