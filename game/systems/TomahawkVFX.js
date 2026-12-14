import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TrailMesh } from '@babylonjs/core/Meshes/trailMesh.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';

import { TomahawkArt } from './TomahawkArt.js';

const accents = new Map([
  ['tomahawk', new Color3(1, .26, .045)],
  ['tomahawk_backspin', new Color3(1, .14, .35)],
  ['tomahawk_topspin', new Color3(1, .55, .045)],
]);
const gold = new Color3(1, .79, .33);
const trailFadeSeconds = .28;

export function isTomahawkShot(type) {
  return accents.has(type);
}

function emissiveMaterial(scene, name, color, alpha) {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.fogEnabled = false;
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  material.alphaMode = Constants.ALPHA_ADD;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = color;
  material.alpha = alpha;
  return material;
}

function fadeTrailTowardTail(mesh) {
  const uv = mesh.getVerticesData(VertexBuffer.UVKind);
  const colors = new Float32Array(uv.length * 2).fill(1);
  for (let i = 1; i < uv.length; i += 2) colors[i * 2 + 1] = uv[i] ** 1.55;
  mesh.setVerticesData(VertexBuffer.ColorKind, colors);
  mesh.hasVertexAlpha = true;
}

function emberTexture(scene) {
  const size = 16;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
      pixels[(y * size + x) * 4 + 3] = Math.round(255 * Math.max(0, 1 - distance) ** 1.25);
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, size, size, scene, false, false);
  texture.name = 'tomahawk-ember';
  return texture;
}

export class TomahawkVFX {
  constructor(scene, heightAt) {
    this.heightAt = heightAt;
    this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.scene = scene;
    this.flight = null;
    this.burst = null;
    this.texture = null;
  }

  get phase() {
    if (this.charge) return 'charge';
    if (this.burst?.landing) return 'landing';
    if (this.burst && this.burst.age < .19) return 'launch';
    if (this.flight) return this.flight.dive > 0 ? 'descent' : 'flight';
    return null;
  }

  draw(camera) {
    if (!this.phase) {
      this.art?.dispose();
      this.art = null;
      return;
    }
    const art = this.art ??= new TomahawkArt(this.scene);
    art.begin(camera);
    if (this.charge) art.charge(this.charge.position, this.charge.age, this.charge.power);
    if (this.flight?.landingAge === null) {
      const { path, age, dive } = this.flight;
      art.meteor(path, age, dive);
    }
    if (this.burst) {
      const { position, age, duration, landing } = this.burst;
      art.flash(position, age / duration, landing, this.heightAt);
      const shake = (landing ? .095 : .042) * Math.max(0, 1-age/.22)**2;
      if (camera?.targetScreenOffset && shake && !this.reducedMotion?.matches) {
        this.shakenCamera = camera;
        camera.targetScreenOffset.set(shake*Math.sin(age*115), shake*Math.cos(age*91));
      }
    }
    art.finish();
  }

  resetShake() {
    this.shakenCamera?.targetScreenOffset.set(0,0);
    this.shakenCamera = null;
  }

  start(ballMesh, position, type) {
    const accent = accents.get(type);
    if (!this.scene || !ballMesh || !accent) return;
    this.clear(true);
    ballMesh.computeWorldMatrix(true);
    const layers = [
      { name: 'corona', diameter: .18, length: 19, color: accent, alpha: .23 },
      { name: 'core', diameter: .06, length: 17, color: gold, alpha: .39 },
    ];
    const trails = layers.map(({ name, diameter, length, color, alpha }) => {
      const mesh = new TrailMesh('tomahawk-trail-' + name, ballMesh, this.scene,
        { diameter, length, sections: 6, autoStart: false });
      mesh.material = emissiveMaterial(this.scene, mesh.name + '-mat', color, alpha);
      mesh.isPickable = false;
      fadeTrailTowardTail(mesh);
      return { mesh, alpha };
    });
    this.texture ??= emberTexture(this.scene);
    const embers = new ParticleSystem('tomahawk-embers', 64, this.scene);
    embers.particleTexture = this.texture;
    embers.emitter = ballMesh;
    embers.emitRate = 74;
    embers.minEmitPower = .3;
    embers.maxEmitPower = 1.25;
    embers.minLifeTime = .13;
    embers.maxLifeTime = .31;
    embers.minSize = .16;
    embers.maxSize = .42;
    embers.color1 = new Color4(1, .76, .29, .94);
    embers.color2 = new Color4(accent.r, accent.g, accent.b, .86);
    embers.colorDead = new Color4(accent.r, .06, .025, 0);
    embers.blendMode = ParticleSystem.BLENDMODE_ADD;
    embers.gravity = new Vector3(0, -.8, 0);
    embers.direction1.set(-.75, -.35, -.75);
    embers.direction2.set(.75, .35, .75);
    embers.updateSpeed = .016;
    embers.start();
    this.flight = { ballMesh, accent, trails, embers, landingAge: null, path: [ballMesh.position.clone()], age: 0, dive: 0 };
    this.startBurst(position, accent, false);
  }

  startBurst(position, accent, landing) {
    this.clearBurst();
    const rings = [accent, gold].map((color, index) => {
      const phase = landing ? 'landing' : 'launch';
      const ring = MeshBuilder.CreateTorus('tomahawk-' + phase + '-ring-' + index,
        { diameter: 1, thickness: index === 0 ? .065 : .038, tessellation: 32 }, this.scene);
      ring.position.set(position.x, position.y + (index === 0 ? .04 : .14), position.z);
      if (!landing && index === 1) ring.rotation.z = .38;
      ring.material = emissiveMaterial(this.scene, ring.name + '-mat', color, .92);
      ring.scaling.setAll(.56);
      ring.isPickable = false;
      return ring;
    });
    this.burst = { rings, landing, position: new Vector3(position.x,position.y,position.z), age: 0, duration: landing ? .68 : .48, size: landing ? 10 : 7 };
  }

  update(ball, dt, blocked = false, shot = null) {
    this.resetShake();
    const charging = isTomahawkShot(shot?.shotType) && shot.pangyaGauge >= 1 &&
      (shot.state === 'POWER' || (shot.state === 'ACCURACY' && shot.power + 1e-9 >= .8));
    if (!charging && !this.flight && !this.burst && !this.charge) return;
    if (blocked || ball.holed || ball.motionState === 'UNPLAYABLE') {
      this.clear();
      return;
    }

    if (charging) {
      if (this.burst || this.flight) this.clear(true);
      const { x,y,z } = ball.position;
      this.charge = { position: new Vector3(x,y,z), age: (this.charge?.age ?? 0)+dt, power: shot.power };
    } else this.charge = null;
    const flight = this.flight;
    if (flight && flight.landingAge === null && !isTomahawkShot(ball.specialLanding)) {
      // The physics engine consumes specialLanding at the first powered ground contact.
      flight.landingAge = 0;
      flight.embers.stop();
      this.startBurst(ball.position, flight.accent, true);
    } else if (flight && flight.landingAge === null && !ball.moving) {
      this.clear();
      return;
    }

    if (flight?.landingAge === null && dt > 0) {
      // GolfBall.sync has moved the ball for this frame; sample the new transform.
      flight.age += dt;
      if (ball.velocity?.y < -1) flight.dive = Math.min(1,flight.dive + dt*2);
      flight.path.unshift(flight.ballMesh.position.clone());
      const reach = 11 + flight.dive*7;
      while (flight.path.length > 2 && (flight.path.length > 96 ||
        Vector3.Distance(flight.path[0],flight.path.at(-2)) > reach)) flight.path.pop();
      flight.ballMesh.computeWorldMatrix(true);
      for (const { mesh } of flight.trails) mesh.update();
    }

    if (flight?.landingAge != null) {
      flight.landingAge += dt;
      const remaining = Math.max(0, 1 - flight.landingAge / trailFadeSeconds);
      for (const { mesh, alpha } of flight.trails) mesh.material.alpha = alpha * remaining;
      if (remaining === 0) this.clearFlight();
    }

    if (this.burst) {
      this.burst.age += dt;
      if (this.burst.age >= this.burst.duration) {
        this.clearBurst();
      } else {
        for (const [index, ring] of this.burst.rings.entries()) {
          const t = Math.max(0, (this.burst.age / this.burst.duration - index * .13) / (1 - index * .13));
          ring.scaling.setAll(.56 + this.burst.size * (1 - (1 - t) ** 2) * (1 - index * .17));
          ring.material.alpha = .95 * (1 - t) ** 1.35;
        }
      }
    }
    this.draw(this.scene.activeCamera);
  }

  clearFlight() {
    if (!this.flight) return;
    this.flight.embers.dispose(false);
    for (const { mesh } of this.flight.trails) mesh.dispose(false, true);
    this.flight = null;
  }

  clearBurst() {
    if (!this.burst) return;
    for (const ring of this.burst.rings) ring.dispose(false, true);
    this.burst = null;
  }

  clear(keepArt = false) {
    this.resetShake();
    this.charge = null;
    if (!keepArt) {
      this.art?.dispose();
      this.art = null;
    }
    this.clearFlight();
    this.clearBurst();
  }

  dispose() {
    this.clear();
    this.texture?.dispose();
    this.texture = null;
    this.scene = null;
  }
}
