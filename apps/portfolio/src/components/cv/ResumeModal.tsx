import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Printer, X } from 'lucide-react';
import { isSafeUrl } from '../../lib/validatePortfolio';
import type {
  EducationItem,
  PublishedPortfolioData,
} from '../../types/portfolio';

export interface ResumeModalProps {
  open: boolean;
  onClose: () => void;
  data: PublishedPortfolioData;
}

function shouldShowDistinctFieldOfStudy(item: EducationItem): boolean {
  if (!item.fieldOfStudy) {
    return false;
  }
  const normalizedField = item.fieldOfStudy.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!normalizedField) {
    return false;
  }
  const normalizedDegree = item.degree.replace(/\s+/g, ' ').trim().toLowerCase();
  const escapedField = normalizedField.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return !new RegExp(`(?:^|[^a-z0-9])${escapedField}(?:$|[^a-z0-9])`).test(
    normalizedDegree,
  );
}

function getOrderedCvData(data: PublishedPortfolioData) {
  const sortedExperience = [...data.experience].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const sortedProjects = [...data.projects].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const featuredProjects = sortedProjects.filter((project) => project.featured);
  const selectedProjects =
    featuredProjects.length > 0 ? featuredProjects : sortedProjects.slice(0, 4);

  const sortedSkillCategories = [...data.skillCategories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({
      ...category,
      skills: [...category.skills].sort((a, b) => a.sortOrder - b.sortOrder),
    }));

  const sortedEducation = [...data.education].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const sortedCertifications = [...data.certifications].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  const profileUrls: { label: string; url: string }[] = [];
  const seenUrls = new Set<string>();
  for (const link of [...data.socialLinks, ...data.contactLinks]
    .filter((item) => item.enabled)
    .sort((a, b) => a.sortOrder - b.sortOrder)) {
    if (!isSafeUrl(link.url, { allowMailto: true }) || seenUrls.has(link.url)) {
      continue;
    }
    seenUrls.add(link.url);
    profileUrls.push({
      label: link.platform || link.label,
      url: link.url,
    });
  }

  return {
    sortedExperience,
    selectedProjects,
    sortedSkillCategories,
    sortedEducation,
    sortedCertifications,
    profileUrls,
  };
}

export function buildPlainTextCv(data: PublishedPortfolioData): string {
  const { profile } = data;
  const {
    sortedExperience,
    selectedProjects,
    sortedSkillCategories,
    sortedEducation,
    sortedCertifications,
    profileUrls,
  } = getOrderedCvData(data);

  const metaLine = [
    profile.locationLabel,
    profile.availabilityLabel,
    ...profileUrls.map((link) => `${link.label}: ${link.url}`),
  ]
    .filter((part): part is string => Boolean(part))
    .join(' | ');

  const lines: string[] = [
    `${profile.displayName} — ${profile.professionalTitle}`,
    metaLine,
    '',
    'SUMMARY',
    profile.resumeSummary,
  ];

  if (sortedExperience.length > 0) {
    lines.push('', 'EXPERIENCE');
    for (const exp of sortedExperience) {
      const orgParts = [exp.company, exp.location, exp.employmentType]
        .filter((part): part is string => Boolean(part))
        .join(' · ');
      lines.push(`${exp.roleTitle} — ${orgParts} (${exp.periodLabel})`);
      lines.push(exp.summary);
      for (const highlight of exp.highlights) {
        lines.push(`- ${highlight}`);
      }
      lines.push('');
    }
  }

  if (selectedProjects.length > 0) {
    lines.push('SELECTED PROJECTS');
    for (const project of selectedProjects) {
      const stackText = project.stack.slice(0, 5).join(', ');
      lines.push(
        `${project.title} — ${project.subtitle}${stackText ? ` (${stackText})` : ''}`,
      );
      lines.push(project.summary);
      for (const item of project.architectureHighlights) {
        lines.push(`- ${item}`);
      }
      lines.push('');
    }
  }

  if (sortedSkillCategories.length > 0) {
    lines.push('TECHNICAL SKILLS');
    for (const category of sortedSkillCategories) {
      const items = category.skills.map((skill) =>
        skill.proficiencyLabel
          ? `${skill.name} (${skill.proficiencyLabel})`
          : skill.name,
      );
      lines.push(`${category.name}: ${items.join(', ')}`);
    }
    lines.push('');
  }

  if (sortedEducation.length > 0) {
    lines.push('EDUCATION');
    for (const edu of sortedEducation) {
      lines.push(
        `${edu.degree} — ${edu.institution}, ${edu.location} (${edu.periodLabel})`,
      );
      if (shouldShowDistinctFieldOfStudy(edu)) {
        lines.push(`Field of study: ${edu.fieldOfStudy}`);
      }
      if (edu.details) {
        lines.push(edu.details);
      }
    }
    lines.push('');
  }

  if (sortedCertifications.length > 0) {
    lines.push('CERTIFICATIONS');
    for (const cert of sortedCertifications) {
      lines.push(
        `- ${cert.title} — ${cert.issuer} (${cert.displayDate}) · ${cert.focus}`,
      );
    }
  }

  return lines.join('\n').trim();
}

export function ResumeModal({ open, onClose, data }: ResumeModalProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>(
    'idle',
  );
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const printTimeoutRef = useRef<number | null>(null);

  const cleanupPrintState = useCallback(() => {
    if (typeof document !== 'undefined') {
      document.body.classList.remove('printing-cv');
    }
    if (printTimeoutRef.current !== null) {
      window.clearTimeout(printTimeoutRef.current);
      printTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'Tab' && sheetRef.current) {
        const focusable = Array.from(
          sheetRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) {
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      cleanupPrintState();
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open, onClose, cleanupPrintState]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const { profile } = data;
  const {
    sortedExperience,
    selectedProjects,
    sortedSkillCategories,
    sortedEducation,
    sortedCertifications,
    profileUrls,
  } = getOrderedCvData(data);

  const handlePrintCv = () => {
    cleanupPrintState();
    document.body.classList.add('printing-cv');
    const handleAfterPrint = () => {
      cleanupPrintState();
      window.removeEventListener('afterprint', handleAfterPrint);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    window.print();
    printTimeoutRef.current = window.setTimeout(() => {
      window.removeEventListener('afterprint', handleAfterPrint);
      cleanupPrintState();
    }, 1000);
  };

  const handleCopyPlainText = async () => {
    const plainText = buildPlainTextCv(data);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(plainText);
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 2200);
    } catch {
      setCopyStatus('error');
      window.setTimeout(() => setCopyStatus('idle'), 2500);
    }
  };

  const modalContent = (
    <div
      className="print-cv-root fixed inset-0 z-50 overflow-y-auto bg-[#071538]/70 p-4 backdrop-blur-xs sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cv-modal-heading"
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        className="print-cv-sheet mx-auto max-w-4xl rounded-xl border border-[var(--border-strong)] bg-white p-6 text-[var(--ink-primary)] shadow-2xl sm:p-10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-light)] pb-4">
          <div className="min-w-0">
            <h2
              id="cv-modal-heading"
              className="font-display text-lg font-bold text-[var(--ink-primary)]"
            >
              {profile.cvAsset.label}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Generated from published portfolio records — print or save as A4 PDF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrintCv}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md bg-[var(--accent-blue)] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-blue-hover)]"
            >
              <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>

            <button
              type="button"
              onClick={handleCopyPlainText}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
            >
              {copyStatus === 'copied' ? (
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-viridian)]"
                  aria-hidden="true"
                />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {copyStatus === 'copied'
                  ? 'Copied Text'
                  : copyStatus === 'error'
                    ? 'Clipboard Unavailable'
                    : 'Copy Plain Text'}
              </span>
            </button>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label={`Close ${profile.cvAsset.label}`}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-[var(--border-light)] bg-white text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <p role="status" aria-live="polite" className="sr-only">
          {copyStatus === 'copied'
            ? 'CV plain text copied to clipboard.'
            : copyStatus === 'error'
              ? 'Clipboard unavailable. Use Print / Save PDF instead.'
              : ''}
        </p>

        <div className="space-y-6 text-[var(--ink-primary)]">
          <header className="border-b-2 border-[var(--ink-primary)] pb-4">
            <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--ink-primary)]">
              {profile.displayName}
            </h1>
            <p className="mt-1 text-sm font-semibold text-[var(--accent-blue)]">
              {profile.professionalTitle}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-secondary)]">
              <span>{profile.locationLabel}</span>
              {profile.availabilityLabel ? (
                <span>{profile.availabilityLabel}</span>
              ) : null}
              {profileUrls.map((link) => (
                <span key={link.url}>{link.url.replace(/^https?:\/\//, '')}</span>
              ))}
            </div>
          </header>

          <section aria-labelledby="cv-summary-heading">
            <h3
              id="cv-summary-heading"
              className="font-display border-b border-[var(--border-light)] pb-1 text-sm font-bold tracking-wider text-[var(--bg-prussian)] uppercase"
            >
              Summary
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)] sm:text-sm">
              {profile.resumeSummary}
            </p>
          </section>

          {sortedExperience.length > 0 ? (
            <section aria-labelledby="cv-experience-heading">
              <h3
                id="cv-experience-heading"
                className="font-display border-b border-[var(--border-light)] pb-1 text-sm font-bold tracking-wider text-[var(--bg-prussian)] uppercase"
              >
                Experience
              </h3>
              <div className="mt-3 space-y-4">
                {sortedExperience.map((exp) => {
                  const orgMeta = [exp.company, exp.location, exp.employmentType]
                    .filter((part): part is string => Boolean(part))
                    .join(' · ');

                  return (
                    <div key={exp.id}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-sm font-bold text-[var(--ink-primary)]">
                          {exp.roleTitle}{' '}
                          <span className="font-semibold text-[var(--ink-secondary)]">
                            — {orgMeta}
                          </span>
                        </div>
                        <span className="font-mono-tech text-xs text-[var(--ink-secondary)]">
                          {exp.periodLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                        {exp.summary}
                      </p>
                      {exp.highlights.length > 0 ? (
                        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {exp.highlights.map((bullet) => (
                            <li key={bullet}>{bullet}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {selectedProjects.length > 0 ? (
            <section aria-labelledby="cv-projects-heading">
              <h3
                id="cv-projects-heading"
                className="font-display border-b border-[var(--border-light)] pb-1 text-sm font-bold tracking-wider text-[var(--bg-prussian)] uppercase"
              >
                Selected Engineering Projects
              </h3>
              <div className="mt-3 space-y-3">
                {selectedProjects.map((project) => (
                  <div key={project.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="text-sm font-bold text-[var(--ink-primary)]">
                        {project.title}{' '}
                        <span className="font-medium text-[var(--ink-secondary)]">
                          — {project.subtitle}
                        </span>
                      </div>
                      {project.stack.length > 0 ? (
                        <span className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                          {project.stack.slice(0, 5).join(' · ')}
                        </span>
                      ) : null}
                    </div>
                    {project.architectureHighlights.length > 0 ? (
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {project.architectureHighlights.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {sortedSkillCategories.length > 0 ||
          sortedEducation.length > 0 ||
          sortedCertifications.length > 0 ? (
            <section className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {sortedSkillCategories.length > 0 ? (
                <div>
                  <h3 className="font-display border-b border-[var(--border-light)] pb-1 text-sm font-bold tracking-wider text-[var(--bg-prussian)] uppercase">
                    Technical Skills
                  </h3>
                  <div className="mt-2 space-y-1.5 text-xs text-[var(--ink-secondary)]">
                    {sortedSkillCategories.map((category) => (
                      <p key={category.id}>
                        <strong className="text-[var(--ink-primary)]">
                          {category.name}:
                        </strong>{' '}
                        {category.skills
                          .map((skill) =>
                            skill.proficiencyLabel
                              ? `${skill.name} (${skill.proficiencyLabel})`
                              : skill.name,
                          )
                          .join(', ')}
                      </p>
                    ))}
                  </div>
                </div>
              ) : null}

              {sortedEducation.length > 0 || sortedCertifications.length > 0 ? (
                <div>
                  <h3 className="font-display border-b border-[var(--border-light)] pb-1 text-sm font-bold tracking-wider text-[var(--bg-prussian)] uppercase">
                    Education &amp; Certifications
                  </h3>
                  <div className="mt-2 space-y-2 text-xs text-[var(--ink-secondary)]">
                    {sortedEducation.map((edu) => (
                      <div key={edu.id}>
                        <p className="font-bold text-[var(--ink-primary)]">
                          {edu.degree}
                        </p>
                        <p>
                          {edu.institution} · {edu.location} ({edu.periodLabel})
                        </p>
                        {shouldShowDistinctFieldOfStudy(edu) ? (
                          <p>Field of study: {edu.fieldOfStudy}</p>
                        ) : null}
                        {edu.details ? <p>{edu.details}</p> : null}
                      </div>
                    ))}

                    {sortedCertifications.length > 0 ? (
                      <ul className="mt-2 list-disc space-y-1 pl-4">
                        {sortedCertifications.map((cert) => (
                          <li key={cert.id}>
                            {cert.title} — {cert.issuer} ({cert.displayDate})
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
