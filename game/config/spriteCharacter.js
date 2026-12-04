// Temporary illustrated atlas. Each row is an independently drawn azimuth,
// never a mirrored image (golf handedness must not change with the camera).
export const SPRITE_CHARACTER = Object.freeze({
  url: '/assets/characters/prototype2d/golfer-atlas.png',
  views: 8, columns: 16, cellWidth: 256, cellHeight: 320,
  pixelsPerMetre: 90, scale: 3, footPixel: 310,
  viewHysteresis: .04,
  clips: Object.freeze({
    Idle: [0, 1], Address: [2, 3], Backswing: [4, 5, 6, 7],
    Downswing: [8, 9, 10], Impact: [11], FollowThrough: [12, 13, 14, 15],
  }),
});

const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const mix = (a,b,t) => a.map((v,i) => v+(b[i]-v)*t);
const address = { hand:[.38,1.12,0], club:[.86,.0733333333,-.1566666666], turn:0 };
const back = { hand:[.12,1.86,-.25], club:[-.45,2.84,-.68], turn:-.5 };
const finish = { hand:[.08,1.85,.32], club:[-.32,2.7,1], turn:.65 };
const blend = (a,b,t) => ({hand:mix(a.hand,b.hand,t),club:mix(a.club,b.club,t),turn:a.turn+(b.turn-a.turn)*t});
export const SPRITE_POSES = [address,{...address,hand:[.38,1.13,0]},address,address,
  ...[0,.33,.67,1].map(t=>blend(address,back,t)),
  ...[0,.5,1].map(t=>blend(back,address,t)),address,
  ...[0,.33,.67,1].map(t=>blend(address,finish,t))];

export function spriteViewIndex(angle, previous = null) {
  const step = 2 * Math.PI / SPRITE_CHARACTER.views;
  if (previous !== null && Math.abs(wrap(angle - previous * step)) <= step / 2 + SPRITE_CHARACTER.viewHysteresis)
    return previous;
  return (Math.round(angle / step) % SPRITE_CHARACTER.views + SPRITE_CHARACTER.views) % SPRITE_CHARACTER.views;
}

export function spriteFrame(phase, seconds, duration) {
  const frames = SPRITE_CHARACTER.clips[phase] ?? SPRITE_CHARACTER.clips.Idle;
  return frames[Math.min(frames.length - 1, Math.floor(Math.max(0, seconds) / duration * frames.length))];
}
