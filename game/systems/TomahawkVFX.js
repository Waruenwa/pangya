import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TrailMesh } from '@babylonjs/core/Meshes/trailMesh.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';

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
  constructor(scene) {
    this.scene = scene;
    this.flight = null;
    this.burst = null;
    this.texture = null;
  }

  start(ballMesh, position, type) {
    const accent = accents.get(type);
    if (!this.scene || !ballMesh || !accent) return;
    this.clear();
    ballMesh.computeWorldMatrix(true);
    const layers = [
      { name: 'corona', diameter: .44, length: 38, color: accent, alpha: .57 },
      { name: 'core', diameter: .13, length: 26, color: gold, alpha: .83 },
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
    this.flight = { ballMesh, accent, trails, embers, landingAge: null };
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
    this.burst = { rings, age: 0, duration: landing ? .68 : .48, size: landing ? 10 : 7 };
  }

  update(ball, dt, blocked = false) {
    if (!this.flight && !this.burst) return;
    if (blocked || ball.holed || ball.motionState === 'UNPLAYABLE') {
      this.clear();
      return;
    }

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

  clear() {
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
