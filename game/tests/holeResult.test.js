import assert from 'node:assert/strict';
import test from 'node:test';
import { holeResult } from '../systems/HoleResult.js';
import { newSave, applyRewardAction } from '../rewards/localRound.js';

test('result artwork follows the actual score and keeps the reward tier intact', () => {
  for (const [par, strokes, theme, duration, score] of [
    [3,1,'ace',4000,'-2'], [4,1,'ace',4000,'-3'], [5,2,'albatross',3500,'-3'],
    [5,3,'eagle',3000,'-2'], [4,3,'birdie',2500,'-1'], [4,4,'par',2000,'±0'],
    [4,5,'bogey',1500,'+1'], [4,6,'double',2000,'+2'], [4,7,'triple',2000,'+3'], [4,8,'triple',2000,'+4'],
  ]) {
    const save = newSave();
    const [row] = applyRewardAction(save, { type:'finish', roundId:save.roundId, generation:0,
      holeId:'test', row:{ par, strokes, beamBonus:0 } }).rows;
    const result = holeResult(Object.freeze(row));
    assert.deepEqual([result.theme,result.duration,result.score,result.dark], [theme,duration,score,strokes > par]);
    if (strokes - par >= 2) assert.equal(row.tier,'other');
  }
});
