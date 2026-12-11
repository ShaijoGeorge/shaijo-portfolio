import { AlertTriangle, ArrowDown, ArrowUp, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CmsSkillListEntry } from '../../lib/skillsManagement';

export interface CategoryMembershipSelectorProps {
  readonly currentCategoryId: string | null;
  readonly allSkills: readonly CmsSkillListEntry[];
  readonly selectedSkillIds: readonly string[];
  readonly onChange: (nextIds: string[]) => void;
  readonly disabled?: boolean;
}

export function CategoryMembershipSelector({
  currentCategoryId,
  allSkills,
  selectedSkillIds,
  onChange,
  disabled = false,
}: CategoryMembershipSelectorProps) {
  const [skillSearch, setSkillSearch] = useState('');

  const skillById = useMemo(
    () => new Map(allSkills.map((entry) => [entry.item.id, entry])),
    [allSkills],
  );

  const selectedSet = useMemo(() => new Set(selectedSkillIds), [selectedSkillIds]);

  const availableSkills = useMemo(() => {
    const query = skillSearch.trim().toLowerCase();
    return allSkills.filter((entry) => {
      if (selectedSet.has(entry.item.id)) {
        return false;
      }
      if (query.length === 0) {
        return true;
      }
      const haystack = [
        entry.displayName,
        entry.displayProficiency ?? '',
        ...entry.associatedCategoryNames,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [allSkills, selectedSet, skillSearch]);

  const handleAddSkill = (skillId: string) => {
    if (disabled || selectedSet.has(skillId)) {
      return;
    }
    onChange([...selectedSkillIds, skillId]);
  };

  const handleRemoveSkill = (skillId: string) => {
    if (disabled) {
      return;
    }
    onChange(selectedSkillIds.filter((id) => id !== skillId));
  };

  const handleMoveSkill = (index: number, direction: -1 | 1) => {
    if (disabled) {
      return;
    }
    const target = index + direction;
    if (target < 0 || target >= selectedSkillIds.length) {
      return;
    }
    const copy = [...selectedSkillIds];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-ink-primary">
            Assigned Skills ({selectedSkillIds.length})
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Order controls membership display sequence (`skill_category_memberships.sort_order`)
            when this revision is published. Saving a draft records ONLY versioned revision links
            without altering currently published memberships.
          </p>
        </div>
      </div>

      {/* Selected Ordered Skills */}
      {selectedSkillIds.length === 0 ? (
        <div
          role="status"
          className="rounded-lg border border-amber-700/30 bg-amber-50 p-4 text-xs text-amber-950 space-y-1"
        >
          <p className="inline-flex items-center gap-1.5 font-semibold">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
            Empty Category Draft (0 skills assigned)
          </p>
          <p>
            You can save this category as an unpublished draft, but at least one published, visible
            skill must be assigned before publishing to the live portfolio snapshot.
          </p>
        </div>
      ) : (
        <ul aria-label="Assigned skills in category order" className="space-y-2">
          {selectedSkillIds.map((skillId, idx) => {
            const entry = skillById.get(skillId);
            const name = entry?.displayName ?? `Missing skill (${skillId.slice(0, 8)}…)`;
            const isArchived = entry?.item.archived_at != null;
            const isPublishedAndEnabled =
              Boolean(entry?.item.published_revision_id && entry?.item.published_is_enabled) &&
              !isArchived;
            const otherPublishedCats =
              entry?.publishedCategoryNames.filter(
                (_, catIdx) => entry.item.id && catIdx >= 0,
              ) ?? [];

            return (
              <li
                key={skillId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-strong bg-paper px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tech text-xs text-ink-tertiary">
                      #{idx + 1}
                    </span>
                    <span className="font-medium text-sm text-ink-primary">{name}</span>
                    {entry?.displayProficiency && (
                      <span className="rounded border border-border-light bg-surface px-2 py-0.5 font-mono-tech text-[11px] text-ink-secondary">
                        {entry.displayProficiency}
                      </span>
                    )}
                    {!entry ? (
                      <span className="rounded bg-red-100 px-2 py-0.5 font-mono-tech text-[11px] font-medium text-red-900">
                        Missing Record
                      </span>
                    ) : isArchived ? (
                      <span className="rounded bg-stone px-2 py-0.5 font-mono-tech text-[11px] font-medium text-ink-secondary">
                        Archived (Blocks Publish)
                      </span>
                    ) : !isPublishedAndEnabled ? (
                      <span className="rounded bg-amber-100 px-2 py-0.5 font-mono-tech text-[11px] font-medium text-amber-900">
                        {entry.item.published_revision_id
                          ? 'Hidden from Public (Blocks Publish)'
                          : 'Draft Only (Publish Skill First)'}
                      </span>
                    ) : (
                      <span className="rounded border border-viridian/30 bg-viridian/10 px-2 py-0.5 font-mono-tech text-[11px] font-medium text-viridian">
                        Published &amp; Visible
                      </span>
                    )}
                  </div>

                  {entry && entry.associatedCategoryIds.length > 0 && (
                    <p className="font-mono-tech text-[11px] text-ink-tertiary">
                      Categories referencing this skill:{' '}
                      {entry.associatedCategoryIds
                        .filter((cid) => cid !== currentCategoryId)
                        .map((cid, i) => {
                          const catIdx = entry.associatedCategoryIds.indexOf(cid);
                          return (
                            <span key={cid}>
                              {i > 0 ? ', ' : ''}
                              {entry.associatedCategoryNames[catIdx] ?? cid.slice(0, 8)}
                            </span>
                          );
                        })}
                      {entry.associatedCategoryIds.filter((cid) => cid !== currentCategoryId)
                        .length === 0 && 'This category only'}
                    </p>
                  )}

                  {otherPublishedCats.length > 0 && !currentCategoryId && (
                    <span className="sr-only">
                      Also published in {otherPublishedCats.join(', ')}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    onClick={() => handleMoveSkill(idx, -1)}
                    aria-label={`Move ${name} up`}
                    className="rounded-md border border-border-strong bg-surface p-1.5 text-ink-secondary hover:bg-stone hover:text-ink-primary disabled:opacity-40"
                  >
                    <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === selectedSkillIds.length - 1}
                    onClick={() => handleMoveSkill(idx, 1)}
                    aria-label={`Move ${name} down`}
                    className="rounded-md border border-border-strong bg-surface p-1.5 text-ink-secondary hover:bg-stone hover:text-ink-primary disabled:opacity-40"
                  >
                    <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveSkill(skillId)}
                    aria-label={`Remove ${name} from category`}
                    className="rounded-md border border-red-300 bg-red-50 p-1.5 text-red-900 hover:bg-red-100 disabled:opacity-40"
                  >
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Available Skills Pool */}
      <div className="rounded-lg border border-border-light bg-paper p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
            Add Existing Skill ({availableSkills.length} available)
          </h3>
          <div className="relative w-full sm:w-64">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-tertiary"
            />
            <input
              type="search"
              aria-label="Search available skills to add"
              placeholder="Search skills..."
              disabled={disabled}
              value={skillSearch}
              onChange={(e) => setSkillSearch(e.target.value)}
              className="w-full rounded-lg border border-border-strong bg-surface py-1.5 pl-8 pr-3 text-xs text-ink-primary focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {allSkills.length === 0 ? (
          <p className="text-xs text-ink-secondary">
            No Skill records exist yet. Create individual Skill items first under `/skills/new`.
          </p>
        ) : availableSkills.length === 0 ? (
          <p className="text-xs text-ink-secondary">
            {skillSearch.trim().length > 0
              ? 'No unassigned skills match your search.'
              : 'All existing skills are already assigned to this category draft.'}
          </p>
        ) : (
          <ul
            aria-label="Available skills pool"
            className="grid max-h-64 gap-2 overflow-y-auto pr-1 sm:grid-cols-2"
          >
            {availableSkills.map((entry) => {
              const isArchived = entry.item.archived_at != null;
              const isPublishedEnabled =
                Boolean(entry.item.published_revision_id && entry.item.published_is_enabled) &&
                !isArchived;

              return (
                <li
                  key={entry.item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border-light bg-surface px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-primary">{entry.displayName}</p>
                    <p className="truncate font-mono-tech text-[10px] text-ink-tertiary">
                      {entry.displayProficiency ? `${entry.displayProficiency} · ` : ''}
                      {isArchived
                        ? 'Archived (cannot assign)'
                        : isPublishedEnabled
                          ? 'Published & Visible'
                          : entry.item.published_revision_id
                            ? 'Hidden'
                            : 'Draft only'}
                      {entry.associatedCategoryNames.length > 0
                        ? ` · In: ${entry.associatedCategoryNames.join(', ')}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={disabled || isArchived}
                    onClick={() => handleAddSkill(entry.item.id)}
                    aria-label={`Add ${entry.displayName} to category`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-strong bg-paper px-2.5 py-1 font-semibold text-ink-primary hover:bg-stone disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus aria-hidden="true" className="h-3 w-3" />
                    Add
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
