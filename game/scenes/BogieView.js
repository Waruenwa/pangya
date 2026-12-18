import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import '@babylonjs/loaders/glTF/index.js';

// Feather the contact shadow to keep the feet grounded even beyond the sun shadow map.
function contactShadow(scene, root) {
  const shadow = new Mesh('Bogie contact',scene);
  shadow.parent = root;
  shadow.isPickable = false;
  const data = new VertexData();
  data.positions = [0,.025,0];
  data.colors = [.07,.13,.09,.32];
  data.indices = [];
  for (let i=0; i<32; i++) {
    const a = i*Math.PI/16;
    data.positions.push(1.33*Math.cos(a),.025,.86*Math.sin(a));
    data.colors.push(.07,.13,.09,0);
    data.indices.push(0,i+1,(i+1)%32+1);
  }
  data.applyToMesh(shadow);
  shadow.hasVertexAlpha = true;
  shadow.material = new StandardMaterial('Bogie shadow',scene);
  shadow.material.disableLighting = true;
  shadow.material.emissiveColor.set(1,1,1);
  shadow.material.backFaceCulling = false;
  return shadow;
}

function flightStars(scene, root) {
  const star = new Mesh('Bogie sparkle', scene);
  const data = new VertexData();
  data.positions = [0,0,0];
  data.indices = [];
  for (let i=0; i<8; i++) {
    const angle = i*Math.PI/4, radius = i%2 ? .31 : 1;
    data.positions.push(radius*Math.cos(angle), radius*Math.sin(angle), 0);
    data.indices.push(0,i+1,(i+1)%8+1);
  }
  data.applyToMesh(star);
  star.parent = root;
  star.billboardMode = Mesh.BILLBOARDMODE_ALL;
  star.isPickable = false;
  star.material = new StandardMaterial('Bogie starlight',scene);
  star.material.disableLighting = true;
  star.material.emissiveColor.set(1,.86,.32);
  star.material.backFaceCulling = false;
  return [star, ...Array.from({length:5}, (_,i) => star.clone('Bogie sparkle '+i,root))];
}

// Rigid mesh pivots in bogie.py. The imported root keeps its glTF handedness conversion.
export class BogieView {
  constructor(scene, shadows, source = '/assets/characters/bogie.glb') {
    this.root = new TransformNode('Bogie', scene);
    this.root.setEnabled(false);
    this.shadows = shadows;
    this.time = 0;
    this.lift = 0;
    this.ready = this.load(scene, source).catch(error => {
      if (!this.disposed) console.warn('Bogie unavailable', error);
      return false;
    });
  }

  async load(scene, source) {
    const asset = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
    if (this.disposed || scene.isDisposed) { asset.dispose(); return false; }
    this.asset = asset;
    asset.addAllToScene();
    asset.meshes[0].parent = this.root;
    this.paint = new StandardMaterial('Bogie fleece', scene);
    this.paint.specularColor.set(.045,.045,.045);
    this.paint.emissiveColor.set(.115,.109,.105);
    for (const mesh of asset.meshes) {
      mesh.isPickable = false;
      mesh.hasVertexAlpha = false;
      if (!mesh.getTotalVertices()) continue;
      // StandardMaterial expects display-space vertex tints, glTF stores linear RGB.
      const colors = mesh.getVerticesData('color');
      if (colors) {
        for (let i=0; i<colors.length; i++) if (i%4 !== 3) colors[i] **= 1/2.2;
        mesh.setVerticesData('color', colors);
      }
      mesh.material = this.paint;
      this.shadows?.addShadowCaster(mesh, false);
    }
    this.parts = Object.fromEntries(asset.transformNodes.map(node => [node.name, node]));
    for (const node of asset.transformNodes) node.rotationQuaternion = null;
    this.shadow = contactShadow(scene,this.root);
    this.stars = flightStars(scene,this.root);
    this.pose(0,'idle');
    this.root.setEnabled(true);
    return true;
  }

  pose(dt, mode, crouch = 0, glide = 0) {
    if (!this.parts) return;
    this.time += dt;
    const t = this.time, p = this.parts;
    const run = mode === 'run', sad = mode === 'sad', cheer = mode === 'cheer';
    const leap = cheer || mode === 'jump';
    const stride = run ? Math.sin(t*15) : 0;
    const hop = leap ? Math.max(0, Math.sin(t*7)) : 0;
    const breath = Math.sin(t*3.8);
    const flying = mode === 'fly';
    const flap = Math.sin(t*22)*(1-.78*glide);
    this.shadow.visibility = flying ? 0 : 1-hop*.55;
    for (const [i,star] of this.stars.entries()) {
      star.isVisible = flying;
      if (!flying) continue;
      const phase = (t*1.75+i/this.stars.length)%1;
      star.position.set((i%2 ? 1 : -1)*(.67+phase), .85+.31*(i%3)-phase*.65, -.3-2*phase);
      star.scaling.setAll(.15*Math.sin(Math.PI*phase));
    }
    p.Bounce.scaling.y = 1-.21*crouch;
    p.Bounce.position.y = p.Bounce.scaling.y + .22*stride**2 + hop*(cheer ? .46 : .82);
    p.Bounce.rotation.set(run ? .24 : 0, .14*stride, .06*stride + .035*breath);
    p.Nod.rotation.x = sad ? .38 : .04*breath - .13*hop;
    p.Blink.scaling.y = sad ? .32 : Math.min(1,.055+Math.abs((t+1.5)%3.7-1.85)*13);
    p.Smile.scaling.y = sad ? .18 : 1;
    p.Ribbon.rotation.x = (run ? .15 : 0) + .18*Math.sin(t*(run ? 18 : 5));
    if (flying) {
      p.Bounce.position.y += .32+.065*breath;
      p.Bounce.rotation.set(.5+.22*glide,0,.08*breath);
      p.Nod.rotation.x = -.31;
      p.Ribbon.rotation.x = -.46+.25*Math.sin(t*19);
    }
    for (const [suffix, side] of [['L',-1],['R',1]]) {
      if (flying) {
        p['Boot'+suffix].rotation.x = .57+side*.18*breath;
        p['Paw'+suffix].rotation.set(-.65,0,side*.74);
        p['Sprout'+suffix].rotation.set(-.34,0,side*(-.48+.61*flap));
        continue;
      }
      p['Boot'+suffix].rotation.x = side*stride*1.04 + hop*side*.45;
      p['Paw'+suffix].rotation.x = -side*stride*1.05;
      p['Paw'+suffix].rotation.z = side*(leap ? 1.28+.2*breath : sad ? -.68 : .12*breath);
      p['Sprout'+suffix].rotation.x = (run ? -.66 : 0) + .15*Math.sin(t*(run ? 15 : 4)+side*.4);
      p['Sprout'+suffix].rotation.z = side*(sad ? -.85 : .08*breath);
    }
  }

  follow(game, dt, camera, contactTime = Infinity) {
    if (!this.parts) return;
    const { ball, shot, hazardRules, recoveryVersion, terrain } = game;
    const pos = this.root.position, aim = shot.aim;
    const x = ball.position.x + 2.45*Math.cos(aim);
    const z = ball.position.z - 2.45*Math.sin(aim);
    const reset = this.ball !== ball || this.version !== recoveryVersion;
    this.ball = ball;
    this.version = recoveryVersion;
    const dx = x-pos.x, dz = z-pos.z, distance = Math.hypot(dx,dz);
    // Keep up with drives, then ease into a stop just right of the ball.
    const step = reset ? 1 : Math.min(1, dt*Math.max(8, 10/Math.max(distance,.01)));
    pos.x += dx*step;
    pos.z += dz*step;
    const floor = terrain.heightAt(pos.x,pos.z);
    const sad = hazardRules.pending || (hazardRules.noticeTime > 0 && ['OB','WATER'].includes(hazardRules.lastEvent?.type));
    // Only chase the initial flight. Rebounds and putts stay in the running cycle.
    const airborne = ball.moving && !ball.putting && ball.motionState === 'AIRBORNE' && !sad && !ball.holed;
    const clearance = airborne ? Math.max(0,ball.position.y-floor-game.config.ballRadius) : 0;
    const target = Math.max(0,clearance-.65);
    if (reset || sad || ball.holed || ball.putting) this.lift = 0;
    this.lift += (target-this.lift)*(1-Math.exp(-14*dt));
    if (this.lift < .035) this.lift = 0;
    pos.y = floor+this.lift;
    const running = !reset && (distance > .12 || ball.moving);
    const mode = ball.holed ? 'cheer' : sad ? 'sad' : this.lift ? 'fly' : running ? 'run' : 'idle';
    const chasing = mode === 'run' || mode === 'fly';
    const yaw = chasing ? (distance > .01 ? Math.atan2(dx,dz) : aim) : aim - 2.23;
    const delta = yaw-this.root.rotation.y;
    this.root.rotation.y += Math.atan2(Math.sin(delta),Math.cos(delta))*(reset ? 1 : 1-Math.exp(-12*dt));
    const crouch = shot.state === 'ACCURACY' ? Math.min(1,Math.max(0,1-(contactTime-shot.elapsed)/.28)) : 0;
    const glide = Math.min(1,Math.max(0,-(ball.velocity?.y ?? 0)/8));
    this.pose(dt,mode,crouch,glide);
    // Hide when an orbit puts Bogie directly between the camera and ball.
    const cx = camera.camera.position.x-ball.position.x, cz = camera.camera.position.z-ball.position.z;
    const bx = pos.x-ball.position.x, bz = pos.z-ball.position.z;
    const blocks = cx*bx+cz*bz > 0 && Math.abs(cx*bz-cz*bx) < 1.15*Math.hypot(cx,cz);
    this.root.setEnabled(camera.mode === 'behind' && !blocks);
  }

  dispose() {
    this.disposed = true;
    for (const mesh of this.asset?.meshes ?? []) this.shadows?.removeShadowCaster(mesh,false);
    this.asset?.dispose();
    this.paint?.dispose();
    this.shadow?.material.dispose();
    this.stars?.[0].material.dispose();
    this.root.dispose();
  }
}
