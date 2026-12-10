import { Image as ImageIcon, Link2, Lock, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  PROJECT_MEDIA_USAGE_ROLES,
  type CmsMediaAssetOption,
  type CmsSkillOption,
  type DraftMediaLinkEntry,
  type ProjectMediaUsageRole,
} from '../../lib/projectEditor';

export interface ProjectRelationshipsEditorProps {
  readonly availableSkills: readonly CmsSkillOption[];
  readonly selectedSkillIds: readonly string[];
  readonly onChangeSelectedSkillIds: (next: string[]) => void;
  readonly mediaAssets: readonly CmsMediaAssetOption[];
  readonly mediaLinks: readonly DraftMediaLinkEntry[];
  readonly onChangeMediaLinks: (next: DraftMediaLinkEntry[]) => void;
  readonly disabled?: boolean;
}

const USAGE_ROLE_LABELS: Readonly<Record<ProjectMediaUsageRole, string>> = {
  project_cover: 'Project Cover (project_cover)',
  project_social: 'Social Card (project_social)',
  project_gallery: 'Gallery (project_gallery)',
};

export function ProjectRelationshipsEditor({
  availableSkills,
  selectedSkillIds,
  onChangeSelectedSkillIds,
  mediaAssets,
  mediaLinks,
  onChangeMediaLinks,
  disabled = false,
}: ProjectRelationshipsEditorProps) {
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<ProjectMediaUsageRole>('project_cover');

  const selectedSkillSet = useMemo(() => new Set(selectedSkillIds), [selectedSkillIds]);
  const mediaById = useMemo(
    () => new Map(mediaAssets.map((asset) => [asset.id, asset])),
    [mediaAssets],
  );

  const eligibleAssets = useMemo(
    () => mediaAssets.filter((asset) => asset.isEligibleForProjectImage),
    [mediaAssets],
  );
  const unavailableAssets = useMemo(
    () => mediaAssets.filter((asset) => !asset.isEligibleForProjectImage),
    [mediaAssets],
  );

  const toggleSkill = (skillId: string) => {
    if (disabled) return;
    if (selectedSkillSet.has(skillId)) {
      onChangeSelectedSkillIds(selectedSkillIds.filter((id) => id !== skillId));
    } else {
      onChangeSelectedSkillIds([...selectedSkillIds, skillId]);
    }
  };

  const handleAddMediaLink = () => {
    if (disabled) return;
    const candidateId = selectedAssetId || eligibleAssets[0]?.id;
    if (!candidateId) return;

    const alreadyLinkedSameRole = mediaLinks.some(
      (link) => link.mediaAssetId === candidateId && link.usageRole === selectedRole,
    );
    if (alreadyLinkedSameRole) {
      return;
    }

    onChangeMediaLinks([
      ...mediaLinks,
      {
        mediaAssetId: candidateId,
        usageRole: selectedRole,
        sortOrder: mediaLinks.length,
        altTextOverride: '',
      },
    ]);
  };

  const handleRemoveMediaLink = (index: number) => {
    if (disabled) return;
    const next = mediaLinks
      .filter((_, idx) => idx !== index)
      .map((entry, idx) => ({ ...entry, sortOrder: idx }));
    onChangeMediaLinks(next);
  };

  const handleUpdateAltOverride = (index: number, value: string) => {
    if (disabled) return;
    onChangeMediaLinks(
      mediaLinks.map((entry, idx) =>
        idx === index ? { ...entry, altTextOverride: value } : entry,
      ),
    );
  };

  const activeCandidateId = selectedAssetId || eligibleAssets[0]?.id || '';
  const isDuplicateMediaSelection = Boolean(
    activeCandidateId &&
      mediaLinks.some(
        (link) => link.mediaAssetId === activeCandidateId && link.usageRole === selectedRole,
      ),
  );

  return (
    <div className="space-y-6">
      {/* Normalized Project-to-Skill Links (project_revision_skills) */}
      <div className="rounded-xl border border-border-light bg-paper p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-2 font-display text-base font-bold text-ink-primary">
              <Link2 aria-hidden="true" className="h-4 w-4 text-accent" />
              Normalized Skill Links (project_revision_skills)
            </h3>
            <p className="mt-1 text-xs text-ink-secondary">
              Optional relational cross-references stored per immutable revision. Your{' '}
              <code className="font-mono-tech">ProjectItem.stack</code> list above remains the
              authoritative public display stack.
            </p>
          </div>
          <span className="font-mono-tech text-xs font-medium text-ink-primary">
            {selectedSkillIds.length} linked
          </span>
        </div>

        {availableSkills.length === 0 ? (
          <p className="mt-3 text-xs text-ink-tertiary">
            No active skill records exist yet in <code className="font-mono-tech">content_items</code>.
          </p>
        ) : (
          <ul
            aria-label="Available project skills"
            className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
          >
            {availableSkills.map((skill) => {
              const checked = selectedSkillSet.has(skill.id);
              return (
                <li key={skill.id}>
                  <label
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                      checked
                        ? 'border-accent bg-accent/5 text-ink-primary'
                        : 'border-border-light bg-surface text-ink-secondary hover:border-border-strong'
                    } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleSkill(skill.id)}
                        className="h-4 w-4 rounded border-border-strong text-accent focus:ring-accent"
                      />
                      <span className="truncate font-medium text-ink-primary">{skill.name}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono-tech text-[10px] ${
                        skill.isPublished
                          ? 'bg-viridian/10 text-viridian'
                          : 'bg-stone text-ink-tertiary'
                      }`}
                    >
                      {skill.isPublished ? 'Published' : 'Draft only'}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Revision Media Asset Links (content_revision_media) */}
      <div className="rounded-xl border border-border-light bg-paper p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-2 font-display text-base font-bold text-ink-primary">
              <ImageIcon aria-hidden="true" className="h-4 w-4 text-accent" />
              Revision Media Links (content_revision_media)
            </h3>
            <p className="mt-1 text-xs text-ink-secondary">
              Link existing <code className="font-mono-tech">media_assets</code> to this draft
              revision. Staged assets may be linked on drafts for review, while publishing (M7.5)
              requires promoted <code className="font-mono-tech">public</code> assets. File upload
              and promotion arrive in M9.
            </p>
          </div>
          <span className="font-mono-tech text-xs font-medium text-ink-primary">
            {mediaLinks.length} linked
          </span>
        </div>

        {/* Linked Media List */}
        {mediaLinks.length > 0 ? (
          <ul aria-label="Linked revision media" className="space-y-2.5">
            {mediaLinks.map((link, idx) => {
              const asset = mediaById.get(link.mediaAssetId);
              return (
                <li
                  key={`${link.mediaAssetId}-${link.usageRole}`}
                  className="rounded-lg border border-border-light bg-surface p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono-tech text-xs font-semibold text-ink-primary break-all">
                        {asset ? asset.original_filename : `Asset ${link.mediaAssetId}`}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded border border-border-strong bg-paper px-2 py-0.5 font-mono-tech text-ink-primary">
                          {link.usageRole}
                        </span>
                        {asset && (
                          <span
                            className={`rounded px-2 py-0.5 font-mono-tech font-medium ${
                              asset.status === 'public'
                                ? 'bg-viridian/10 text-viridian'
                                : 'bg-amber-50 text-amber-900 border border-amber-700/20'
                            }`}
                          >
                            {asset.status === 'public'
                              ? 'Promoted public'
                              : `${asset.status} (draft-only)`}
                          </span>
                        )}
                        {asset && (
                          <span className="font-mono-tech text-ink-tertiary">
                            {asset.mime_type}
                            {asset.width && asset.height
                              ? ` · ${asset.width}×${asset.height}`
                              : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleRemoveMediaLink(idx)}
                      aria-label={`Unlink ${asset?.original_filename ?? link.mediaAssetId} (${link.usageRole})`}
                      className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      Unlink
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor={`media-alt-override-${idx}`}
                      className="block font-mono-tech text-[11px] uppercase text-ink-tertiary"
                    >
                      Alt Text Override (optional)
                    </label>
                    <input
                      id={`media-alt-override-${idx}`}
                      type="text"
                      disabled={disabled}
                      value={link.altTextOverride}
                      onChange={(e) => handleUpdateAltOverride(idx, e.target.value)}
                      placeholder={
                        asset?.default_alt_text ?? 'Leave empty to use asset default_alt_text'
                      }
                      className="mt-1 w-full rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-ink-tertiary">
            No <code className="font-mono-tech">media_assets</code> are currently linked to this
            draft revision.
          </p>
        )}

        {/* Add Eligible Media Asset */}
        {eligibleAssets.length > 0 ? (
          <div className="rounded-lg border border-dashed border-border-strong bg-surface p-3.5">
            <p className="font-mono-tech text-[11px] uppercase tracking-wider text-ink-tertiary">
              Attach Eligible Image Asset
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label htmlFor="project-media-asset-select" className="sr-only">
                  Eligible media asset
                </label>
                <select
                  id="project-media-asset-select"
                  disabled={disabled}
                  value={activeCandidateId}
                  onChange={(e) => setSelectedAssetId(e.target.value)}
                  className="w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-xs text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                >
                  {eligibleAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.original_filename} [{asset.status} · {asset.mime_type}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label htmlFor="project-media-role-select" className="sr-only">
                  Media usage role
                </label>
                <select
                  id="project-media-role-select"
                  disabled={disabled}
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as ProjectMediaUsageRole)}
                  className="w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-xs text-ink-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                >
                  {PROJECT_MEDIA_USAGE_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {USAGE_ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <button
                  type="button"
                  disabled={disabled || isDuplicateMediaSelection}
                  onClick={handleAddMediaLink}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-prussian px-3 py-2 text-xs font-semibold text-ink-on-dark hover:bg-prussian-elevated disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  Link asset
                </button>
              </div>
            </div>
            {isDuplicateMediaSelection && (
              <p className="mt-1.5 text-[11px] text-ink-tertiary">
                This asset is already linked under the selected usage role.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-ink-tertiary">
            No eligible public or staged image records exist in <code className="font-mono-tech">media_assets</code>.
          </p>
        )}

        {/* Unavailable Media Assets Notice */}
        {unavailableAssets.length > 0 && (
          <details className="text-xs text-ink-tertiary">
            <summary className="cursor-pointer font-mono-tech hover:text-ink-primary">
              <span className="inline-flex items-center gap-1.5">
                <Lock aria-hidden="true" className="h-3 w-3" />
                {unavailableAssets.length} unavailable media asset(s) excluded by schema/status
              </span>
            </summary>
            <ul className="mt-2 space-y-1 pl-5 list-disc">
              {unavailableAssets.map((asset) => (
                <li key={asset.id}>
                  <code className="font-mono-tech text-ink-secondary">{asset.original_filename}</code>{' '}
                  ({asset.status}) — {asset.unavailabilityReason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
