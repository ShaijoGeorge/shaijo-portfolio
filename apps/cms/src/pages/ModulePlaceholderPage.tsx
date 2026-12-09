import { ArrowLeft, CalendarClock, Lock } from 'lucide-react';
import { Link } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { CMS_MODULE_BY_KEY, type CmsModuleKey } from '../lib/cmsModules';
import { CONTENT_TYPE_LABELS } from '../lib/statusSummary';

export interface ModulePlaceholderPageProps {
  readonly moduleKey: Exclude<CmsModuleKey, 'dashboard'>;
}

export function ModulePlaceholderPage({ moduleKey }: ModulePlaceholderPageProps) {
  const moduleDef = CMS_MODULE_BY_KEY[moduleKey];

  return (
    <CmsShell
      pageTitle={moduleDef.label}
      sectionBadge={`Planned · ${moduleDef.plannedMilestone}`}
    >
      <section
        aria-labelledby={`cms-module-${moduleDef.key}-heading`}
        className="overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[var(--shadow-plate)]"
      >
        <div className="bg-prussian px-6 py-7 text-ink-on-dark drafting-grid-dark sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
              <CalendarClock aria-hidden="true" className="h-4 w-4" />
              Scheduled for {moduleDef.plannedMilestone}
            </p>
            <span className="rounded-full border border-white/20 bg-prussian-elevated px-3 py-1 font-mono-tech text-[11px] uppercase tracking-wider text-ink-on-dark-muted">
              Read-only placeholder
            </span>
          </div>

          <h1
            id={`cms-module-${moduleDef.key}-heading`}
            className="mt-2 font-display text-2xl font-bold sm:text-3xl"
          >
            {moduleDef.label}
          </h1>
          <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-ink-on-dark-muted">
            {moduleDef.shortDescription}
          </p>
        </div>

        <div className="space-y-5 p-6 sm:p-8">
          <div className="rounded-lg border border-border-light bg-paper p-4 text-sm text-ink-secondary">
            <div className="flex items-start gap-3">
              <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <div className="space-y-1.5">
                <p className="font-semibold text-ink-primary">
                  Current status: M6.4 Read-Only Navigation Shell
                </p>
                <p className="leading-relaxed">
                  {moduleDef.plannedSummary} Creating, editing, uploading, and publishing controls
                  are intentionally disabled in M6.4.
                </p>
              </div>
            </div>
          </div>

          {moduleDef.relatedContentTypes.length > 0 && (
            <div>
              <h2 className="font-mono-tech text-xs uppercase tracking-[0.12em] text-ink-tertiary">
                Schema Types in Scope
              </h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {moduleDef.relatedContentTypes.map((contentType) => (
                  <li
                    key={contentType}
                    className="rounded-md border border-border-strong bg-paper px-3 py-1 font-mono-tech text-xs text-ink-primary"
                  >
                    {CONTENT_TYPE_LABELS[contentType]} ({contentType})
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-1">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2.5 text-sm font-semibold text-ink-on-dark no-underline transition-colors hover:bg-prussian-elevated motion-reduce:transition-none"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Return to Dashboard
            </Link>
          </div>
        </div>
      </section>
    </CmsShell>
  );
}
