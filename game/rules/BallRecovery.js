import { detectCollision } from '../physics/CollisionDetection.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { waterDistance } from './HazardDetection.js';

export function recoveryPosition(candidate, game) {
  if (!candidate || !['x', 'y', 'z'].every(axis => Number.isFinite(candidate[axis]))) return null;
  const c = game.config, p = { ...candidate }, t = game.terrain;
  if (game.hazardRegistry.outside(p, c.ballRadius)) return null;
  const contact = terrainContact(t, p, c.ballRadius);
  let lip = null;
  if (contact.gap === Infinity) {
    lip = game.physics.hole.surface(p, c.ballRadius);
    if (lip.type !== 'LIP' || Math.abs(lip.gap) > 0.002 || lip.normal.y <= 0 ||
        Math.hypot(lip.normal.x, lip.normal.z) > game.physics.hole.data.friction * lip.normal.y) return null;
  } else p.y = contact.centerHeight;
  if (game.hazardRegistry.waters.some(w => waterDistance(p, w) <= c.ballRadius + 1e-5)) return null;
  // Recovery must not place the sphere inside an obstacle.
  if ([...game.registry.enabled, ...game.registry.branches].some(obstacle => detectCollision(p, { x: 0, y: 0, z: 0 }, c.ballRadius, obstacle, 0))) return null;
  const material = t.propertiesAt(contact.point.x, contact.point.z);
  if (!lip && c.gravity * Math.hypot(contact.normal.x, contact.normal.z) > c.gravity * contact.normal.y * material.staticFriction + 1e-8) return null;
  return p;
}

export function recoverBall(game, snapshot) {
  const position = recoveryPosition(snapshot?.position, game) ?? recoveryPosition({ ...game.config.tee, y: 0 }, game);
  if (!position) throw new Error('Course has no valid recovery tee');
  const ball = game.ball, aim = Number.isFinite(snapshot?.aimAngle) ? snapshot.aimAngle : Math.atan2(game.config.hole.x - position.x, game.config.hole.z - position.z);
  Object.assign(ball.position, position); Object.assign(ball.velocity, { x: 0, y: 0, z: 0 });
  ball.spin.vertical = ball.spin.horizontal = 0; ball.wind = { x: 0, z: 0 };
  Object.assign(ball.heading, { x: Math.sin(aim), z: Math.cos(aim) });
  ball.holed = false; ball.holeState = terrainContact(game.terrain, position, game.config.ballRadius).gap === Infinity ? 'RESTING_AT_LIP' : 'APPROACHING'; ball.cupRestTime = 0;
  ball.moving = false; ball.motionState = 'RESTING';
  game.shot.recover(aim); game.physics.collisions.reset(); game.physics.hole.reset();
  game.hazards.reset(); game.aimInput = 0; game.recoveryVersion++;
  return position;
}
