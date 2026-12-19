// Shared, deterministic tournament adapter. The existing offline simulation,
// physics parameters and presentation classes stay the source of truth.
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from './GolfGame.js';
import { validateShotCommand } from './ShotCommand.js';

export function tournamentHoleConfig(reference, wind) {
  const base = TEST_ROUND.find(hole => hole.holeId === reference.holeId &&
    hole.courseId === reference.courseId && hole.courseVersion === reference.courseVersion &&
    hole.physicsVersion === reference.physicsVersion);
  if (!base || !wind || wind.holeId !== reference.holeId) throw new Error('Tournament course configuration unavailable');
  return { ...base, wind: { enabled: wind.enabled, speed: wind.speed, direction: wind.direction, coefficient: wind.coefficient,
    seeded: false, seed: wind.seed, maxSpeed: wind.maxSpeed } };
}

export function captureCheckpoint(game) {
  const state = game.exportState();
  if (game.ball.moving || game.hazardRules.pending || game.hazardRules.relief) throw new Error('Cannot checkpoint a moving ball');
  return { ...state, reliefId: game.hazardRules.reliefId };
}

export function restoreCheckpoint(game, checkpoint) {
  const config = game.config;
  if (!checkpoint || checkpoint.schemaVersion !== 1 || checkpoint.holeId !== config.holeId ||
      checkpoint.courseId !== config.courseId || checkpoint.courseVersion !== config.courseVersion ||
      checkpoint.physicsVersion !== config.physicsVersion || checkpoint.ball.moving || checkpoint.hazard.pending) {
    throw new Error('Invalid settled tournament checkpoint');
  }
  game.ball = structuredClone(checkpoint.ball);
  game.shot.reset();
  const { clubSetId: _clubSetId, ...shot } = structuredClone(checkpoint.shot);
  Object.assign(game.shot, shot);
  game.hazardRules.reset();
  Object.assign(game.hazardRules, structuredClone(checkpoint.hazard));
  game.hazardRules.reliefId = checkpoint.reliefId ?? 0;
  game.recoveryVersion = checkpoint.recoveryVersion;
  game.hazards.reset();
  game.physics.collisions.reset();
  game.physics.hole.reset();
  game.runner.reset();
  game.aimInput = 0;
}

export function initialCheckpoint(reference, wind) {
  return captureCheckpoint(new GolfGame(tournamentHoleConfig(reference, wind)));
}

export function simulateTournamentAction(reference, wind, checkpoint, type, command) {
  const config = tournamentHoleConfig(reference, wind);
  const game = new GolfGame(config);
  restoreCheckpoint(game, checkpoint);
  if (game.ball.holed) throw new Error('The hole is already completed');
  if (type === 'relief') {
    if (!game.hazardRules.requestRelief() || !game.hazardRules.confirmRelief(game.hazardRules.relief?.id)) {
      throw new Error('Relief is unavailable');
    }
    return captureCheckpoint(game);
  }
  if (type !== 'shot') throw new Error('Invalid tournament action');
  const validated = validateShotCommand(command, config);
  if (validated.version !== 2 || !game.executeShot(validated)) throw new Error('Shot rejected by the simulation');
  const limit = Math.ceil((game.hazardRegistry.data.safety.maxShotSeconds + 10) / config.fixedStep);
  for (let step = 0; step < limit; step++) {
    game.advance(config.fixedStep);
    if (!game.ball.moving && !game.hazardRules.pending && game.shot.state !== 'BALL_MOVING') return captureCheckpoint(game);
  }
  throw new Error('Shot did not settle');
}
