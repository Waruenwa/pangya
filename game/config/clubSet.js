// Project-scale arcade metres, not original PangYa distance specifications.
// Nominal distance describes a calm full-power reference, never guaranteed carry.
const freeze = value => { Object.values(value).forEach(v => { if (v && typeof v === 'object') freeze(v); }); return Object.freeze(value); };

export function createClubSet(input) {
  const set = structuredClone(input);
  if (set.version !== 1 || typeof set.id !== 'string' || !set.id || !Array.isArray(set.clubs) || !set.clubs.length) throw new TypeError('Invalid club set');
  const ids = new Set(); let previous = Infinity, putters = 0;
  for (const [index, c] of set.clubs.entries()) {
    if (typeof c.id !== 'string' || !c.id || ['auto', 'iron', 'putter'].includes(c.id) || ids.has(c.id) || typeof c.name !== 'string' || !c.name ||
        !['wood', 'iron', 'wedge', 'putter'].includes(c.category) || !['flight', 'putt'].includes(c.mode) ||
        !['nominalDistance', 'minSpeed', 'maxSpeed', 'loft', 'accuracyFactor'].every(k => Number.isFinite(c[k])) ||
        c.nominalDistance <= 0 || c.nominalDistance > previous || c.minSpeed < 0 || c.maxSpeed <= c.minSpeed ||
        c.loft < 0 || c.loft >= Math.PI / 2 || c.accuracyFactor <= 0 ||
        (c.mode === 'putt') !== (c.category === 'putter') ||
        (c.mode === 'putt' && (c.loft !== 0 || index !== set.clubs.length - 1)) ||
        (c.mode === 'flight' && c.loft === 0) || typeof c.visualId !== 'string' || !c.visualId) throw new TypeError('Invalid club descriptor/order');
    ids.add(c.id); previous = c.nominalDistance; if (c.mode === 'putt') putters++;
  }
  if (putters !== 1) throw new TypeError('Club set requires one final putter');
  return freeze(set);
}

const club = (id, name, category, nominalDistance, maxSpeed, degrees) => ({
  id, name, category, nominalDistance, minSpeed: category === 'putter' ? 0.2 : 1, maxSpeed,
  loft: degrees * Math.PI / 180, mode: category === 'putter' ? 'putt' : 'flight',
  accuracyFactor: 1, visualId: category === 'putter' ? 'azure-putter' : 'azure-comet-placeholder',
});

export const STANDARD_CLUB_SET = createClubSet({ version: 1, id: 'standard-mockup-v1', name: 'Standard / Azure Comet mockup', clubs: [
  club('1W', 'Driver', 'wood', 140, 46, 20),
  club('3W', '3 Wood', 'wood', 132, 43, 22),
  club('5W', '5 Wood', 'wood', 125, 40, 25),
  club('3I', '3 Iron', 'iron', 122, 38, 28),
  club('4I', '4 Iron', 'iron', 114, 36, 30),
  club('5I', '5 Iron', 'iron', 106, 34, 32),
  club('6I', '6 Iron', 'iron', 96, 32, 34),
  club('7I', '7 Iron', 'iron', 88, 30, 36),
  club('8I', '8 Iron', 'iron', 68, 26, 40),
  club('9I', '9 Iron', 'iron', 61, 24.5, 45),
  club('PW', 'Pitching Wedge', 'wedge', 48, 22, 51),
  club('SW', 'Sand Wedge', 'wedge', 35, 19, 55),
  club('PT', 'Putter', 'putter', 30, 6, 0),
] });

export const clubSetFor = config => config.clubSet ?? STANDARD_CLUB_SET;
export const clubById = (config, id) => clubSetFor(config).clubs.find(c => c.id === id);
export const isPuttingCommand = (command, config) => command.version === 1 ? command.clubId === 'putter' : clubById(config, command.clubId)?.mode === 'putt';

// Version 1 intent keeps the original launch exactly, independent of new sets.
export function launchProperties(command, config) {
  if (command.version === 2) return clubById(config, command.clubId);
  const putt = command.clubId === 'putter';
  return { mode: putt ? 'putt' : 'flight', minSpeed: putt ? config.minPuttSpeed : config.minShotSpeed,
    maxSpeed: putt ? config.maxPuttSpeed : config.maxShotSpeed, loft: putt ? 0 : config.loft, accuracyFactor: 1 };
}

export function recommendedClub(config, distance, lie) {
  const clubs = clubSetFor(config).clubs;
  if (lie.surface === 'green') return clubs.at(-1).id;
  // Existing launch lie penalty scales speed once; nominal airborne range scales
  // approximately with speed squared. Selection adds no force/modifier to shots.
  const rangeScale = lie.powerModifier ** 2;
  return [...clubs].reverse().find(c => c.mode === 'flight' && c.nominalDistance * rangeScale >= distance)?.id ?? clubs[0].id;
}
