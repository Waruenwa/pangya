export function scoreLabel(strokes, par) {
  if (strokes === 1) return 'HOLE IN ONE!';
  const difference = strokes - par;
  return ({ '-3': 'ALBATROSS!', '-2': 'EAGLE!', '-1': 'BIRDIE!', 0: 'PAR', 1: 'BOGEY', 2: 'DOUBLE BOGEY', 3: 'TRIPLE BOGEY' })[difference]
    ?? (difference > 0 ? '+' + difference : String(difference));
}

export function startRound() {
  return { index: 0, generation: 0, rows: [] };
}

export function progressRound(round, action) {
  if (action.generation !== round.generation) return round;
  const finished = round.rows.length > round.index;
  if (action.type === 'finish' && !finished) {
    return { ...round, rows: [...round.rows, action.row] };
  }
  if (!finished) return round;
  if (action.type === 'next' && round.index + 1 < action.count)
    return { ...round, index: round.index + 1, generation: round.generation + 1 };
  if (action.type === 'restart' && round.index + 1 === action.count)
    return { ...startRound(), generation: round.generation + 1 };
  return round;
}
