import test from 'node:test';
import assert from 'node:assert/strict';
import { newSave, applyRewardAction } from '../rewards/localRound.js';

const action = (s,type,extra={}) => ({ type, roundId:s.roundId,generation:s.generation,count:3,...extra });
function finish(s,strokes,par,beamBonus=0) {
  return action(s,'finish',{holeId:'hole-'+s.index,row:{number:s.index+1,strokes,par,penalty:0,beamBonus}});
}
test('each score selects exactly one reward tier and a single eligible beam bonus',()=>{
  const s=newSave();
  for(const [strokes,par,value] of [[1,3,100],[2,5,80],[2,4,60],[3,4,30],[4,4,15],[5,4,8],[6,4,5],[9,4,5]]) {
    const next=applyRewardAction(s,finish(s,strokes,par,100));
    assert.equal(next.balance,value+100);
    assert.equal(next.rows[0].strokes,strokes);
    assert.equal(next.rows[0].basePang,value);
  }
});
test('receipts survive reload, stale inputs and restart without losing the wallet',()=>{
 let s=newSave();const initial=s.roundId, first=finish(s,3,4);
 for(let i=0;i<3;i++){
   const event=finish(s,3,4);s=applyRewardAction(s,event);
   s=JSON.parse(JSON.stringify(s));
   assert.equal(applyRewardAction(s,event),s);
   if(i<2){const next=action(s,'next');s=applyRewardAction(s,next);assert.equal(applyRewardAction(s,next),s);}
 }
 assert.equal(s.balance,90);
 s=applyRewardAction(s,action(s,'restart'));assert.notEqual(s.roundId,initial);
 assert.equal(applyRewardAction(s,first),s);
 s=applyRewardAction(s,finish(s,3,4));assert.equal(s.balance,120);
});
