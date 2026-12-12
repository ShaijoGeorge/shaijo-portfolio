import {
  DEFAULT_SECTION_CONFIGURATION,
  DEFAULT_THEME_CONFIGURATION,
  SECTION_KEYS,
  SECTION_LAYOUT_VARIANTS,
  PROJECT_CARD_VARIANTS,
  CASE_STUDY_VARIANTS,
  validateSectionConfiguration,
  validateThemeTokens,
  type SectionKey,
  type SectionConfigEntry,
  type SectionConfiguration,
  type ThemeTokens,
} from '@shaijo-portfolio/content-schema';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronRight, Loader2, Save } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CmsShell } from '../components/layout/CmsShell';
import { PublishWorkflowPanel } from '../components/projects/PublishWorkflowPanel';
import {
  fetchContentItemsWithActiveRevisions,
  saveContentDraftChecked,
  type CmsContentItemRow,
  type CmsContentRevisionRow,
} from '../lib/contentQueries';
import { useAuth } from '../hooks/useAuth';

// ─── Types ───────────────────────────────────────────────────────────────────

interface EditorSection {
  key: SectionKey;
  enabled: boolean;
  layoutVariant: string;
}

// Token keys that must always be present (textInverse is optional in schema
// but we include it here for editing — the validator accepts its absence for
// backward compatibility with configurations saved without it).
const TOKEN_KEYS: (keyof ThemeTokens)[] = [
  'accent',
  'accentHover',
  'paper',
  'stone',
  'surface',
  'prussian',
  'textPrimary',
  'textInverse',
];

const TOKEN_LABELS: Record<keyof ThemeTokens, string> = {
  accent: 'Accent',
  accentHover: 'Accent (hover)',
  paper: 'Paper',
  stone: 'Stone',
  surface: 'Surface',
  prussian: 'Prussian',
  textPrimary: 'Text primary',
  textInverse: 'Text inverse (on dark)',
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function payloadToEditorSections(payload: SectionConfiguration): EditorSection[] {
  const byKey = new Map(payload.sections.map((s) => [s.key, s]));
  return SECTION_KEYS.map((key) => {
    const existing = byKey.get(key);
    const defaultEntry = DEFAULT_SECTION_CONFIGURATION.sections.find((s) => s.key === key);
    return {
      key,
      enabled: existing?.enabled ?? false,
      layoutVariant:
        existing?.layoutVariant ??
        (defaultEntry?.layoutVariant as string | undefined) ??
        (SECTION_LAYOUT_VARIANTS[key][0] as string),
    };
  });
}

function payloadToEditorTokens(payload: SectionConfiguration): Record<keyof ThemeTokens, string> {
  const src = payload.theme.tokens;
  const defaults = DEFAULT_THEME_CONFIGURATION.tokens;
  const result: Record<string, string> = {};
  for (const key of TOKEN_KEYS) {
    result[key] = src[key] ?? defaults[key] ?? '';
  }
  return result as Record<keyof ThemeTokens, string>;
}

function buildSectionConfiguration(
  sections: EditorSection[],
  tokens: Record<keyof ThemeTokens, string>,
  cardVariant: string,
  caseStudyVariant: string,
): SectionConfiguration {
  const tokenPayload: ThemeTokens = {
    accent: tokens.accent,
    accentHover: tokens.accentHover,
    paper: tokens.paper,
    stone: tokens.stone,
    surface: tokens.surface,
    prussian: tokens.prussian,
    textPrimary: tokens.textPrimary,
  };
  if (tokens.textInverse) {
    tokenPayload.textInverse = tokens.textInverse;
  }

  return {
    sections: sections.map((s, i) => ({
      key: s.key,
      enabled: s.enabled,
      order: i,
      layoutVariant: s.layoutVariant as SectionConfigEntry['layoutVariant'],
    })),
    theme: {
      preset: DEFAULT_THEME_CONFIGURATION.preset,
      typography: DEFAULT_THEME_CONFIGURATION.typography,
      tokens: tokenPayload,
    },
    projectPresentation: {
      cardVariant: cardVariant as SectionConfiguration['projectPresentation']['cardVariant'],
      caseStudyVariant:
        caseStudyVariant as SectionConfiguration['projectPresentation']['caseStudyVariant'],
    },
  };
}

function isValidHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

// ─── Component ───────────────────────────────────────────────────────────────

export function AppearancePage() {
  const { client, status, retryOwnerVerification } = useAuth();

  const [item, setItem] = useState<CmsContentItemRow | null>(null);
  const [draftRevision, setDraftRevision] = useState<CmsContentRevisionRow | null>(null);
  const [publishedRevision, setPublishedRevision] = useState<CmsContentRevisionRow | null>(null);

  const [sections, setSections] = useState<EditorSection[]>(
    payloadToEditorSections(DEFAULT_SECTION_CONFIGURATION),
  );
  const [tokens, setTokens] = useState<Record<keyof ThemeTokens, string>>(
    payloadToEditorTokens(DEFAULT_SECTION_CONFIGURATION),
  );
  const [cardVariant, setCardVariant] = useState<string>(
    DEFAULT_SECTION_CONFIGURATION.projectPresentation.cardVariant,
  );
  const [caseStudyVariant, setCaseStudyVariant] = useState<string>(
    DEFAULT_SECTION_CONFIGURATION.projectPresentation.caseStudyVariant,
  );

  const [loadingState, setLoadingState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const inFlightRef = useRef(false);

  // ── Load ──────────────────────────────────────────────────────────────────

  const load = async () => {
    if (!client || status !== 'authorized_owner') return;
    setLoadingState('loading');
    setLoadError('');

    const result = await fetchContentItemsWithActiveRevisions(
      client,
      'section_configuration',
      'appearance configuration',
    );

    if (!result.ok) {
      setLoadError(result.error.message);
      if (result.error.kind === 'auth_invalid') retryOwnerVerification();
      setLoadingState('error');
      return;
    }

    const activeItems = result.items.filter((i) => !i.archived_at);
    const foundItem = activeItems[0] ?? null;

    setItem(foundItem);

    if (foundItem) {
      const draft = foundItem.draft_revision_id
        ? result.revisionsById.get(foundItem.draft_revision_id) ?? null
        : null;
      const published = foundItem.published_revision_id
        ? result.revisionsById.get(foundItem.published_revision_id) ?? null
        : null;
      setDraftRevision(draft);
      setPublishedRevision(published);

      if (draft?.payload && typeof draft.payload === 'object' && !Array.isArray(draft.payload)) {
        try {
          const parsed = validateSectionConfiguration(draft.payload);
          setSections(payloadToEditorSections(parsed));
          setTokens(payloadToEditorTokens(parsed));
          setCardVariant(parsed.projectPresentation.cardVariant);
          setCaseStudyVariant(parsed.projectPresentation.caseStudyVariant);
        } catch {
          // Payload exists but failed validation — still load it into the editor
          // so the owner can correct it.
          const raw = draft.payload as Partial<SectionConfiguration>;
          if (raw.sections) {
            const partial = raw as SectionConfiguration;
            setSections(payloadToEditorSections(partial));
            if (raw.theme?.tokens) setTokens(payloadToEditorTokens(partial));
            if (raw.projectPresentation) {
              setCardVariant(raw.projectPresentation.cardVariant ?? cardVariant);
              setCaseStudyVariant(raw.projectPresentation.caseStudyVariant ?? caseStudyVariant);
            }
          }
        }
      }
    } else {
      // No item yet — editor stays at defaults, waiting for explicit init action.
      setDraftRevision(null);
      setPublishedRevision(null);
      setSections(payloadToEditorSections(DEFAULT_SECTION_CONFIGURATION));
      setTokens(payloadToEditorTokens(DEFAULT_SECTION_CONFIGURATION));
      setCardVariant(DEFAULT_SECTION_CONFIGURATION.projectPresentation.cardVariant);
      setCaseStudyVariant(DEFAULT_SECTION_CONFIGURATION.projectPresentation.caseStudyVariant);
    }

    setSaveMessage('');
    setSaveError('');
    setValidationErrors([]);
    setLoadingState('ready');
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, status]);

  // ── Validation ────────────────────────────────────────────────────────────

  const validate = (): { errors: string[]; payload: SectionConfiguration | null } => {
    const errors: string[] = [];

    for (const key of TOKEN_KEYS) {
      if (key === 'textInverse' && !tokens[key]) continue; // optional
      if (!isValidHex(tokens[key])) {
        errors.push(`${TOKEN_LABELS[key]} must be a 6-digit hex color (e.g. #1a4bff).`);
      }
    }

    if (errors.length > 0) return { errors, payload: null };

    const payload = buildSectionConfiguration(sections, tokens, cardVariant, caseStudyVariant);

    try {
      validateSectionConfiguration(payload);
    } catch (err) {
      const msgs =
        err instanceof Error
          ? err.message.split('\n').filter(Boolean)
          : ['Invalid configuration.'];
      return { errors: msgs, payload: null };
    }

    const contrastResult = validateThemeTokens(tokens);
    for (const pair of contrastResult.allPairs) {
      if (!pair.result.metNormal) {
        errors.push(
          `Contrast too low: ${pair.description} — ${pair.result.ratio}:1 (requires 4.5:1).`,
        );
      }
    }

    if (errors.length > 0) return { errors, payload: null };

    return { errors: [], payload };
  };

  // ── Save ──────────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!client || isSaving || inFlightRef.current) return;

    setSaveError('');
    setSaveMessage('');
    setValidationErrors([]);

    const { errors, payload } = validate();
    if (errors.length > 0) {
      setValidationErrors(errors);
      return;
    }

    inFlightRef.current = true;
    setIsSaving(true);

    const result = await saveContentDraftChecked(client, {
      contentItemId: item?.id ?? null,
      expectedDraftRevisionId: item?.draft_revision_id ?? null,
      contentType: 'section_configuration',
      payload: payload as unknown as Record<string, unknown>,
      draftSlug: null,
      draftSortOrder: 0,
      draftIsEnabled: true,
    });

    inFlightRef.current = false;
    setIsSaving(false);

    if (!result.ok) {
      if (result.error.kind === 'auth_invalid') retryOwnerVerification();
      setSaveError(result.error.message);
      return;
    }

    setSaveMessage('Draft saved as an immutable revision.');
    setIsDirty(false);
    await load();
    setSaveMessage('Draft saved as an immutable revision.');
  };

  // ── Section ordering helpers ──────────────────────────────────────────────

  const moveSection = (index: number, direction: 'up' | 'down') => {
    const next = direction === 'up' ? index - 1 : index + 1;
    if (next < 0 || next >= sections.length) return;
    const updated = [...sections];
    [updated[index], updated[next]] = [updated[next]!, updated[index]!];
    setSections(updated);
    setIsDirty(true);
  };

  const toggleSection = (index: number) => {
    setSections((prev) =>
      prev.map((s, i) => (i === index ? { ...s, enabled: !s.enabled } : s)),
    );
    setIsDirty(true);
  };

  const setLayoutVariant = (index: number, variant: string) => {
    setSections((prev) =>
      prev.map((s, i) => (i === index ? { ...s, layoutVariant: variant } : s)),
    );
    setIsDirty(true);
  };

  const setToken = (key: keyof ThemeTokens, value: string) => {
    setTokens((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  // ── Contrast report (live, not blocking) ─────────────────────────────────

  const tokenRecord: Record<string, string> = { ...tokens };
  const contrastReport = validateThemeTokens(tokenRecord);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <CmsShell pageTitle="Appearance">
      <main className="mx-auto max-w-6xl space-y-8 p-5 sm:p-8">
        {/* Page header */}
        <header>
          <p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
            Studio · Appearance
          </p>
          <h1 className="font-display text-3xl font-bold">Appearance</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-secondary">
            Configure section visibility, ordering, layout variants, theme tokens, and project
            presentation. Changes take effect after publishing.
          </p>
        </header>

        {/* Loading / error states */}
        {loadingState === 'loading' && (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-secondary">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            Loading appearance configuration…
          </p>
        )}

        {loadingState === 'error' && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
          >
            <p className="font-semibold">Failed to load appearance configuration.</p>
            <p className="mt-1">{loadError}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded border border-red-400 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-50"
            >
              Retry
            </button>
          </div>
        )}

        {/* No item yet — explicit init prompt */}
        {loadingState === 'ready' && !item && (
          <div className="rounded-xl border border-border-strong bg-surface p-6 shadow-xs">
            <h2 className="font-display text-lg font-bold">No appearance configuration found</h2>
            <p className="mt-2 max-w-xl text-sm text-ink-secondary">
              The portfolio has no saved appearance configuration yet. The editor is pre-loaded with
              the default configuration. Save it as the initial draft to begin editing.
            </p>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="h-4 w-4" />
              )}
              Initialize default configuration
            </button>
            {saveError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {saveError}
              </p>
            )}
          </div>
        )}

        {/* Main editor — shown once load is complete regardless of item existence,
            so the owner can inspect defaults before initializing. */}
        {loadingState === 'ready' && (
          <div className="space-y-6">

            {/* ── A. Section configuration ─────────────────────────────── */}
            <section
              aria-labelledby="section-config-heading"
              className="rounded-xl border border-border-strong bg-surface shadow-xs"
            >
              <div className="border-b border-border-light px-6 py-4">
                <h2
                  id="section-config-heading"
                  className="font-display text-lg font-bold"
                >
                  Sections
                </h2>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Enable, reorder, and choose layout variants. Drag order determines display order
                  on the portfolio.
                </p>
              </div>

              <ul
                aria-label="Portfolio sections"
                className="divide-y divide-border-light"
              >
                {sections.map((section, index) => {
                  const availableVariants = SECTION_LAYOUT_VARIANTS[section.key] as readonly string[];
                  const isFirst = index === 0;
                  const isLast = index === sections.length - 1;
                  return (
                    <li key={section.key} className="flex flex-wrap items-center gap-3 px-6 py-3">
                      {/* Reorder buttons */}
                      <div
                        className="flex flex-col gap-0.5"
                        aria-label={`Reorder ${section.key}`}
                      >
                        <button
                          type="button"
                          aria-label={`Move ${section.key} up`}
                          disabled={isFirst}
                          onClick={() => moveSection(index, 'up')}
                          className="rounded p-0.5 text-ink-tertiary hover:bg-stone hover:text-ink-primary disabled:opacity-30"
                        >
                          <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${section.key} down`}
                          disabled={isLast}
                          onClick={() => moveSection(index, 'down')}
                          className="rounded p-0.5 text-ink-tertiary hover:bg-stone hover:text-ink-primary disabled:opacity-30"
                        >
                          <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Enabled toggle */}
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          aria-label={`Enable ${section.key}`}
                          checked={section.enabled}
                          onChange={() => toggleSection(index)}
                          className="h-4 w-4 rounded border-border-strong accent-accent"
                        />
                        <span
                          className={`w-28 font-mono-tech text-xs ${section.enabled ? 'text-ink-primary' : 'text-ink-tertiary'}`}
                        >
                          {section.key}
                        </span>
                      </label>

                      {/* Layout variant selector */}
                      <label className="flex items-center gap-2">
                        <span className="sr-only">Layout variant for {section.key}</span>
                        <select
                          aria-label={`Layout variant for ${section.key}`}
                          value={section.layoutVariant}
                          onChange={(e) => setLayoutVariant(index, e.target.value)}
                          className="rounded border border-border-strong bg-paper px-2 py-1.5 text-xs text-ink-primary"
                        >
                          {availableVariants.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* ── B. Theme tokens ──────────────────────────────────────── */}
            <section
              aria-labelledby="theme-tokens-heading"
              className="rounded-xl border border-border-strong bg-surface shadow-xs"
            >
              <div className="border-b border-border-light px-6 py-4">
                <h2
                  id="theme-tokens-heading"
                  className="font-display text-lg font-bold"
                >
                  Theme tokens
                </h2>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Six-digit hex colors only. WCAG AA requires 4.5:1 contrast for all text
                  foreground/background pairs shown below. Invalid tokens block saving.
                </p>
              </div>

              <div className="p-6 space-y-6">
                {/* Token inputs */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {TOKEN_KEYS.map((key) => {
                    const value = tokens[key];
                    const isRequired = key !== 'textInverse';
                    const invalid = isRequired ? !isValidHex(value) : value !== '' && !isValidHex(value);
                    return (
                      <div key={key} className="space-y-1">
                        <label
                          htmlFor={`token-${key}`}
                          className="flex items-center gap-1.5 font-mono-tech text-xs text-ink-secondary"
                        >
                          {invalid && (
                            <AlertTriangle
                              aria-hidden="true"
                              className="h-3 w-3 text-red-600"
                            />
                          )}
                          {TOKEN_LABELS[key]}
                          {!isRequired && (
                            <span className="text-ink-tertiary">(optional)</span>
                          )}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id={`token-${key}`}
                            type="color"
                            aria-label={`${TOKEN_LABELS[key]} color picker`}
                            value={isValidHex(value) ? value : '#000000'}
                            onChange={(e) => setToken(key, e.target.value)}
                            className="h-8 w-8 cursor-pointer rounded border border-border-strong bg-paper p-0.5"
                          />
                          <input
                            type="text"
                            aria-label={`${TOKEN_LABELS[key]} hex value`}
                            value={value}
                            onChange={(e) => setToken(key, e.target.value)}
                            placeholder="#000000"
                            className={`w-24 rounded border px-2 py-1.5 font-mono-tech text-xs ${
                              invalid
                                ? 'border-red-400 bg-red-50 text-red-900'
                                : 'border-border-strong bg-paper text-ink-primary'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Contrast report */}
                <div>
                  <p className="font-mono-tech text-xs uppercase tracking-wider text-ink-tertiary">
                    WCAG AA contrast report
                  </p>
                  <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    {contrastReport.allPairs.map((pair) => (
                      <li
                        key={pair.description}
                        className={`flex items-center justify-between rounded border px-3 py-1.5 text-xs ${
                          pair.result.metNormal
                            ? 'border-viridian/30 bg-viridian/5 text-viridian'
                            : 'border-red-300 bg-red-50 text-red-900'
                        }`}
                      >
                        <span className="font-mono-tech">{pair.description}</span>
                        <span
                          className={`ml-3 font-semibold ${pair.result.metNormal ? '' : 'text-red-700'}`}
                        >
                          {pair.result.ratio}:1{' '}
                          {pair.result.metNormal ? '✓' : '✗ need 4.5:1'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* ── C. Project presentation ──────────────────────────────── */}
            <section
              aria-labelledby="project-presentation-heading"
              className="rounded-xl border border-border-strong bg-surface shadow-xs"
            >
              <div className="border-b border-border-light px-6 py-4">
                <h2
                  id="project-presentation-heading"
                  className="font-display text-lg font-bold"
                >
                  Project presentation
                </h2>
              </div>
              <div className="flex flex-wrap gap-6 p-6">
                <div className="space-y-1">
                  <label
                    htmlFor="card-variant"
                    className="font-mono-tech text-xs text-ink-secondary"
                  >
                    Card variant
                  </label>
                  <select
                    id="card-variant"
                    value={cardVariant}
                    onChange={(e) => {
                      setCardVariant(e.target.value);
                      setIsDirty(true);
                    }}
                    className="rounded border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary"
                  >
                    {PROJECT_CARD_VARIANTS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="case-study-variant"
                    className="font-mono-tech text-xs text-ink-secondary"
                  >
                    Case study variant
                  </label>
                  <select
                    id="case-study-variant"
                    value={caseStudyVariant}
                    onChange={(e) => {
                      setCaseStudyVariant(e.target.value);
                      setIsDirty(true);
                    }}
                    className="rounded border border-border-strong bg-paper px-3 py-2 text-sm text-ink-primary"
                  >
                    {CASE_STUDY_VARIANTS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* ── Save controls ────────────────────────────────────────── */}
            {item && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={isSaving || !isDirty}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save aria-hidden="true" className="h-4 w-4" />
                  )}
                  Save draft
                </button>

                {item.draft_revision_id && (
                  <Link
                    to={`/content/section_configuration/${item.id}/preview`}
                    className="inline-flex items-center gap-1.5 text-sm text-accent"
                  >
                    Preview draft
                    <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </Link>
                )}

                {item.draft_revision_id && (
                  <Link
                    to={`/content/section_configuration/${item.id}/history`}
                    className="inline-flex items-center gap-1.5 text-sm text-accent"
                  >
                    Revision history
                    <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            )}

            {/* Validation errors */}
            {validationErrors.length > 0 && (
              <ul
                role="alert"
                aria-label="Validation errors"
                className="rounded-lg border border-red-300 bg-red-50 p-4 space-y-1"
              >
                {validationErrors.map((e, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-red-900">
                    <AlertTriangle
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                    />
                    {e}
                  </li>
                ))}
              </ul>
            )}

            {saveError && (
              <p role="alert" className="text-sm text-red-700">
                {saveError}
              </p>
            )}

            {saveMessage && (
              <p role="status" className="text-sm text-viridian">
                {saveMessage}
              </p>
            )}

            {/* ── Publish workflow ─────────────────────────────────────── */}
            {item && client && (
              <PublishWorkflowPanel
                mode="section_configuration"
                client={client}
                itemTitle="Appearance"
                projectItem={item}
                draftRevision={draftRevision}
                publishedRevision={publishedRevision}
                currentDraftRevisionId={item.draft_revision_id}
                currentDraftRevisionNumber={
                  draftRevision?.revision_number ?? null
                }
                isDirty={isDirty}
                onDatabaseMutated={() => void load()}
                onAuthInvalid={retryOwnerVerification}
              />
            )}

          </div>
        )}
      </main>
    </CmsShell>
  );
}
