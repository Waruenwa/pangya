// Direction is where the wind blows TOWARDS: 0 rad = +Z, pi/2 = +X.
// Seeded values are generated outside the physics tick and remain fixed per shot.
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWind(settings, enabled = settings.enabled) {
  const random = seededRandom(settings.seed);
  const speed = settings.seeded ? random() * settings.maxSpeed : settings.speed;
  const direction = settings.seeded ? random() * Math.PI * 2 : settings.direction;
  const boundedSpeed = Math.max(0, Math.min(settings.maxSpeed, speed));
  return Object.freeze({ enabled, speed: boundedSpeed, direction,
    x: enabled ? Math.sin(direction) * boundedSpeed : 0,
    z: enabled ? Math.cos(direction) * boundedSpeed : 0 });
}
