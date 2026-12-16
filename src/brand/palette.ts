/**
 * The official Nexora palette, for JavaScript.
 *
 * CSS reads these from src/styles/tokens.css (the --nx-* variables). This file
 * exists for code that cannot read CSS variables: WebGL lighting, the social
 * image and favicon renderers, the <meta name="theme-color"> value. The two
 * copies are compared by tests/tokens.test.ts, so they cannot silently drift.
 */
export const PALETTE = {
  bgDeep: '#0A0A0A',
  bg: '#121212',
  card: '#191919',
  cardRaised: '#222222',
  border: '#292929',
  champagne: '#B09A78',
  champagneBright: '#E0C39A',
  blue: '#8FA9FF',
  text: '#F0F0F0',
  text2: '#8A8A8A',
} as const;

export type PaletteKey = keyof typeof PALETTE;

/** The CSS custom property that holds each palette value. */
export const PALETTE_VARS: Record<PaletteKey, string> = {
  bgDeep: '--nx-bg-deep',
  bg: '--nx-bg',
  card: '--nx-card',
  cardRaised: '--nx-card-raised',
  border: '--nx-border',
  champagne: '--nx-champagne',
  champagneBright: '--nx-champagne-bright',
  blue: '--nx-blue',
  text: '--nx-text',
  text2: '--nx-text-2',
};
