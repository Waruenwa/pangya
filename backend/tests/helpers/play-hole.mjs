import { GolfGame } from '../../../game/core/GolfGame.js';
import { ShotPrediction } from '../../../game/systems/ShotPrediction.js';
import { planShot } from '../../../game/systems/ShotAssist.js';
import { puttGuide, automaticPuttRange } from '../../../game/systems/PuttGuide.js';
import { tournamentHoleConfig, restoreCheckpoint } from '../../../game/core/TournamentSimulation.js';
import { clubSetFor } from '../../../game/config/clubSet.js';

// Test driver uses the same shot forecast and legal club/power/aim commands as
// a player. No test changes a server ball position, stroke count or hole result.
export function chooseShot(reference, wind, checkpoint) {
  const config = tournamentHoleConfig(reference, wind);
  const game = new GolfGame(config);
  restoreCheckpoint(game, checkpoint);
  const { ball, shot } = game;
  const snapshot = game.snapshot();
  const hole = config.hole;
  const predictor = new ShotPrediction(config, () => shot.strokes);
  const heading = Math.atan2(hole.x - ball.position.x, hole.z - ball.position.z);
  const normalize = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  let best;
  let gap = Infinity;
  let holed = false;

  function test(command) {
    const prediction = predictor.predict(ball, command, game.wind, { includeRoll: true });
    if (!prediction?.endPosition || ['water', 'out-of-bounds'].includes(prediction.kind)) return;
    const end = prediction.endPosition;
    const distance = Math.hypot(end.x - hole.x, end.z - hole.z);
    if (prediction.holed || distance < gap) {
      holed = Boolean(prediction.holed);
      best = command;
      gap = distance;
    }
  }

  shot.aim = heading;
  shot.accuracy = 0;
  shot.spinSettings = { vertical: 0, horizontal: 0 };
  if (snapshot.putting || snapshot.surface === 'green' || snapshot.distance < 5) {
    shot.clubId = 'PT';
    shot.puttRange = automaticPuttRange(config, snapshot.distance, snapshot.elevationDelta);
    for (const offset of [0, 1, -1, 2, -2, 4, -4, 6, -6, 9, -9, 12, -12, 18, -18, 25, -25, 35, -35, 45, -45]) {
      shot.aim = normalize(heading + offset * Math.PI / 180);
      const guide = puttGuide(game, predictor);
      if (!guide) continue;
      for (const delta of [0, -.005, .005, -.015, .015, -.04, .04]) {
        const power = Math.max(.001, Math.min(1, guide.power + delta));
        test({ ...shot.command(ball, power), accuracy: 0 });
        if (holed) return best;
      }
    }
    if (gap < snapshot.distance * .75) return best;
  }

  const recommended = game.shot.resolveClub(ball);
  const clubs = [...new Set([recommended, ...clubSetFor(config).clubs.map(club => club.id).filter(id => id !== 'PT')])];
  for (const club of clubs) {
    shot.clubId = club;
    shot.aim = heading;
    if (club === 'SW') shot.chipRange = snapshot.distance < 12 ? 10 : snapshot.distance < 25 ? 20 : 35;
    const command = { ...shot.command(ball, 1), accuracy: 0 };
    const search = planShot(predictor, ball, command, game.wind, hole);
    let step;
    do { step = search.next(); } while (!step.done);
    if (step.value) test({ ...command, power: step.value.power, aimAngle: step.value.aimAngle });
    if (gap < 2 || (snapshot.distance > 100 && gap < snapshot.distance * .4)) return best;
  }
  if (best && gap < snapshot.distance * .95) return best;

  // Probe a wider safe route when the direct line contains a hazard.
  for (const club of ['1W', '5W', '7I', 'SW', 'PT']) {
    shot.clubId = club;
    for (const offset of [0, 10, -10, 20, -20, 35, -35, 50, -50, 70, -70]) {
      shot.aim = normalize(heading + offset * Math.PI / 180);
      for (const power of [.25, .5, .75, 1]) test({ ...shot.command(ball, power), accuracy: 0 });
    }
  }
  if (!best) throw new Error('No safe shot');
  return best;
}
