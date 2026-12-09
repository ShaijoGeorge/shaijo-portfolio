import { useState, type ComponentType } from 'react';
import { isSafeUrl, type DiagramKey, type ProjectItem } from '@shaijo-portfolio/content-schema';
import { Layers } from 'lucide-react';
import { EzquelaDiagram } from './diagrams/EzquelaDiagram.tsx';
import { ParamparaDiagram } from './diagrams/ParamparaDiagram.tsx';

export const DIAGRAM_REGISTRY: Readonly<Record<DiagramKey, ComponentType>> = {
  ezquela: EzquelaDiagram,
  parampara: ParamparaDiagram,
};

export interface ProjectMediaProps {
  readonly project: ProjectItem;
  readonly loading?: 'eager' | 'lazy';
  readonly className?: string;
}

export function ProjectMedia({
  project,
  loading = 'lazy',
  className = '',
}: ProjectMediaProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const safeCoverMedia =
    project.coverMedia && isSafeUrl(project.coverMedia.url, { allowRelative: true })
      ? project.coverMedia
      : undefined;

  const canShowImage = Boolean(safeCoverMedia && failedUrl !== safeCoverMedia.url);
  const DiagramComponent = project.diagramKey
    ? DIAGRAM_REGISTRY[project.diagramKey]
    : undefined;

  if (canShowImage && safeCoverMedia) {
    const aspectRatio =
      safeCoverMedia.width && safeCoverMedia.height
        ? `${safeCoverMedia.width} / ${safeCoverMedia.height}`
        : '16 / 9';

    return (
      <figure
        className={`m-0 flex h-full w-full flex-col justify-center bg-[var(--bg-stone)] p-4 sm:p-6 ${className}`}
      >
        <div
          style={{ aspectRatio }}
          className="mx-auto w-full overflow-hidden rounded-lg border border-[var(--border-light)] bg-[var(--bg-surface)]"
        >
          <img
            src={safeCoverMedia.url}
            alt={safeCoverMedia.altText}
            width={safeCoverMedia.width}
            height={safeCoverMedia.height}
            loading={loading}
            decoding="async"
            onError={() => setFailedUrl(safeCoverMedia.url)}
            className="h-full w-full object-contain"
          />
        </div>
        {safeCoverMedia.caption ? (
          <figcaption className="mt-2.5 text-center font-mono-tech text-xs text-[var(--ink-secondary)]">
            {safeCoverMedia.caption}
          </figcaption>
        ) : null}
      </figure>
    );
  }

  if (DiagramComponent) {
    return (
      <div className={`flex h-full w-full ${className}`}>
        <DiagramComponent />
      </div>
    );
  }

  return (
    <div
      className={`drafting-grid-light flex h-full min-h-[220px] w-full flex-col justify-between bg-[var(--bg-stone)] p-6 text-[var(--ink-primary)] sm:p-8 ${className}`}
      aria-label={`${project.title} architecture overview`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)]">
          {project.category}
        </span>
        <Layers className="h-4 w-4 text-[var(--accent-blue)]" aria-hidden="true" />
      </div>

      <div className="my-4">
        <p className="font-display text-xl font-bold text-[var(--ink-primary)]">
          {project.title}
        </p>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">{project.subtitle}</p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {project.stack.slice(0, 4).map((tech) => (
          <span
            key={tech}
            className="font-mono-tech rounded border border-[var(--border-light)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--ink-primary)]"
          >
            {tech}
          </span>
        ))}
      </div>
    </div>
  );
}
