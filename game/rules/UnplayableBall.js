import { recoveryPosition } from './BallRecovery.js';
import { terrainContact } from '../physics/TerrainContact.js';

export const pinDistance = (p, pin) => Math.hypot(p.x - pin.x, p.z - pin.z);

export function dropPosition(game, candidate, origin) {
  const position = recoveryPosition(candidate, game);
  if (!position || pinDistance(position, game.config.hole) + 1e-9 < pinDistance(origin, game.config.hole)) return null;
  const contact = terrainContact(game.physics.terrain, position, game.config.ballRadius);
  return contact.gap === Infinity ? null : position;
}

export function proposeRelief(game, origin, rule) {
  const { hole } = game.config;
  const away = Math.atan2(origin.x - hole.x, origin.z - hole.z);
  for (let distance = rule.minDistance; distance <= rule.maxDistance + 1e-9; distance += rule.step) {
    for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) {
      const angle = away + turn * Math.PI / 8;
      const candidate = { x: origin.x + Math.sin(angle) * distance, y: 0, z: origin.z + Math.cos(angle) * distance };
      const position = dropPosition(game, candidate, origin);
      if (position) return { position, method: 'LOCAL_DROP' };
    }
  }
  const position = dropPosition(game, game.hazardRules.lastShot?.position, origin);
  return position ? { position, method: 'LAST_SHOT' } : null;
}
