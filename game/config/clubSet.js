// Authentic PangYa 14-club bag (1W–3W, 2I–9I, PW, SW, PT) scaled to course arcade metres.
// Nominal distance describes a calm full-power reference, never guaranteed carry.
const freeze = value => { Object.values(value).forEach(v => { if (v && typeof v === 'object') freeze(v); }); return Object.freeze(value); };

export const PUTT_RANGES = Object.freeze([10, 20, 30]);
export const CHIP_RANGES = Object.freeze([10, 20, 35]);

export function createClubSet(input) {
  const set = structuredClone(input);
  if (set.version !== 1 || typeof set.id !== 'string' || !set.id || !Array.isArray(set.clubs) || !set.clubs.length) throw new TypeError('Invalid club set');
  const flight = set.flight;
  if (flight !== undefined && (!flight || !Number.isFinite(flight.airDrag) || flight.airDrag < 0 ||
    !Number.isFinite(flight.powerExponent) || flight.powerExponent <= 0)) throw new Error('Invalid club flight profile.');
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

export const STANDARD_CLUB_SET = createClubSet({ version: 1, id: 'standard-mockup-v1', name: 'PangYa Standard 14-Club Bag', clubs: [
  club('1W', 'Driver', 'wood', 140, 46, 20),
  club('2W', '2 Wood', 'wood', 132, 43, 22),
  club('3W', '3 Wood', 'wood', 125, 40, 25),
  club('2I', '2 Iron', 'iron', 120, 38, 27),
  club('3I', '3 Iron', 'iron', 114, 36.5, 29),
  club('4I', '4 Iron', 'iron', 108, 35, 31),
  club('5I', '5 Iron', 'iron', 102, 33.5, 33),
  club('6I', '6 Iron', 'iron', 95, 31.8, 34.5),
  club('7I', '7 Iron', 'iron', 88, 30, 36),
  club('8I', '8 Iron', 'iron', 68, 26, 40),
  club('9I', '9 Iron', 'iron', 61, 24.5, 45),
  club('PW', 'Pitching Wedge', 'wedge', 48, 22, 51),
  club('SW', 'Sand Wedge', 'wedge', 35, 19, 55),
  club('PT', 'Putter', 'putter', 30, 6, 0),
] });

// Carry references (m) measured at full power, calm wind and level terrain.
const fullSizeCarry = {
  '1W': [210, 92.9, 28],
  '2W': [190, 81, 30],
  '3W': [175, 72.9, 32],
  '2I': [160, 65.5, 34],
  '3I': [150, 61, 36],
  '4I': [140, 56.7, 38],
  '5I': [130, 52.8, 40],
  '6I': [120, 49.2, 42],
  '7I': [110, 45.7, 44],
  '8I': [100, 42.4, 46],
  '9I': [90, 39.2, 48],
  PW: [75, 34.6, 51],
  SW: [55, 28.6, 55],
};

export const FULL_SIZE_CLUB_SET = createClubSet({
  ...STANDARD_CLUB_SET,
  id: 'full-size-flight-v1',
  name: 'PangYa Full-size 14-Club Bag',
  flight: { airDrag: 0.0065, powerExponent: 0.72 },
  clubs: STANDARD_CLUB_SET.clubs.map(descriptor => {
    if (descriptor.mode === 'putt') return descriptor;
    const [nominalDistance, maxSpeed, degrees] = fullSizeCarry[descriptor.id];
    return { ...descriptor, nominalDistance, maxSpeed, loft: degrees * Math.PI / 180 };
  }),
});

export const clubSetFor = config => config.clubSet ?? STANDARD_CLUB_SET;
export const clubById = (config, id) => clubSetFor(config).clubs.find(c => c.id === id);
export const isPuttingCommand = (command, config) => command.version === 1 ? command.clubId === 'putter' : clubById(config, command.clubId)?.mode === 'putt';

export function recommendedPuttRange(distance) {
  if (!Number.isFinite(distance) || distance <= 9) return 10;
  if (distance <= 19) return 20;
  return 30;
}

export function recommendedChipRange(distance, lie) {
  const scale = (lie?.powerModifier ?? 1) ** 2;
  const effective = Number.isFinite(distance) && scale > 0 ? distance / scale : Infinity;
  if (effective <= 9.5) return 10;
  if (effective <= 19) return 20;
  return 35;
}

// Version 1 intent keeps the original launch exactly, independent of new sets.
export function launchProperties(command, config) {
  if (command.version === 2) {
    const set = clubSetFor(config);
    const desc = clubById(config, command.clubId);
    if (desc?.mode === 'putt' && command.puttRange && command.puttRange !== desc.nominalDistance) {
      const scale = Math.sqrt(command.puttRange / desc.nominalDistance);
      return { ...desc, maxSpeed: desc.maxSpeed * scale, nominalDistance: command.puttRange };
    }
    if (desc?.id === 'SW' && command.chipRange && command.chipRange !== desc.nominalDistance) {
      // The explicit 10/20 m chip modes retain the original short-game calibration.
      const reference = set.id === FULL_SIZE_CLUB_SET.id
        ? STANDARD_CLUB_SET.clubs.find(club => club.id === 'SW')
        : desc;
      const scale = Math.sqrt(command.chipRange / reference.nominalDistance);
      const extraLoft = command.chipRange <= 10 ? 7 * Math.PI / 180 : 4 * Math.PI / 180;
      return {
        ...desc,
        maxSpeed: reference.maxSpeed * scale,
        loft: Math.min(Math.PI * 0.36, reference.loft + extraLoft),
        nominalDistance: command.chipRange,
      };
    }
    return desc?.mode === 'flight' && set.flight ? { ...desc, flight: set.flight } : desc;
  }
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
