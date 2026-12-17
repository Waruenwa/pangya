import { GlowLayer } from '@babylonjs/core/Layers/glowLayer.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TrailMesh } from '@babylonjs/core/Meshes/trailMesh.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { accuracyFeedback } from '../core/ShotCommand.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';

const CYAN = new Color3(0, 1, 1);
const GOLD = new Color3(1, 0.84, 0);

// Use the score bands shared by the gauge, power meter and special shots.
// Only the HUD draws the result, keeping text upright as the camera rotates.
export function isPangyaHit(accuracy, config) {
  return Number.isFinite(accuracy) && accuracyFeedback(accuracy, config) === 'PERFECT';
}

function buildSparkleTexture(scene) {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.hypot(dx, dy);
      const radial = Math.max(0, 1 - dist);
      // Four-point star rays + bright radial core
      const cross = Math.max(
        Math.exp(-Math.abs(dx) * 9) * Math.max(0, 1 - Math.abs(dy)),
        Math.exp(-Math.abs(dy) * 9) * Math.max(0, 1 - Math.abs(dx))
      );
      const facet = Math.max(0, 1 - (Math.abs(dx) + Math.abs(dy)) * 3.2);
      const intensity = Math.min(1, radial ** 5 + cross ** 2 + facet);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(intensity * 255);
    }
  }
  return RawTexture.CreateRGBATexture(data, size, size, scene, false, false);
}

export class PangyaHitVFX {
  constructor(scene) {
    this.scene = scene;
    this._disposed = false;
    this.age = 0;
    this.glowLayer = null;
    this._sparkleTexture = null;

    this._flashes = [];
    this._rings = [];
    this._particles = [];
    this._ballTrails = [];
  }

  _ensureGlowLayer() {
    if (this.glowLayer || this._disposed || !this.scene) return this.glowLayer;
    this.glowLayer = new GlowLayer('pangya-hit-glow', this.scene);
    this.glowLayer.intensity = .78;
    // Isolate glow strictly to meshes tagged with pangyaGlow so clouds/water/HUD lines never bloom.
    this.glowLayer.customEmissiveColorSelector = (mesh, _subMesh, material, result) => {
      if (mesh?.metadata?.pangyaGlow && material?.emissiveColor) {
        const c = material.emissiveColor;
        const a = material.alpha ?? 1;
        result.set(c.r * a, c.g * a, c.b * a, a);
      } else {
        result.set(0, 0, 0, 0);
      }
    };
    return this.glowLayer;
  }

  _ensureSparkleTexture() {
    if (!this._sparkleTexture && !this._disposed && this.scene) {
      this._sparkleTexture = buildSparkleTexture(this.scene);
    }
    return this._sparkleTexture;
  }

  _light(mesh, color, alpha) {
    const material = new StandardMaterial(mesh.name + '-mat', this.scene);
    material.disableLighting = true;
    material.fogEnabled = false;
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    material.alphaMode = Constants.ALPHA_ADD;
    material.emissiveColor = color;
    material.alpha = alpha;
    mesh.material = material;
    mesh.isPickable = false;
    mesh.metadata = { pangyaGlow: true };
    this.glowLayer.addIncludedOnlyMesh(mesh);
    return mesh;
  }

  triggerPangyaHit(position, ball) {
    if (this._disposed || !position) return;
    this.clearActiveEffects();
    this._ensureGlowLayer().isEnabled = true;
    this.age = 0;
    this.originY = position.y;
    const pos = new Vector3(position.x, position.y, position.z);
    const flash = this._light(MeshBuilder.CreateSphere('pangya-flash',
      { diameter: 1, segments: 12 }, this.scene), new Color3(1, 1, 1), .97);
    flash.position.copyFrom(pos);
    flash.scaling.setAll(.42);
    this._flashes.push(flash);

    // Two ground ripples and a tilted halo break up the silhouette at the tee.
    for (let i = 0; i < 3; i++) {
      const ring = this._light(MeshBuilder.CreateTorus('pangya-ring-' + i,
        { diameter: 1, thickness: i === 1 ? .025 : .016, tessellation: 64 }, this.scene),
      i === 1 ? GOLD : CYAN, .9);
      ring.position.copyFrom(pos);
      ring.position.y += .05;
      ring.scaling.setAll(.45);
      if (i === 1) ring.rotation.x = -.48;
      ring.setEnabled(i === 0);
      this._rings.push(ring);
    }
    this.createMagicParticles(pos);
    if (ball?.mesh) this.createBallTrail(ball, pos);
  }

  createMagicParticles(position) {
    const emitPos = new Vector3(position.x, position.y + 0.22, position.z);
    const tex = this._ensureSparkleTexture();

    const configureCommon = ps => {
      ps.particleTexture = tex;
      ps.emitter = emitPos;
      ps.minEmitBox = new Vector3(-0.18, 0, -0.18);
      ps.maxEmitBox = new Vector3(0.18, 0.18, 0.18);
      ps.direction1 = new Vector3(-1.4, 1.1, -1.4);
      ps.direction2 = new Vector3(1.4, 2.6, 1.4);
      ps.gravity = new Vector3(0, -3.6, 0);
      ps.blendMode = ParticleSystem.BLENDMODE_ADD;
      ps.emitRate = 0;
    };

    const cyan = new ParticleSystem('pangya-cyan', 14, this.scene);
    configureCommon(cyan);
    cyan.color1 = new Color4(0, 1, 1, 1);
    cyan.color2 = new Color4(0.1, 0.72, 1, 1);
    cyan.colorDead = new Color4(0, 0.2, 0.4, 0);
    cyan.minSize = 0.16;
    cyan.maxSize = 0.4;
    cyan.minLifeTime = 0.45;
    cyan.maxLifeTime = 0.95;
    cyan.manualEmitCount = 14;
    cyan.minEmitPower = 2.2;
    cyan.maxEmitPower = 5.8;
    cyan.updateSpeed = 0.02;
    cyan.start();

    const gold = new ParticleSystem('pangya-gold', 10, this.scene);
    configureCommon(gold);
    gold.color1 = new Color4(1, 0.86, 0.15, 1);
    gold.color2 = new Color4(1, 0.52, 0.05, 1);
    gold.colorDead = new Color4(0.4, 0.2, 0, 0);
    gold.minSize = 0.13;
    gold.maxSize = 0.46;
    gold.minLifeTime = 0.55;
    gold.maxLifeTime = 0.78;
    gold.manualEmitCount = 10;
    gold.minEmitPower = 2.6;
    gold.maxEmitPower = 6.8;
    gold.updateSpeed = 0.02;
    gold.start();

    const crystal = new ParticleSystem('pangya-crystal', 12, this.scene);
    configureCommon(crystal);
    crystal.minEmitBox = new Vector3(-0.26, 0, -0.26);
    crystal.maxEmitBox = new Vector3(0.26, 0.28, 0.26);
    crystal.color1 = new Color4(1, 1, 1, 1);
    crystal.color2 = new Color4(0.76, 0.9, 1, 1);
    crystal.colorDead = new Color4(0.2, 0.25, 0.35, 0);
    crystal.minSize = 0.20;
    crystal.maxSize = 0.52;
    crystal.minLifeTime = 0.32;
    crystal.maxLifeTime = 0.72;
    crystal.manualEmitCount = 12;
    crystal.minEmitPower = 1.4;
    crystal.maxEmitPower = 4.2;
    crystal.updateSpeed = 0.018;
    crystal.start();

    this._particles.push(cyan, gold, crystal);
  }

  createBallTrail(ball, origin) {
    ball.suppressTrail?.();
    this.ball = ball;
    this.rollAge = 0;
    // Follow the displayed position independently of the ball's spin.
    const anchor = this.anchor = new TransformNode('pangya-trail-anchor', this.scene);
    anchor.position.copyFrom(origin);
    anchor.computeWorldMatrix(true);
    for (const [name, diameter, length, color, alpha] of [
      ['cyan', .16, 32, new Color3(0, .54, 1), .49],
      ['gold', .056, 22, GOLD, .8],
    ]) {
      const mesh = this._light(new TrailMesh('pangya-ball-trail-' + name, anchor, this.scene,
        { diameter, length, sections: 8, autoStart: false }), color, alpha);
      const uv = mesh.getVerticesData(VertexBuffer.UVKind);
      const colors = new Float32Array(uv.length * 2).fill(1);
      for (let i = 1; i < uv.length; i += 2) colors[i * 2 + 1] = uv[i] ** 1.4;
      mesh.setVerticesData(VertexBuffer.ColorKind, colors);
      mesh.hasVertexAlpha = true;
      mesh.metadata.peakAlpha = alpha;
      mesh.reset();
      this._ballTrails.push(mesh);
    }
  }

  update(ball, dt = 1/60, blocked = false) {
    if (this._disposed || !this.glowLayer?.isEnabled) return;
    if (blocked || !ball?.moving || ball.holed || ball.motionState === 'UNPLAYABLE') {
      this.clearActiveEffects();
      return;
    }
    if (dt <= 0) return;
    this.age += dt;
    const flash = this._flashes[0];
    if (flash) {
      const t = Math.min(1, this.age / .09);
      flash.scaling.setAll(.42 + 1.65 * (1 - (1-t)**3));
      flash.material.alpha = .94 * (1-t)**2;
      if (t === 1) this._removeMeshes(this._flashes);
    }
    this._rings.forEach((ring, i) => {
      const t = Math.min(1, (this.age - i * .036) / .35);
      if (t < 0) return;
      ring.setEnabled(true);
      ring.scaling.setAll(.45 + (4.5 - i * .55) * (1 - (1-t)**2));
      if (i === 1) ring.position.y = this.originY + .05 + t * 1.5;
      ring.material.alpha = .95 * (1-t)**1.4;
    });
    if (this.age >= .43) this._removeMeshes(this._rings);
    if (this.age >= 1.6) this._clearParticles();

    if (this.anchor && (this.rollAge > 0 || ball.motionState === 'ROLLING')) {
      this.rollAge += dt;
      const fade = Math.max(0, 1 - this.rollAge / .24);
      for (const mesh of this._ballTrails) mesh.material.alpha = mesh.metadata.peakAlpha * fade;
      if (!fade) this.clearBallTrails();
    }
    if (this.anchor) {
      const p = this.ball.mesh.position;
      const distance = Vector3.Distance(this.anchor.position, p);
      // Subdivide long frames and always end at the current rendered ball.
      const steps = Math.min(16, Math.ceil(distance / .85));
      for (let i = steps; i > 0; i--) {
        Vector3.LerpToRef(this.anchor.position, p, 1/i, this.anchor.position);
        this.anchor.computeWorldMatrix(true);
        for (const mesh of this._ballTrails) mesh.update();
      }
    } else if (this.age >= 1.6) {
      this.glowLayer.isEnabled = false;
    }
  }

  _removeMeshes(meshes) {
    for (const mesh of meshes) {
      this.glowLayer.removeIncludedOnlyMesh(mesh);
      mesh.dispose(false, true);
    }
    meshes.length = 0;
  }

  _clearParticles() {
    for (const ps of this._particles) ps.dispose(false);
    this._particles.length = 0;
  }

  clearBallTrails() {
    this._removeMeshes(this._ballTrails);
    this.anchor?.dispose();
    this.anchor = null;
    if (this.ball) this.ball.trailSuppressed = false;
    this.ball = null;
  }

  clearActiveEffects() {
    this._removeMeshes(this._flashes);
    this._removeMeshes(this._rings);
    this._clearParticles();
    this.clearBallTrails();
    if (this.glowLayer) this.glowLayer.isEnabled = false;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.clearActiveEffects();
    this._sparkleTexture?.dispose();
    this.glowLayer?.dispose();
    this.glowLayer = null;
    this.scene = null;
  }
}
