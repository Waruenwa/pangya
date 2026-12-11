import { createHoleBeamData } from './holeBeamData.js';

// Serializable, versioned world-space cup. Arcade ball/cup radii are retained.
export function createHoleData(config, terrain) {
  const options = config.cup ?? {};
  const hole = { version: 1, id: options.id ?? `hole_${String(config.holeNumber ?? 1).padStart(2, '0')}`,
    position: { x: config.hole.x, y: terrain.heightAt(config.hole.x, config.hole.z), z: config.hole.z },
    radius: config.holeRadius, depth: 0.95, lipWidth: 0.035,
    flagstickRadius: 0.0325, flagstickHeight: 3.3, flagstickEnabled: true,
    lipRestitution: 0.22, wallRestitution: 0.24, bottomRestitution: 0.16,
    flagstickRestitution: 0.38, friction: 0.28, ...options };
  hole.position = { x: config.hole.x, y: terrain.heightAt(config.hole.x, config.hole.z), z: config.hole.z };
  if (typeof hole.id !== 'string' || !hole.id || typeof hole.flagstickEnabled !== 'boolean') throw new Error('Invalid cup identity/flagstick');
  for (const key of ['radius', 'depth', 'lipWidth', 'flagstickRadius', 'flagstickHeight'])
    if (!Number.isFinite(hole[key]) || hole[key] <= 0) throw new Error(`Invalid cup ${key}`);
  if (!Object.values(hole.position).every(Number.isFinite) || hole.radius <= config.ballRadius ||
      hole.depth <= config.ballRadius * 2 || (hole.flagstickEnabled && hole.flagstickRadius + config.ballRadius * 2 >= hole.radius))
    throw new Error('Cup must fit the ball and flagstick');
  for (const key of ['lipRestitution', 'wallRestitution', 'bottomRestitution', 'flagstickRestitution', 'friction'])
    if (!Number.isFinite(hole[key]) || hole[key] < 0 || hole[key] > 1) throw new Error(`Invalid cup ${key}`);
  return Object.freeze({ ...hole, position: Object.freeze(hole.position),
    beam: createHoleBeamData(options.beam, hole.radius) });
}

export function rimPoint(hole, terrain, angle) {
  const x = hole.position.x + hole.radius * Math.cos(angle), z = hole.position.z + hole.radius * Math.sin(angle);
  return { x, y: terrain.heightAt(x, z), z };
}
