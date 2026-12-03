import { GAME_CONFIG } from '../config/gameConfig.js';
import { clubById, clubSetFor } from '../config/clubSet.js';

export const normalizeAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// Shot commands contain intent only. Position, velocity, surface and wind come
// from the trusted simulation state, never from a client command.
export function validateShotCommand(command, config = GAME_CONFIG) {
  if (!command || (command.version !== 1 && command.version !== 2) ||
      (command.version === 1 ? !['iron', 'putter'].includes(command.clubId) :
        command.clubSetId !== clubSetFor(config).id || !clubById(config, command.clubId))) {
    throw new TypeError('Unsupported shot command or club.');
  }
  for (const [key, min, max] of [['power', 0, 1], ['accuracy', -1, 1], ['aimAngle', -Math.PI, Math.PI]]) {
    if (!Number.isFinite(command[key]) || command[key] < min || command[key] > max) throw new RangeError(`Invalid ${key}.`);
  }
  if (!command.spin || !['vertical', 'horizontal'].every(axis => Number.isFinite(command.spin[axis]) &&
    Math.abs(command.spin[axis]) <= config.spin.max)) throw new RangeError('Invalid spin.');
  return Object.freeze({ version: command.version, ...(command.version === 2 ? { clubSetId: command.clubSetId } : {}), clubId: command.clubId, power: command.power,
    accuracy: command.accuracy, aimAngle: command.aimAngle,
    spin: Object.freeze({ vertical: command.spin.vertical, horizontal: command.spin.horizontal }) });
}

export function accuracyFeedback(error, config = GAME_CONFIG) {
  return config.accuracyFeedback.find(band => Math.abs(error) <= band.max)?.label ?? 'MISS';
}
