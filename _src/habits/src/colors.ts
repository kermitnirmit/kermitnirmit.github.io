import { createContext, useContext } from 'react';

/** Habit colors for the light theme. A habit stores an index, so both lists keep the same order. */
export const PALETTE = [
  '#e53935', // red
  '#f4511e', // deep orange
  '#fb8c00', // orange
  '#f9a825', // amber
  '#7cb342', // light green
  '#43a047', // green
  '#00897b', // teal
  '#00acc1', // cyan
  '#1e88e5', // blue
  '#3949ab', // indigo
  '#8e24aa', // purple
  '#d81b60', // pink
  '#6d4c41', // brown
  '#757575', // grey
];

/** Brighter versions of the same hues, readable on the near-black dark theme. */
export const PALETTE_DARK = [
  '#f87171',
  '#fb7f4b',
  '#fb923c',
  '#fbbf24',
  '#a3e635',
  '#4ade80',
  '#2dd4bf',
  '#22d3ee',
  '#60a5fa',
  '#818cf8',
  '#c084fc',
  '#f472b6',
  '#c8a27c',
  '#a1a1aa',
];

const wrap = (i: number) => ((i % PALETTE.length) + PALETTE.length) % PALETTE.length;

export const colorOf = (i: number, dark = false) => (dark ? PALETTE_DARK : PALETTE)[wrap(i)];

/** Text color to put on a solid fill of `hex`: near-black on light fills, white on dark ones. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast against white vs. against #0d0e12 (L ≈ 0.0045); pick the stronger.
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0545 ? '#ffffff' : '#0d0e12';
}

/** Whether the dark theme is showing (resolved from the setting and the system preference). */
export const DarkContext = createContext(false);

export function useColorOf() {
  const dark = useContext(DarkContext);
  return (i: number) => colorOf(i, dark);
}

export function usePalette() {
  return useContext(DarkContext) ? PALETTE_DARK : PALETTE;
}
