import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AudioBank, labSounds, samples, shotSounds, gamePerfect, impacts } from '../audio/AudioBank.js';
import { channels } from '../audio/AudioMixer.js';
import { playSequence } from '../audio/ShotSequence.js';
import { ShotAudio } from '../systems/ShotAudio.js';
import { timeToPerfect } from '../systems/ShotGauge.js';
import { GAME_CONFIG } from '../config/gameConfig.js';

function setup() {
  const sources = [];
  const parameter = () => ({
    setValueAtTime(value) { this.value = value; }, linearRampToValueAtTime(){},
    exponentialRampToValueAtTime(){}, cancelScheduledValues(){}, setTargetAtTime(){},
  });
  const node = () => ({context, connect(target){this.target=target;}, disconnect(){}});
  const source = () => ({
    ...node(), frequency:parameter(),
    start(at){this.at=at; sources.push(this);}, stop(at=0){this.end=at;},
  });
  const context = {
    state:'running', currentTime:7, destination:{}, createWaveShaper:node,
    sampleRate:48000, createBuffer:()=>({getChannelData:()=>new Float32Array(48000)}),
    createBiquadFilter:()=>({...node(),frequency:parameter(),Q:parameter()}),
    createGain:()=>({...node(),gain:parameter()}), createOscillator:source,
    createBufferSource:source, async close(){}, async decodeAudioData(data){return data;},
  };
  const audio = new ShotAudio(()=>context);
  audio.unlock();
  return {audio,sources,context};
}

test('game Perfect plays Sky Chime immediately and leaves other grades alone',()=>{
  const {audio,sources,context}=setup();
  for (const id of [...shotSounds,...labSounds]) audio.bank.buffers.set(id,{id});
  audio.feedback('PERFECT',1);
  audio.feedback('PERFECT',1);
  assert.equal(sources.length,1);
  assert.equal(sources[0].buffer.id,gamePerfect);
  assert.equal(sources[0].at,context.currentTime);
  assert.equal(sources[0].target.target,audio.mixer.bus('magic'));
  for(const [i,grade] of ['GREAT','GOOD','MISS'].entries()) audio.feedback(grade,i+2);
  assert.equal(sources.filter(s=>s.buffer).length,1);
  audio.dispose();
});

test('Perfect fallback starts synchronously once per event and reset cancels scheduled tones',()=>{
  const {audio,sources,context}=setup();
  audio.feedback('PERFECT',1);
  assert.equal(sources[0].at,context.currentTime);
  audio.feedback('PERFECT',1);
  assert.equal(sources.length,3);
  audio.stopAll();
  assert.ok(sources.every(source=>source.end===0));
  audio.feedback('PERFECT',1);
  assert.equal(sources.length,6);
  audio.dispose();
});

test('audio bank shares in-flight loads, retries failure and ignores a stale announcement',async t=>{
  const {audio,context,sources}=setup();
  let requests=0;
  t.mock.method(globalThis,'fetch',async()=>({ok:++requests>1,arrayBuffer:async()=>new ArrayBuffer(8)}));
  const bank=new AudioBank(context);
  assert.equal(await bank.load('driver'),null);
  const first=bank.load('driver');
  assert.equal(first,bank.load('driver'));
  assert.equal(await first,await bank.load('driver'));
  assert.equal(requests,2);
  bank.dispose();
  assert.equal(await bank.load('driver'),null);
  const result=audio.announce('birdie');
  audio.stopAll();
  await result;
  assert.equal(sources.length,0);
  audio.dispose();
});

test('independent buses, mute, fallback and master ceiling',()=>{
  const {audio,sources}=setup();
  assert.equal(new Set(channels.map(c=>audio.mixer.bus(c))).size,6);
  audio.mixer.set('impact',0);
  audio.play('driver');
  assert.equal(sources[0].target.target.gain.value,0);
  audio.play('perfect-b');
  assert.equal(sources.at(-1).target.target,audio.mixer.bus('magic'));
  assert.ok(audio.mixer.ceiling.curve.every(v=>Math.abs(v)<1));
  const count=sources.length;
  audio.setEnabled(false);
  audio.play('start');
  assert.equal(sources.length,count);
  assert.equal(audio.master.gain.value,0);
  audio.setEnabled(true);
  assert.equal(audio.master.gain.value,.75);
  audio.dispose();
});

for (const profile of ['classic','touch']) test('lab follows gauge and schedules a single contact on '+profile,()=>{
  const {audio,sources}=setup();
  for(const id of labSounds) audio.bank.buffers.set(id,{id});
  const timing=playSequence(audio,'perfect-a','iron',profile);
  const [swing,ping,hit]=sources.filter(s=>s.buffer?.id && s.buffer.id!=='lift');
  assert.ok(Math.abs(timing.contact-timing.lock-timeToPerfect(.8,GAME_CONFIG,profile))<1e-8);
  assert.ok(swing.at<ping.at);
  assert.equal(ping.at,hit.at);
  assert.equal(hit.at,timing.start+timing.contact);
  audio.stopAll();
  assert.ok(sources.every(s=>s.end===0));
  audio.dispose();
});

test('Audition WAVs are non-silent 48 kHz PCM with headroom and comparable Perfect attack levels',()=>{
  for (const id of labSounds) {
    const wav=readFileSync(new URL('../../public'+samples[id],import.meta.url));
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(24),48000);
    assert.equal(wav.readUInt16LE(34),16);
    const pcm=new Int16Array(wav.buffer,wav.byteOffset+44,(wav.length-44)/2);
    assert.ok(pcm.every(x=>Math.abs(x)<30000));
    assert.ok(pcm.some(x=>Math.abs(x)>3000));
    if (id.startsWith('perfect-')) {
      const attack=pcm.subarray(0,9600*2);
      const rms=Math.sqrt(attack.reduce((sum,x)=>sum+x*x,0)/attack.length)/32768;
      assert.ok(Math.abs(rms-.13)<.002);
    }
  }
});

test('each club hits once at confirmation, no putter whoosh and no impact during preparation',()=>{
  for (const club of impacts) {
    const {audio,sources,context}=setup();
    for (const id of shotSounds) audio.bank.buffers.set(id,{id});
    audio.prepareSwing(2,club,false,.8);
    assert.equal(sources.some(s=>s.buffer.id==='swing'),club!=='putter');
    assert.ok(!sources.some(s=>s.buffer.id===club));
    context.currentTime+=2;
    audio.feedback('PERFECT',1,club,.8);
    audio.feedback('PERFECT',1,club,.8);
    assert.deepEqual(sources.filter(s=>s.at===context.currentTime).map(s=>s.buffer.id),[gamePerfect,club]);
    audio.dispose();
  }
});

test('Tomahawk resolves on contact, no duplicate launch or landing across frames',()=>{
  for (const grade of ['GREAT','PERFECT']) {
    const {audio,sources,context}=setup();
    for (const id of shotSounds) audio.bank.buffers.set(id,{id});
    audio.prepareSwing(3,'driver',true,.9);
    audio.setTomahawk('charge');
    assert.equal(sources.filter(s=>s.buffer?.id==='charge').length,1);
    context.currentTime+=2.6;
    audio.feedback(grade,1,'driver',.9,true);
    assert.equal(sources.find(s=>s.buffer?.id==='swing').end,0);
    if (grade==='PERFECT') {
      for(const phase of ['launch','launch','flight','descent','landing','landing']) audio.setTomahawk(phase);
    }
    for(const id of ['launch','landing']) {
      assert.equal(sources.filter(s=>s.buffer?.id===id).length,grade==='PERFECT'?1:0);
    }
    audio.dispose();
  }
});
