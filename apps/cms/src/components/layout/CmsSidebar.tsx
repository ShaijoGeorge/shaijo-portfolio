import {
  Award,
  Briefcase,
  Compass,
  FolderKanban,
  GraduationCap,
  Image,
  Layers,
  LayoutDashboard,
  Palette,
  Settings,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { NavLink } from 'react-router';
import {
  CMS_MODULES,
  type CmsModuleDefinition,
  type CmsModuleGroup,
  type CmsModuleKey,
} from '../../lib/cmsModules';
import { CmsBrandMark } from './CmsFrame';

const MODULE_ICONS: Readonly<Record<CmsModuleKey, LucideIcon>> = {
  dashboard: LayoutDashboard,
  projects: FolderKanban,
  experience: Briefcase,
  skills: Layers,
  education: GraduationCap,
  certifications: Award,
  media: Image,
  appearance: Palette,
  navigation: Compass,
  settings: Settings,
};

const GROUP_HEADINGS: readonly { readonly key: CmsModuleGroup; readonly label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'content', label: 'Content Modules' },
  { key: 'studio', label: 'Studio & Configuration' },
];

export interface CmsSidebarProps {
  onNavigate?: () => void;
  navLabel?: string;
}

function SidebarNavItem({
  moduleItem,
  onNavigate,
}: {
  moduleItem: CmsModuleDefinition;
  onNavigate?: () => void;
}) {
  const Icon = MODULE_ICONS[moduleItem.key];

  return (
    <li>
      <NavLink
        to={moduleItem.path}
        end={moduleItem.path === '/'}
        onClick={onNavigate}
        className={({ isActive }) =>
          [
            'group flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium no-underline transition-colors motion-reduce:transition-none',
            isActive
              ? 'bg-prussian text-ink-on-dark shadow-xs'
              : 'text-ink-secondary hover:bg-stone hover:text-ink-primary',
          ].join(' ')
        }
      >
        {({ isActive }) => (
          <>
            <span className="flex min-w-0 items-center gap-2.5">
              <Icon
                aria-hidden="true"
                className={
                  isActive
                    ? 'h-4 w-4 shrink-0 text-viridian-light'
                    : 'h-4 w-4 shrink-0 text-ink-tertiary group-hover:text-ink-primary'
                }
              />
              <span className="truncate">{moduleItem.label}</span>
            </span>
            <span
              className={[
                'shrink-0 rounded px-1.5 py-0.5 font-mono-tech text-[10px] uppercase tracking-wider',
                isActive
                  ? 'bg-prussian-elevated text-ink-on-dark-muted'
                  : 'bg-paper text-ink-tertiary border border-border-light',
              ].join(' ')}
            >
              {moduleItem.plannedMilestone}
            </span>
          </>
        )}
      </NavLink>
    </li>
  );
}

export function CmsSidebar({ onNavigate, navLabel = 'CMS module navigation' }: CmsSidebarProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border-light px-5 py-4">
        <CmsBrandMark homeTo="/" />
      </div>

      <nav aria-label={navLabel} className="flex-1 overflow-y-auto px-3 py-5">
        <div className="space-y-6">
          {GROUP_HEADINGS.map((group) => {
            const groupModules = CMS_MODULES.filter((mod) => mod.group === group.key);
            if (groupModules.length === 0) {
              return null;
            }

            const headingId = `cms-nav-group-${group.key}`;
            return (
              <section key={group.key} aria-labelledby={headingId}>
                <h2
                  id={headingId}
                  className="px-3 font-mono-tech text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-tertiary"
                >
                  {group.label}
                </h2>
                <ul className="mt-2 space-y-1">
                  {groupModules.map((mod) => (
                    <SidebarNavItem key={mod.key} moduleItem={mod} onNavigate={onNavigate} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-border-light bg-paper/70 px-4 py-3.5">
        <div className="flex items-start gap-2.5 text-xs text-ink-secondary">
          <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-viridian" />
          <div>
            <p className="font-medium text-ink-primary">Read-only studio overview</p>
            <p className="mt-0.5 font-mono-tech text-[11px] text-ink-tertiary">
              M6.4 · Protected by RLS
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
