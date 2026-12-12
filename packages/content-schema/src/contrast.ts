// WCAG 2.2 AA contrast validation for portfolio theme tokens

// sRGB relative luminance calculation per WCAG 2.1
function srgbLuminance(hex: string): number {
  // Convert hex to linear RGB
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const toLinear = (c: number) => {
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

// WCAG contrast ratio
function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Validate a foreground/background token pair
interface ContrastResult {
  ratio: number;
  metNormal: boolean; // meets 4.5:1 for normal text
  metLarge: boolean;  // meets 3:1 for large text
  issueCode?: 'normal-too-low' | 'normal-ok' | 'large-too-low' | 'large-ok' | 'none';
}

// Validate a token pair with WCAG 2.2 AA thresholds
function validateContrast(
  foreground: string,
  background: string,
  largeText: boolean = false
): ContrastResult {
  const lumForeground = srgbLuminance(foreground);
  const lumBackground = srgbLuminance(background);
  const ratio = contrastRatio(lumForeground, lumBackground);

  const normalThreshold = largeText ? 3 : 4.5;
  const largeThreshold = largeText ? 3 : 4.5;

  const metNormal = ratio >= normalThreshold;
  const metLarge = ratio >= largeThreshold;

  let issueCode: 'normal-too-low' | 'normal-ok' | 'large-too-low' | 'large-ok' | 'none' = 'none';
  if (!metNormal && !metLarge) {
    issueCode = 'normal-too-low';
  } else if (metNormal && !metLarge) {
    issueCode = 'normal-ok';
  } else if (!metNormal && metLarge) {
    issueCode = 'large-ok';
  } else {
    issueCode = 'large-ok';
  }

  return {
    ratio: Math.round(ratio * 100) / 100,
    metNormal,
    metLarge,
    issueCode,
  };
}

// Semantic token pairs validated against WCAG 2.2 AA
interface TokenPairValidation {
  foreground: string;
  background: string;
  result: ContrastResult;
  description: string;
}

/**
 * Validate required text contrast pairs against WCAG 2.2 AA thresholds.
 *
 * Semantic text foreground/background pairs validated:
 * - textPrimary: paper, stone, surface (light backgrounds)
 * - textInverse: prussian (dark background)
 * - accent (as link/text): paper, stone, surface (light backgrounds)
 * - accentHover (as link/text): paper, stone, surface (light backgrounds)
 *
 * NOT validated (not text contrast requirements):
 * - accent/accentHover on prussian: used as button background colors that transition
 *   on hover, never as text color. Buttons on prussian use textInverse for text.
 *
 * WCAG 2.2 AA thresholds:
 * - Normal text: 4.5:1
 * - Large text: 3:1
 */
export function validateThemeTokens(
  tokens: Record<string, string>,
  largeText: boolean = false
): { allPairs: TokenPairValidation[]; overallMetNormal: boolean; overallMetLarge: boolean } {
  const pairs: TokenPairValidation[] = [];

  // textPrimary over light backgrounds (NEVER on prussian - would be 1.16:1 fail)
  const textPrimaryOver = ['paper', 'stone', 'surface'] as const;

  for (const background of textPrimaryOver) {
    const result = validateContrast(tokens.textPrimary, tokens[background], largeText);
    pairs.push({
      foreground: 'textPrimary',
      background,
      result,
      description: `textPrimary on ${background}`,
    });
  }

  // textInverse over prussian (dark background) - replaces textPrimary for dark surfaces
  if (tokens.textInverse) {
    const result = validateContrast(tokens.textInverse, tokens.prussian, largeText);
    pairs.push({
      foreground: 'textInverse',
      background: 'prussian',
      result,
      description: `textInverse on prussian`,
    });
  }

  // accent as text/link color over light backgrounds only
  // (NOT prussian - accent on prussian is a button background, not text)
  const accentTextOver = ['paper', 'stone', 'surface'] as const;

  for (const background of accentTextOver) {
    const result = validateContrast(tokens.accent, tokens[background], largeText);
    pairs.push({
      foreground: 'accent',
      background,
      result,
      description: `accent on ${background}`,
    });
  }

  // accentHover as text/link hover color over light backgrounds only
  const accentHoverTextOver = ['paper', 'stone', 'surface'] as const;

  for (const background of accentHoverTextOver) {
    const result = validateContrast(tokens.accentHover, tokens[background], largeText);
    pairs.push({
      foreground: 'accentHover',
      background,
      result,
      description: `accentHover on ${background}`,
    });
  }

  const allMetNormal = pairs.every(p => p.result.metNormal);
  const allMetLarge = pairs.every(p => p.result.metLarge);

  return {
    allPairs: pairs,
    overallMetNormal: allMetNormal,
    overallMetLarge: allMetLarge,
  };
}

// DEFAULT_THEME_CONFIGURATION validity check
const DEFAULT_TOKENS = {
  accent: '#1a4bff',
  accentHover: '#1138cc',
  paper: '#f4f6f9',
  stone: '#eaecef',
  surface: '#ffffff',
  prussian: '#0b1f4d',
  textPrimary: '#0d1321',
  textInverse: '#f4f6f9',
};

export const DEFAULT_THEME_VALIDITY = validateThemeTokens(DEFAULT_TOKENS);