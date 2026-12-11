import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

export interface RepeatableStringListFieldProps {
  readonly idPrefix: string;
  readonly label: string;
  readonly description?: string;
  readonly itemLabel: string;
  readonly addLabel: string;
  readonly placeholder?: string;
  readonly items: readonly string[];
  readonly onChange: (next: string[]) => void;
  readonly disabled?: boolean;
  readonly multiline?: boolean;
}

export function RepeatableStringListField({
  idPrefix,
  label,
  description,
  itemLabel,
  addLabel,
  placeholder,
  items,
  onChange,
  disabled = false,
  multiline = false,
}: RepeatableStringListFieldProps) {
  const safeItems = items.length > 0 ? items : [''];

  const handleUpdate = (index: number, value: string) => {
    onChange(safeItems.map((entry, idx) => (idx === index ? value : entry)));
  };

  const handleAdd = () => {
    onChange([...safeItems, '']);
  };

  const handleRemove = (index: number) => {
    if (safeItems.length <= 1) {
      return;
    }
    onChange(safeItems.filter((_, idx) => idx !== index));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= safeItems.length) {
      return;
    }
    const copy = [...safeItems];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    onChange(copy);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ink-primary">{label}</h3>
          {description && <p className="mt-0.5 text-xs text-ink-secondary">{description}</p>}
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={handleAdd}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-stone disabled:opacity-50"
        >
          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
          {addLabel}
        </button>
      </div>

      <ul className="space-y-2.5">
        {safeItems.map((entry, idx) => {
          const inputId = `${idPrefix}-${idx}`;
          return (
            <li key={inputId} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
              <div className="min-w-0 flex-1">
                <label htmlFor={inputId} className="sr-only">
                  {itemLabel} {idx + 1}
                </label>
                {multiline ? (
                  <textarea
                    id={inputId}
                    rows={2}
                    disabled={disabled}
                    placeholder={placeholder}
                    value={entry}
                    onChange={(e) => handleUpdate(idx, e.target.value)}
                    className="w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                  />
                ) : (
                  <input
                    id={inputId}
                    type="text"
                    disabled={disabled}
                    placeholder={placeholder}
                    value={entry}
                    onChange={(e) => handleUpdate(idx, e.target.value)}
                    className="w-full rounded-lg border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary focus:border-accent focus:outline-none"
                  />
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1 pt-0.5">
                <button
                  type="button"
                  disabled={disabled || idx === 0}
                  aria-label={`Move ${itemLabel} ${idx + 1} up`}
                  onClick={() => handleMove(idx, -1)}
                  className="rounded-lg border border-border-light bg-paper p-2 text-ink-secondary hover:bg-stone hover:text-ink-primary disabled:opacity-40"
                >
                  <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={disabled || idx === safeItems.length - 1}
                  aria-label={`Move ${itemLabel} ${idx + 1} down`}
                  onClick={() => handleMove(idx, 1)}
                  className="rounded-lg border border-border-light bg-paper p-2 text-ink-secondary hover:bg-stone hover:text-ink-primary disabled:opacity-40"
                >
                  <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={disabled || safeItems.length <= 1}
                  aria-label={`Remove ${itemLabel} ${idx + 1}`}
                  onClick={() => handleRemove(idx)}
                  className="rounded-lg border border-border-light bg-paper p-2 text-red-700 hover:bg-red-50 disabled:opacity-40"
                >
                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
