import { Archive, CheckCircle2, EyeOff, FileEdit, AlertTriangle } from 'lucide-react';
import type { ClassifiedContentItem } from '../../lib/statusSummary';

export interface ProjectLifecycleBadgesProps {
  readonly status: ClassifiedContentItem;
  readonly hasMalformedPayload?: boolean;
}

export function ProjectLifecycleBadges({
  status,
  hasMalformedPayload = false,
}: ProjectLifecycleBadgesProps) {
  let primaryBadge: React.ReactNode;

  switch (status.primaryStatus) {
    case 'published_enabled':
      primaryBadge = (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-viridian/30 bg-viridian/10 px-2.5 py-0.5 text-xs font-semibold text-viridian">
          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
          Published
        </span>
      );
      break;
    case 'published_disabled':
      primaryBadge = (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-700/30 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
          <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />
          Published · Hidden
        </span>
      );
      break;
    case 'draft_only':
      primaryBadge = (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent">
          <FileEdit aria-hidden="true" className="h-3.5 w-3.5" />
          Draft only
        </span>
      );
      break;
    case 'archived':
      primaryBadge = (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-stone px-2.5 py-0.5 text-xs font-semibold text-ink-secondary">
          <Archive aria-hidden="true" className="h-3.5 w-3.5" />
          Archived
        </span>
      );
      break;
    default:
      primaryBadge = (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-900">
          <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
          {status.statusLabel}
        </span>
      );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {primaryBadge}
      {status.hasPendingDraftChanges && (
        <span className="inline-flex items-center rounded-full border border-amber-700/30 bg-amber-50 px-2.5 py-0.5 font-mono-tech text-[11px] font-semibold text-amber-900">
          Draft changes pending
        </span>
      )}
      {hasMalformedPayload && (
        <span className="inline-flex items-center rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 font-mono-tech text-[11px] font-semibold text-red-900">
          Schema warning
        </span>
      )}
    </div>
  );
}

export interface RevisionPointerBadgesProps {
  readonly isDraftPointer: boolean;
  readonly isPublishedPointer: boolean;
}

export function RevisionPointerBadges({
  isDraftPointer,
  isPublishedPointer,
}: RevisionPointerBadgesProps) {
  if (!isDraftPointer && !isPublishedPointer) {
    return (
      <span className="inline-flex items-center rounded-md border border-border-light bg-paper px-2 py-0.5 font-mono-tech text-[11px] text-ink-tertiary">
        Historical
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {isDraftPointer && (
        <span className="inline-flex items-center rounded-md border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-accent">
          Draft pointer
        </span>
      )}
      {isPublishedPointer && (
        <span className="inline-flex items-center rounded-md border border-viridian/30 bg-viridian/10 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-viridian">
          Published pointer
        </span>
      )}
    </div>
  );
}
