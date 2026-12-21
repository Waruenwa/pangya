import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from '../core/GolfGame.js';
import { previewCommand } from '../systems/ShotPrediction.js';

// Power fraction and absolute aim in radians. Play from each real resting
// position with the default wind, automatic club choice and ordinary contact.
const routes = [
  [[.55,-.09174],[.6,.0747],[.6015,.2509]],
  [[.65,-.08515],[.6045,-.10211]],
  [[.73,.24469],[.574,-.06479]],
  [[.807,-.00209]],
  [[.66,-.09329],[.9287,.19946]],
  [[.75,.03517],[.6,-.05317],[.6354,-.3346]],
];

for (const [i, shots] of routes.entries()) {
  const config = TEST_ROUND[i+6];
  test(config.courseName + ' has a regulation route without penalty', () => {
    const game = new GolfGame(config);
    for (const [power, aimAngle] of shots) {
      assert.ok(game.executeShot({ ...previewCommand(game), power, aimAngle }));
      for (let tick=0; tick<2100 && (game.ball.moving || game.hazardRules.pending); tick++) {
        game.advance(1/60);
      }
      assert.equal(game.ball.moving, false);
    }
    const s = game.snapshot();
    assert.equal(s.strokes, config.par-2);
    assert.ok(s.surface === 'green' || game.ball.holed);
    assert.ok(s.distance < 6);
  });
}
