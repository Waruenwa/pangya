import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from '../core/GolfGame.js';
import { previewCommand } from '../systems/ShotPrediction.js';

// Power fraction and absolute aim in radians. Play from each real resting
// position with the default wind, automatic club choice and ordinary contact.
const routes = [
  [[.55,-.09174],[.6,.0747],[.66,.20937]],
  [[.65,-.08515],[.69,-.11181]],
  [[.73,.24469],[.65,-.04989]],
  [[.8,-.03]],
  [[.66,-.09329],[.95,.21795]],
  [[.75,.03517],[.6,-.05317],[.65,-.34866]],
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
