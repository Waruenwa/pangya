const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {GAME_CONFIG:c} = require('../../game/config/gameConfig.js');
const {TerrainSystem} = require('../../game/systems/TerrainSystem.js');
const {greenDistance} = require('../../game/course/surfaceMetadata.js');
const terrain = new TerrainSystem(c);
const file = name => path.join(__dirname,name);
const read = name => JSON.parse(fs.readFileSync(file(name+'.json')));
const cases = ['before','after','matrix-mouse','matrix-touch','cup','soak-before','soak-after'];
const reports = Object.fromEntries(cases.map(name=>[name,read(name)]));
for (const [name,report] of Object.entries(reports)) {
  assert.equal(report.status,'PASS',name);
  assert.deepEqual(report.errors,[],name);
}
const connection = new Map();
const compact = [];
for (const name of cases) for (const shot of reports[name].cases.filter(c=>c.matched)) {
  const powered = shot.audit.samples.filter(sample=>sample.active==='active');
  const first = powered[0], last = powered.at(-1);
  const contact = shot.audit.contacts[0];
  const release = shot.audit.samples.find(sample=>sample.active==='ended');
  const angle = shot.audit.command.aimAngle;
  const normal = first?terrain.normalAt(first.position.x,first.position.z):null;
  const alongSlope = normal?normal.x*Math.sin(angle)+normal.z*Math.cos(angle):null;
  const acrossSlope = normal?normal.x*Math.cos(angle)-normal.z*Math.sin(angle):null;
  const decals = Math.max(0,...shot.audit.frames.map(f=>f[4]));
  const particles = Math.max(0,...shot.audit.frames.map(f=>f[5]));
  const startSample = shot.audit.samples.find(sample=>sample.active==='waiting');
  const speed = v=>Math.hypot(v.x,v.y,v.z);
  const row = {
    run:name, controls:reports[name].profile, club:shot.item.club, range:shot.item.range??null,
    requested:shot.item.type, actual:shot.launched.shotType, power:shot.launched.power,
    originalSpin:shot.audit.command.spin.vertical, from:shot.ready.lie,
    landing:contact?.after.surface??null, firstLanding:contact?.t??null,
    firstLandingVelocity:contact?.after.velocity??null,
    bounces:shot.audit.contacts.filter(contact=>contact.after.motion==='BOUNCING').length,
    waitEntered:startSample?.t??null,
    activation:first?.t??null, delay:first&&contact?first.t-contact.t:null,
    activationSpeed:first?speed(first.velocity):null,
    angularVelocityAtActivation:first?.omega??null, peakAngularVelocity:Math.max(0,...powered.map(s=>Math.abs(s.omega??0))),
    surfaceActive:first?.surface??null, surfacesDuringSpin:[...new Set(powered.map(s=>s.surface))],
    alongSlope, acrossSlope, fringe:first?greenDistance(first.position.x,first.position.z,c.hole,c.surfaceGeometry):null,
    spinEnd:release?.t??(last?.t??null), spinTravel:release?.spinDistance??last?.spinDistance??null,
    timeBeforeStop:shot.audit.tick*c.fixedStep,
    final:shot.settled.position, finalPhase:shot.settled.phase,
    lostTo:shot.settled.hazardEvents?.at(-1)?.type??null,
    penaltyReason:shot.settled.hazardEvents?.at(-1)?.reason??null,
    launchCount:shot.audit.launches, strokeIncrement:shot.launched.strokes-shot.ready.strokes,
    shotIds:[shot.ready.shotId,shot.launched.shotId,shot.settled.shotId],
    tomahawkVfx:shot.audit.tomahawkVfx, peakDecals:decals, peakParticles:particles,
    nearbyObstacle:first?c.obstacles.find(o=>o.collisionEnabled&&Math.hypot(o.position.x-first.position.x,o.position.z-first.position.z)<1.6)?.id??null:null,
    sounds:shot.audit.sound??[],
  };
  assert.equal(row.launchCount,1);
  assert.equal(row.strokeIncrement,1);
  assert.equal(row.shotIds[1],row.shotIds[0]+1);
  assert.equal(row.shotIds[2],row.shotIds[1]);
  assert.ok(decals<=4&&particles<=36);
  if (name!=='before'&&name!=='soak-before') {
    const expected = !['normal','tomahawk'].includes(row.actual);
    assert.equal(Boolean(first),expected,row.requested);
    if (row.actual==='normal'||row.actual.endsWith('topspin')||row.surfaceActive==='bunker')assert.equal(decals,0);
    if (name.startsWith('matrix')&&expected)assert.equal(row.sounds.length,2);
  }
  assert.equal(row.tomahawkVfx,row.actual.startsWith('tomahawk')?1:0);
  if(shot.item.checks) for(const check of shot.item.checks)connection.set(check,row);
  compact.push(row);
}
assert.equal(connection.get('uphill').alongSlope<-.03,true);
assert.equal(connection.get('downhill').alongSlope>.03,true);
assert.equal(Math.abs(connection.get('sidehill').acrossSlope)>.03,true);
assert.equal(connection.get('rough').surfaceActive,'rough');
assert.equal(connection.get('green').surfaceActive,'green');
assert.equal(connection.get('fairway').surfaceActive,'fairway');
assert.equal(connection.get('bunker').surfaceActive,'bunker');
assert.ok(connection.get('fringe').fringe>1.01&&connection.get('fringe').fringe<1.092);
assert.deepEqual(connection.get('green-edge').surfacesDuringSpin,['fairway','green']);
assert.ok(connection.get('tree').nearbyObstacle);
assert.equal(connection.get('water-during-spin').lostTo,'WATER');
assert.equal(connection.get('ob-during-spin').lostTo,'OB');
assert.equal(connection.get('cup').finalPhase,'HOLE_COMPLETE');
assert.equal(reports.cup.holeTransition?.oldDisposed,true);
assert.equal(reports.cup.holeTransition?.sceneDisposed,true);
assert.equal(reports.cup.holeTransition?.oldDecals,0);
assert.equal(reports.cup.holeTransition?.oldRenderLoops,0);

function percentile(samples,fraction){return samples.toSorted((a,b)=>a-b)[Math.floor((samples.length-1)*fraction)];}
const round = v => v===undefined?null:Math.round(v*100)/100;
const performance = {};
for (const name of ['before','after','soak-before','soak-after']) {
  const r=reports[name], frames=r.cases.flatMap(c=>c.audit.frames).filter(row=>row[0]>0);
  performance[name]={
    frames:frames.length, fps:round(frames.length*1000/frames.reduce((total,f)=>total+f[0],0)),
    frameP95Ms:round(percentile(frames.map(f=>f[0]),.95)),
    medianFrameCpuMs:round(percentile(frames.map(f=>f[1]),.5)),
    p95DrawCalls:percentile(frames.map(f=>f[3]).filter(Number.isFinite),.95)??null,
    peakMeshes:Math.max(...frames.map(f=>f[2])),
    peakDecals:Math.max(...frames.map(f=>f[4])),
    peakParticles:Math.max(...frames.map(f=>f[5])),
    settledResources:r.cases.map(c=>c.resources??null),
    resetResources:r.afterReset??null,
  };
}
const csvCell = value => {
  if(value===null||value===undefined)return '';
  const raw=typeof value==='object'?JSON.stringify(value):String(value);
  return /[",\r\n]/.test(raw)?'"'+raw.replaceAll('"','""')+'"':raw;
};
function csv(name,rows) {
  const keys=Object.keys(rows[0]);
  const lines=[keys.join(','),...rows.map(row=>keys.map(key=>csvCell(row[key])).join(','))];
  fs.writeFileSync(file(name),lines.join('\n')+'\n');
}
csv('shots.csv',compact);
const events=cases.flatMap(name=>reports[name].cases.flatMap((shot,index)=>{
  let lastState;
  return shot.audit.samples.flatMap(step=>{
    if(step.active===lastState)return [];
    lastState=step.active;
    return [{run:name, shot:index+1, type:shot.launched.shotType,time:step.t,phase:step.active,
      motion:step.motion,surface:step.surface,position:step.position,velocity:step.velocity,
      angularVelocity:step.omega,spinTravel:step.spinDistance}];
  });
}));
csv('state-transitions.csv',events);
fs.writeFileSync(file('verification.json'),JSON.stringify({status:'PASS',performance,coverage:[...connection.keys()],cases:compact},null,2)+'\n');
console.log('PASS',compact.length,'browser shots,',connection.size,'targeted checks, disposal verified');
console.log(JSON.stringify(performance,null,2));
