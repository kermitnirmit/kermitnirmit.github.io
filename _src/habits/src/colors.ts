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

export const colorOf = (i: number) => PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length];
