import { PhysicsSystem, createBallState } from './PhysicsSystem.js';
import { ShotSystem } from './ShotSystem.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { clubById, clubSetFor } from '../config/clubSet.js';

const cache = new WeakMap();

// Club reference, not an aim assist: full power, calm wind, zero spin on a level
// uniform tee (iron) or green (putter). Uses the real launch/physics equations.
// Computed once per config/club, never inside a tick or React render loop.
export function clubReferenceDistance(clubId, config) {
  let distances = cache.get(config);
  if (!distances) { distances = new Map(); cache.set(config, distances); }
  if (distances.has(clubId)) return distances.get(clubId);
  const descriptor = clubById(config, clubId);
  const surface = (clubId === 'putter' || descriptor?.mode === 'putt') ? 'green' : 'tee';
  const terrain = { surfaceAt: () => surface, propertiesAt: () => config.surfaces[surface], heightAt: () => 0 };
  const referenceConfig = { ...config, terrain: { version: 1, id: 'reference', hills: [] }, hole: { x: 1e6, z: 1e6 } };
  const physics = new PhysicsSystem(referenceConfig, terrain, new CollisionSystem(new ObstacleRegistry([])));
  const shot = new ShotSystem(referenceConfig, terrain);
  const ball = createBallState(referenceConfig);
  shot.launch(ball, { version: descriptor ? 2 : 1, ...(descriptor ? { clubSetId: clubSetFor(config).id } : {}), clubId, power: 1, accuracy: 0, aimAngle: 0,
    spin: { vertical: 0, horizontal: 0 } }, { x: 0, z: 0 });
  let ticks = 0;
  while (ball.moving && ticks++ < 120 / config.fixedStep) physics.step(ball, config.fixedStep);
  if (ball.moving) throw new Error('Club reference shot did not settle within 120 seconds.');
  const distance = Math.hypot(ball.position.x - config.tee.x, ball.position.z - config.tee.z);
  distances.set(clubId, distance);
  return distance;
}
