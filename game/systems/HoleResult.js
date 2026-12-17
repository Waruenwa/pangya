import { scoreLabel } from '../core/Round.js';

const duration = { ace:4000, albatross:3500, eagle:3000, birdie:2500, par:2000, bogey:1500, double:2000, triple:2000 };

export function holeResult(row) {
  const delta = row.strokes - row.par;
  // Rewards group double bogey and worse together. Keep the save format intact.
  const theme = delta >= 3 ? 'triple' : delta === 2 ? 'double' : row.tier;
  return {
    theme, dark: delta > 0, duration: duration[theme],
    label: delta === 0 ? 'PAR!' : scoreLabel(row.strokes, row.par),
    score: delta === 0 ? '±0' : delta > 0 ? '+' + delta : String(delta),
  };
}
