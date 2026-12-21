import { progressRound, startRound } from '../core/Round.js';
import { PANG_REWARDS } from '../config/pangRewards.js';

export const SAVE_KEY = 'clover.practice.pang.v1';
export function newSave() {
  // Practice also runs over LAN HTTP, where randomUUID is unavailable.
  const roundId = crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
  return { version: 1, roundId, balance: 0, ...startRound() };
}

export function applyRewardAction(saved, action) {
  if (saved.roundId !== action.roundId) return saved;
  let row = action.row;
  if (action.type === 'finish') {
    const diff = row.strokes - row.par;
    const tier = row.strokes === 1 ? 'ace' : diff <= -3 ? 'albatross' :
      ({ '-2':'eagle', '-1':'birdie', 0:'par', 1:'bogey' })[diff] ?? 'other';
    row = { ...row, completionId: saved.roundId + '/' + action.holeId,
      tier, basePang: PANG_REWARDS[tier], pang: PANG_REWARDS[tier] + row.beamBonus };
    if (saved.rows.some(previous => previous.completionId === row.completionId)) return saved;
  }
  const next = progressRound(saved, { ...action, row });
  if (next === saved) return saved;
  if (action.type === 'restart') return { ...newSave(), balance: saved.balance, generation: next.generation };
  return { ...next, balance: saved.balance + (action.type === 'finish' ? row.pang : 0) };
}

// Balance and completion receipts share one atomic write under a cross-tab lock.
export function localTransaction(action) {
  return navigator.locks.request(SAVE_KEY, () => {
    const raw = localStorage.getItem(SAVE_KEY);
    const saved = raw ? JSON.parse(raw) : newSave();
    const next = action ? applyRewardAction(saved, action) : saved;
    if (!raw || next !== saved) localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    return next;
  });
}
