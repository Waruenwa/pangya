import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { PhysicsSystem, FixedStepRunner, createBallState } from '../systems/PhysicsSystem.js';
import { ShotSystem } from '../systems/ShotSystem.js';
import { normalAt, terrainContact } from '../physics/TerrainContact.js';

const config = { ...GAME_CONFIG, tee: { x: 0, z: 0 }, hole: { x: 1000, z: 1000 },
  obstacles: [], vegetationPhysics: false };

function observe(type, { surface = 'fairway', slopeX = 0, slopeZ = 0, power = .86, amount = 0,
  accuracy = 0, club = '7I', range, fps = 60 } = {}) {
  const terrain = {
    heightAt: (x,z) => slopeX*x + slopeZ*z,
    surfaceAt: () => surface,
    propertiesAt: () => config.surfaces[surface],
  };
  terrain.normalAt = () => normalAt({ heightAt: terrain.heightAt },0,0);
  const physics = new PhysicsSystem(config,terrain);
  const shots = new ShotSystem(config,terrain);
  const ball = createBallState(config);
  ball.position.y = terrainContact(terrain,ball.position,config.ballRadius).centerHeight;
  assert.equal(shots.setClub(club,ball), true);
  if (range && club === 'SW') assert.equal(shots.setChipRange(range,ball),true);
  assert.equal(shots.setShotType(type,ball),true);
  shots.power = power;
  if (amount) shots.setSpin('vertical',amount,ball);
  assert.equal(shots.launch(ball,{...shots.command(ball),accuracy},{x:0,z:0}),true);
  const positions = [];
  const transitions = [];
  let first, velocityBeforeContact, velocityAtContact;
  const ground = physics.groundContact;
  physics.groundContact = state => {
    if (first === undefined) velocityBeforeContact = state.velocity.z;
    ground(state);
    if (first === undefined) {
      first = positions.length;
      velocityAtContact = state.velocity.z;
    }
  };
  let previous;
  const runner = new FixedStepRunner(dt=>{
    if (!ball.moving) return;
    physics.step(ball,dt);
    assert.ok(['x','y','z'].every(axis=>Number.isFinite(ball.position[axis])&&Number.isFinite(ball.velocity[axis])));
    positions.push({position:{...ball.position},state:ball.motionState});
    const current = ball.powerSpin?.phase;
    if (current !== previous) {
      transitions.push({phase:current,tick:positions.length-1,velocity:{...ball.velocity},state:ball.motionState,
        angular:ball.powerSpin?.angularSpeed});
      previous = current;
    }
    if (current === 'active') {
      assert.equal(ball.moving,true);
      assert.equal(shots.press(ball),false);
    }
    shots.settle(ball);
  },config);
  for (let i=0;i<fps*30&&ball.moving;i++) runner.advance(1/fps);
  assert.equal(ball.moving,false,JSON.stringify({type,surface,slopeX,slopeZ,spin:ball.powerSpin}));
  assert.equal(shots.strokes,1);
  assert.equal(shots.state,'IDLE');
  return { ball, transitions, positions, first, velocityBeforeContact, velocityAtContact,
    active: transitions.find(phase=>phase.phase==='active') };
}

test('backspin retains forward travel after first contact, reverses once on the ground and finishes the same stroke',()=>{
  const result=observe('backspin');
  assert.ok(result.velocityAtContact>0);
  assert.ok(result.ball.powerSpin.bounces>=1);
  assert.ok(result.active.tick>result.first+12);
  assert.equal(result.active.state,'ROLLING');
  assert.ok(result.ball.powerSpin.activationSpeed<=.22);
  assert.ok(result.active.angular<0);
  assert.ok(result.ball.powerSpin.distance>.6);
  assert.deepEqual(result.transitions.map(t=>t.phase),['approach','waiting','active','ended']);
});

test('topspin waits for a separate rest gate instead of checking early like backspin',()=>{
  const back=observe('backspin'), top=observe('topspin');
  assert.ok(top.velocityAtContact>0);
  assert.ok(top.active.tick-top.first>back.active.tick-back.first);
  assert.ok(top.ball.powerSpin.activationSpeed<=config.stopSpeed*2);
  assert.ok(top.active.angular>0);
  assert.ok(top.ball.powerSpin.distance>.6);
  assert.deepEqual(top.transitions.map(t=>t.phase),['approach','waiting','active','ended']);
});

test('Tomahawk combinations plant first and activate ground spin once with a gap from the impact',()=>{
  const normal=observe('tomahawk');
  assert.equal(normal.ball.powerSpin,undefined);
  for(const direction of ['backspin','topspin']){
    const powered=observe('tomahawk_'+direction);
    assert.ok(Math.abs(powered.velocityAtContact - powered.velocityBeforeContact * .14)<1e-8);
    assert.ok(powered.active.tick-powered.first>=75);
    assert.equal(powered.transitions.filter(t=>t.phase==='active').length,1);
    assert.equal(powered.ball.powerSpin.phase,'ended');
  }
});

test('missed timing, low Tomahawk power, a normal spin setting and a putter cannot arm ground power',()=>{
  for(const result of [
    observe('topspin',{accuracy:.47}), observe('backspin',{accuracy:.47}),
    observe('tomahawk_backspin',{power:.55}), observe('normal',{amount:-.95}),
    observe('backspin',{surface:'green',club:'PT',power:.33}),
  ]) {
    assert.equal(result.ball.powerSpin,undefined);
    assert.equal(result.ball.shotType,'normal');
  }
});

test('ground spin amount and rough reduce travel while rendered update rates leave the physics trace identical',()=>{
  const defaults=observe('backspin');
  const light=observe('backspin',{amount:-.32});
  const rough=observe('backspin',{surface:'rough',amount:-.32});
  assert.ok(defaults.ball.powerSpin.distance>light.ball.powerSpin.distance);
  assert.ok(light.ball.powerSpin.distance>rough.ball.powerSpin.distance);
  for(const fps of [30,120])assert.deepEqual(observe('backspin',{fps}).positions,defaults.positions);
});

test('short SW and a sloping lie settle without lingering in the active phase',()=>{
  for(const [type,surface,slopeX,slopeZ,range] of [
    ['backspin','green',.02,.035,10], ['topspin','fairway',-.045,-.028,20],
    ['backspin','bunker',.07,-.015,35],
  ]) {
    const result=observe(type,{surface,club:'SW',range,slopeX,slopeZ,power:.46});
    assert.ok(result.active);
    assert.equal(result.ball.powerSpin.phase,'ended');
    assert.equal(result.ball.motionState,'RESTING');
  }
});
