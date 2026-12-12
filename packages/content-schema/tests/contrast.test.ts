import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME_VALIDITY, validateThemeTokens } from '../src/contrast';

describe('WCAG 2.2 AA contrast validation', () => {
  describe('sRGB relative luminance and contrast ratio calculation', () => {
    it('computes known luminance values correctly', () => {
      // Test through validateThemeTokens with known pairs
      const pureBlack = '#000000';
      const pureWhite = '#ffffff';

      const result = validateThemeTokens({
        accent: pureWhite,
        accentHover: pureWhite,
        paper: pureBlack,
        stone: pureBlack,
        surface: pureBlack,
        prussian: pureBlack,
        textPrimary: pureWhite,
        textInverse: pureWhite,
      });

      // White on black should be exactly 21:1 (maximum contrast)
      const whiteOnBlack = result.allPairs.find(p => p.description === 'textPrimary on paper');
      expect(whiteOnBlack?.result.ratio).toBe(21);
    });

    it('calculates exact contrast ratios for known color pairs', () => {
      // Test with a known pair: #000000 on #ffffff = 21:1
      const result = validateThemeTokens({
        accent: '#000000',
        accentHover: '#000000',
        paper: '#ffffff',
        stone: '#ffffff',
        surface: '#ffffff',
        prussian: '#000000',
        textPrimary: '#000000',
        textInverse: '#ffffff',
      });

      const blackOnWhite = result.allPairs.find(p => p.description === 'textPrimary on paper');
      expect(blackOnWhite?.result.ratio).toBe(21);

      const whiteOnBlack = result.allPairs.find(p => p.description === 'textInverse on prussian');
      expect(whiteOnBlack?.result.ratio).toBe(21);
    });

    it('produces deterministic results for identical input', () => {
      const tokens = {
        accent: '#1a4bff',
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        textInverse: '#f4f6f9',
      };

      const first = validateThemeTokens(tokens);
      const second = validateThemeTokens({ ...tokens });

      expect(first.allPairs).toHaveLength(second.allPairs.length);
      first.allPairs.forEach((pair, idx) => {
        expect(pair.result.ratio).toBe(second.allPairs[idx].result.ratio);
        expect(pair.description).toBe(second.allPairs[idx].description);
      });
    });
  });

  describe('WCAG 2.2 AA thresholds', () => {
    it('validates normal text at 4.5:1 and large text at 3:1', () => {
      // 4.5:1 is the boundary for normal text
      const normalBoundary = validateThemeTokens({
        accent: '#767676', // exactly 4.5:1 on white
        accentHover: '#767676',
        paper: '#ffffff',
        stone: '#ffffff',
        surface: '#ffffff',
        prussian: '#000000',
        textPrimary: '#767676',
        textInverse: '#ffffff',
      });

      const normalText = normalBoundary.allPairs.find(p => p.description === 'textPrimary on paper');
      expect(normalText?.result.ratio).toBeGreaterThanOrEqual(4.5);
      expect(normalText?.result.metNormal).toBe(true);

      // 3:1 is the boundary for large text
      const largeBoundary = validateThemeTokens(
        {
          accent: '#949494', // approximately 3:1 on white
          accentHover: '#949494',
          paper: '#ffffff',
          stone: '#ffffff',
          surface: '#ffffff',
          prussian: '#000000',
          textPrimary: '#949494',
          textInverse: '#ffffff',
        },
        true, // large text mode
      );

      const largeText = largeBoundary.allPairs.find(p => p.description === 'textPrimary on paper');
      expect(largeText?.result.ratio).toBeGreaterThanOrEqual(2.9); // Allow small rounding
      expect(largeText?.result.metLarge).toBe(true);
    });

    it('rejects insufficient contrast for normal text', () => {
      const failing = validateThemeTokens({
        accent: '#cccccc', // ~1.6:1 on white - fails
        accentHover: '#cccccc',
        paper: '#ffffff',
        stone: '#ffffff',
        surface: '#ffffff',
        prussian: '#000000',
        textPrimary: '#cccccc',
        textInverse: '#ffffff',
      });

      const failedPair = failing.allPairs.find(p => p.description === 'textPrimary on paper');
      expect(failedPair?.result.metNormal).toBe(false);
      expect(failedPair?.result.ratio).toBeLessThan(4.5);
    });
  });

  describe('DEFAULT_THEME_CONFIGURATION validation', () => {
    it('validates all required text contrast pairs', () => {
      expect(DEFAULT_THEME_VALIDITY.allPairs).toHaveLength(10);

      // Required pairs: textPrimary on 3 light surfaces, textInverse on prussian,
      // accent on 3 light surfaces, accentHover on 3 light surfaces
      const descriptions = DEFAULT_THEME_VALIDITY.allPairs.map(p => p.description);
      expect(descriptions).toContain('textPrimary on paper');
      expect(descriptions).toContain('textPrimary on stone');
      expect(descriptions).toContain('textPrimary on surface');
      expect(descriptions).toContain('textInverse on prussian');
      expect(descriptions).toContain('accent on paper');
      expect(descriptions).toContain('accent on stone');
      expect(descriptions).toContain('accent on surface');
      expect(descriptions).toContain('accentHover on paper');
      expect(descriptions).toContain('accentHover on stone');
      expect(descriptions).toContain('accentHover on surface');

      // Should NOT contain accent/accentHover on prussian (not text usage)
      expect(descriptions).not.toContain('accent on prussian');
      expect(descriptions).not.toContain('accentHover on prussian');
    });

    it('passes all required normal text contrast checks', () => {
      expect(DEFAULT_THEME_VALIDITY.overallMetNormal).toBe(true);
      expect(DEFAULT_THEME_VALIDITY.overallMetLarge).toBe(true);

      DEFAULT_THEME_VALIDITY.allPairs.forEach(pair => {
        expect(pair.result.metNormal).toBe(true);
        expect(pair.result.ratio).toBeGreaterThanOrEqual(4.5);
      });
    });

    it('reports exact contrast ratios for default theme tokens', () => {
      const ratios = {
        'textPrimary on paper': 17.13,
        'textPrimary on stone': 15.67,
        'textPrimary on surface': 18.55,
        'textInverse on prussian': 14.72,
        'accent on paper': 5.55,
        'accent on stone': 5.08,
        'accent on surface': 6.01,
        'accentHover on paper': 7.88,
        'accentHover on stone': 7.21,
        'accentHover on surface': 8.53,
      };

      DEFAULT_THEME_VALIDITY.allPairs.forEach(pair => {
        const expectedRatio = ratios[pair.description as keyof typeof ratios];
        expect(pair.result.ratio).toBeCloseTo(expectedRatio, 1);
      });
    });

    it('confirms textPrimary must never be used on prussian', () => {
      // This is NOT in the validation pairs, but we can verify the ratio would fail
      const tokens = {
        accent: '#1a4bff',
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        textInverse: '#f4f6f9',
      };

      // Manually test the forbidden pair
      const forbiddenResult = validateThemeTokens({
        ...tokens,
        accent: tokens.textPrimary, // Use accent as proxy to test textPrimary
        accentHover: tokens.textPrimary,
        paper: tokens.prussian, // Test against prussian
        stone: tokens.prussian,
        surface: tokens.prussian,
      });

      const textPrimaryOnPrussian = forbiddenResult.allPairs.find(
        p => p.description === 'accent on paper',
      );
      expect(textPrimaryOnPrussian?.result.metNormal).toBe(false);
      expect(textPrimaryOnPrussian?.result.ratio).toBeLessThan(2); // Expect ~1.16:1
    });
  });

  describe('semantic token usage classification', () => {
    it('validates only actual text/link contrast pairs', () => {
      const result = validateThemeTokens({
        accent: '#1a4bff',
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        textInverse: '#f4f6f9',
      });

      // accent and accentHover should only be validated against light surfaces
      // where they are used as text/link colors
      const accentPairs = result.allPairs.filter(p => p.foreground === 'accent');
      expect(accentPairs).toHaveLength(3); // paper, stone, surface only
      expect(accentPairs.every(p => !p.background.includes('prussian'))).toBe(true);

      const accentHoverPairs = result.allPairs.filter(p => p.foreground === 'accentHover');
      expect(accentHoverPairs).toHaveLength(3); // paper, stone, surface only
      expect(accentHoverPairs.every(p => !p.background.includes('prussian'))).toBe(true);
    });

    it('excludes button background transitions from text contrast validation', () => {
      // accent/accentHover on prussian are button backgrounds with hover states
      // They use textInverse for text, so they are not text contrast pairs
      const result = validateThemeTokens({
        accent: '#1a4bff',
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        textInverse: '#f4f6f9',
      });

      const descriptions = result.allPairs.map(p => p.description);
      expect(descriptions).not.toContain('accent on prussian');
      expect(descriptions).not.toContain('accentHover on prussian');
    });
  });

  describe('backward compatibility with optional textInverse', () => {
    it('validates configurations without textInverse', () => {
      const legacyConfig = {
        accent: '#1a4bff',
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        // textInverse intentionally omitted
      };

      const result = validateThemeTokens(legacyConfig);

      // Should validate 9 pairs (3 textPrimary + 3 accent + 3 accentHover)
      expect(result.allPairs).toHaveLength(9);
      expect(result.allPairs.every(p => p.foreground !== 'textInverse')).toBe(true);
    });

    it('includes textInverse validation when provided', () => {
      const withTextInverse = {
        accent: '#1a4bff',
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        textInverse: '#f4f6f9',
      };

      const result = validateThemeTokens(withTextInverse);

      // Should validate 10 pairs (3 textPrimary + 1 textInverse + 3 accent + 3 accentHover)
      expect(result.allPairs).toHaveLength(10);
      const textInversePair = result.allPairs.find(p => p.foreground === 'textInverse');
      expect(textInversePair).toBeDefined();
      expect(textInversePair?.background).toBe('prussian');
    });
  });

  describe('invalid input handling', () => {
    it('handles malformed hex colors gracefully', () => {
      // The function expects valid hex strings but doesn't validate format
      // Invalid format will result in incorrect luminance calculations
      const invalidResult = validateThemeTokens({
        accent: 'blue', // invalid
        accentHover: '#1138cc',
        paper: '#f4f6f9',
        stone: '#eaecef',
        surface: '#ffffff',
        prussian: '#0b1f4d',
        textPrimary: '#0d1321',
        textInverse: '#f4f6f9',
      });

      // Should still return results (even if ratios are incorrect)
      expect(invalidResult.allPairs.length).toBeGreaterThan(0);
    });

    it('handles edge case of identical foreground and background', () => {
      const sameColor = validateThemeTokens({
        accent: '#ffffff',
        accentHover: '#ffffff',
        paper: '#ffffff',
        stone: '#ffffff',
        surface: '#ffffff',
        prussian: '#ffffff',
        textPrimary: '#ffffff',
        textInverse: '#ffffff',
      });

      // Identical colors should have 1:1 ratio
      sameColor.allPairs.forEach(pair => {
        expect(pair.result.ratio).toBe(1);
        expect(pair.result.metNormal).toBe(false);
      });
    });
  });
});
