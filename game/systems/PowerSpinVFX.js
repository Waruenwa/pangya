import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { SpinLight } from './SpinLight.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';

const SEGMENT_SPACE = .07;
const MAX_SEGMENTS = 144;
const MAX_TRAILS = 4;
const LIFETIME = 10;
const PARTICLES = 36;
const turf = new Set(['tee', 'fairway', 'rough', 'green']);

function texture(scene, name, size, paint) {
  const result = new DynamicTexture(name, { width: size, height: size }, scene, false);
  const context = result.getContext();
  paint(context, size);
  result.hasAlpha = true;
  result.update(false);
  return result;
}

function scorchTexture(scene) {
  return texture(scene, 'power-spin-scorch-texture', 128, (ctx, size) => {
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const center = .056 * Math.sin(y * .1) + .027 * Math.sin(y * .31);
      for (let x = 0; x < size; x++) {
        const edge = Math.max(0, 1 - Math.abs(2 * x / (size - 1) - 1 - center));
        const fleck = ((x * 73856093 ^ y * 19349663) >>> 4) % 23;
        const pixel = (y * size + x) * 4;
        image.data[pixel] = 21 + fleck;
        image.data[pixel + 1] = 15 + fleck;
        image.data[pixel + 2] = 10 + fleck;
        image.data[pixel + 3] = Math.round(250 * edge ** .65 * (.52 + fleck / 48));
      }
    }
    ctx.putImageData(image, 0, 0);
  });
}

class ScorchStrip {
  constructor(scene, texture) {
    this.mesh = new Mesh('power-spin-scorch', scene);
    this.mesh.isPickable = false;
    this.mesh.hasVertexAlpha = true;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.setEnabled(false);
    this.material = new StandardMaterial('power-spin-scorch-mat', scene);
    this.material.diffuseColor = new Color3(.2, .15, .1);
    this.material.diffuseTexture = texture;
    this.material.useAlphaFromDiffuseTexture = true;
    this.material.specularColor = Color3.Black();
    this.material.backFaceCulling = false;
    this.material.zOffset = -1;
    this.mesh.material = this.material;
    this.count = 0;
    this.age = 0;
    this.last = null;
    this.positions = new Float32Array(MAX_SEGMENTS * 12);
    this.colors = new Float32Array(MAX_SEGMENTS * 16);
    const uv = new Float32Array(MAX_SEGMENTS * 8), indices = [];
    for (let i = 0; i < MAX_SEGMENTS; i++) {
      const v = i * 4;
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
    }
    const data = new VertexData();
    data.positions = this.positions;
    data.colors = this.colors;
    data.uvs = uv;
    data.indices = indices;
    data.applyToMesh(this.mesh, true);
  }

  append(a, b, terrain, width) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-5 || this.count >= MAX_SEGMENTS) return false;
    const ox = -dz * width / distance, oz = dx * width / distance;
    const start = this.last ?? [a.x + ox, a.z + oz, a.x - ox, a.z - oz];
    this.last = [b.x + ox, b.z + oz, b.x - ox, b.z - oz];
    const corners = [...start, ...this.last];
    let offset = this.count * 12;
    for (let i = 0; i < corners.length; i += 2) {
      const x = corners[i], z = corners[i + 1];
      this.positions[offset++] = x;
      this.positions[offset++] = terrain.heightAt(x, z) + .023;
      this.positions[offset++] = z;
    }
    const opacity = Math.min(.92, (this.count + 1) * .22);
    const previous = Math.min(.92, this.count * .22);
    this.colors.set([1, 1, 1, previous, 1, 1, 1, previous, 1, 1, 1, opacity, 1, 1, 1, opacity], this.count * 16);
    this.count++;
    return true;
  }

  flush() {
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions);
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.colors);
    this.mesh.setEnabled(true);
  }

  dispose() {
    this.mesh.dispose();
    this.material.dispose();
  }
}

export class PowerSpinVFX {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.light = new SpinLight(scene, terrain);
    this.trails = [];
    this.emitter = new Vector3();
    this.activeMode = null;
  }

  get activeDecals() { return this.trails.length; }
  get particleCount() { return this.particles?.getActiveCount() ?? 0; }

  prepareParticles() {
    if (this.particles) return;
    const dust = new ParticleSystem('power-spin-ground-particles', PARTICLES, this.scene);
    dust.particleTexture = texture(this.scene, 'power-spin-dust-tex', 32, (context, size) => {
      const r = size / 2;
      const glow = context.createRadialGradient(r, r, 0, r, r, r);
      glow.addColorStop(0, '#fff9cd');
      glow.addColorStop(.35, '#e9b270bc');
      glow.addColorStop(1, '#cf945100');
      context.fillStyle = glow;
      context.fillRect(0, 0, size, size);
    });
    dust.emitter = this.emitter;
    dust.emitRate = 46;
    dust.minLifeTime = .13; dust.maxLifeTime = .29;
    dust.minSize = .025; dust.maxSize = .095;
    dust.minEmitPower = .41; dust.maxEmitPower = 1.05;
    dust.gravity = new Vector3(0, -1.8, 0);
    dust.updateSpeed = .012;
    this.particles = dust;
  }

  newTrail() {
    if (!this.scorch) this.scorch = scorchTexture(this.scene);
    if (this.trails.length === MAX_TRAILS) this.trails.shift().dispose();
    this.current = new ScorchStrip(this.scene, this.scorch);
    this.trails.push(this.current);
  }

  update(ball, dt, blocked = false) {
    const state = ball.powerSpin;
    const active = !blocked && ball.moving && !ball.holed && ball.motionState === 'ROLLING' && state?.phase === 'active';
    const mode = active ? (state.direction < 0 ? 'backspin' : 'topspin') : null;
    // Keep the original dust and scorch only for combined Tomahawk shots.
    this.activeMode = mode;
    const dustMode = state?.tomahawk ? mode : null;
    if (dustMode !== this.dustMode) {
      if (dustMode) {
        this.prepareParticles();
        this.particles.start();
      } else this.particles?.stop();
      this.dustMode = dustMode;
      this.previous = null;
      this.current = null;
    }
    if (dustMode) {
      const p = ball.position;
      const surface = this.terrain.surfaceAt(p.x, p.z);
      this.emitter.set(p.x, this.terrain.heightAt(p.x, p.z) + .075, p.z);
      const forward = state.direction;
      this.particles.direction1.set(-ball.heading.x * forward - .24, .27, -ball.heading.z * forward - .24);
      this.particles.direction2.set(-ball.heading.x * forward + .24, .74, -ball.heading.z * forward + .24);
      if (surface === 'bunker') {
        this.particles.color1.set(.91, .75, .51, .60);
        this.particles.color2.set(.76, .54, .32, .72);
      } else {
        this.particles.color1.set(1, .86, .55, .72);
        this.particles.color2.set(.48, .70, .42, .68);
      }
      if (mode === 'backspin') this.sampleTrail(p, state.strength);
    }
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const trail = this.trails[i];
      if (trail === this.current) continue;
      trail.age += dt;
      if (trail.age >= LIFETIME || trail.count === 0) {
        trail.dispose();
        this.trails.splice(i, 1);
      } else trail.material.alpha = 1 - (trail.age / LIFETIME) ** 2;
    }
  }

  sampleTrail(position, strength) {
    const previous = this.previous;
    if (!previous) {
      this.previous = { x: position.x, z: position.z };
      return;
    }
    const distance = Math.hypot(position.x - previous.x, position.z - previous.z);
    if (distance < SEGMENT_SPACE) return;
    let segmentStart = previous, updated = false;
    const count = Math.min(12, Math.ceil(distance / SEGMENT_SPACE));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const end = { x: previous.x + (position.x - previous.x) * t, z: previous.z + (position.z - previous.z) * t };
      const middleX = (segmentStart.x + end.x) * .5, middleZ = (segmentStart.z + end.z) * .5;
      if (turf.has(this.terrain.surfaceAt(middleX, middleZ))) {
        if (!this.current || this.current.count >= MAX_SEGMENTS) {
          this.current?.flush();
          this.newTrail();
        }
        updated = this.current.append(segmentStart, end, this.terrain, .052 + .035 * strength) || updated;
      } else if (this.current) {
        this.current.flush();
        this.current = null;
      }
      segmentStart = end;
    }
    if (updated) this.current?.flush();
    this.previous = { x: position.x, z: position.z };
  }

  clear() {
    this.light.clear();
    this.dustMode = null;
    this.particles?.stop();
    this.particles?.reset();
    this.activeMode = null;
    this.previous = null;
    this.current = null;
    for (const trail of this.trails) trail.dispose();
    this.trails.length = 0;
  }

  dispose() {
    this.clear();
    this.light.dispose();
    this.particles?.dispose();
    this.scorch?.dispose();
  }
}
