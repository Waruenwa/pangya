import test from 'node:test';
import assert from 'node:assert/strict';
import { ShotAudio } from '../systems/ShotAudio.js';

test('shot audio is gesture-lazy, bounded, muted and released on disposal', async () => {
  let creates=0, resumes=0, closes=0, disconnects=0;
  const stops=[];
  const parameter={setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}};
  const context={state:'suspended',currentTime:10,destination:{},
    async resume(){resumes++;},async close(){closes++;},
    createOscillator(){return {frequency:parameter,connect(){},disconnect(){disconnects++;},start(){},stop(time){stops.push(time);this.onended();}};},
    createGain(){return {gain:parameter,connect(){},disconnect(){disconnects++;}};},
  };
  const audio=new ShotAudio(()=>{creates++;return context;});
  assert.equal(creates,0);
  audio.setEnabled(false);audio.play('lock');assert.equal(creates,0);
  audio.setEnabled(true);audio.play('perfect');
  assert.equal(creates,1);assert.equal(resumes,1);assert.equal(stops.length,3);
  assert.ok(stops.every(t=>t>10&&t<10.4));assert.equal(disconnects,6);
  audio.dispose();audio.dispose();audio.play('lock');
  await Promise.resolve();assert.equal(closes,1);assert.equal(stops.length,3);
});

test('unsupported and rejected audio cannot throw into shot input', () => {
  for (const create of [()=>null,()=>{throw new Error('unavailable');},()=>({state:'suspended',resume:()=>Promise.reject(new Error('blocked')),createOscillator(){throw new Error('blocked');},close:()=>Promise.resolve()})]) {
    const audio=new ShotAudio(create);
    assert.doesNotThrow(()=>audio.play('strike'));
    assert.doesNotThrow(()=>audio.dispose());
  }
});
