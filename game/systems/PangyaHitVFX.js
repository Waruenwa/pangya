/**
 * PANGYA Hit VFX System
 *
 * Triggers a full anime-style celebration effect whenever the player hits a
 * "PANGYA" shot (accuracy within +/-0.2, covering both PERFECT and GREAT).
 *
 * Effects (all triggered at the moment of club-ball impact):
 *  1. Impact Flash — bright cyan/gold sphere expanding at the ball
 *  2. Energy Rings — 3 glowing magical rings expanding outward
 *  3. Magic Particles — cyan, gold, crystal sparkles (ParticleSystem)
 *  4. PANGYA! Text — animated floating billboard above the ball
 *  5. Ball Trail — glowing cyan/gold TrailMesh behind the ball in flight
 *
 * All temporary meshes, particles, animations, textures, and timers are cleaned up
 * automatically. A single shared GlowLayer is lazily initialized on first hit.
 */
import '@babylonjs/core/Animations/animatable.js';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TrailMesh } from '@babylonjs/core/Meshes/trailMesh.js';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Animation } from '@babylonjs/core/Animations/animation.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';

const CYAN = new Color3(0, 1, 1);
const GOLD = new Color3(1, 0.84, 0);
const WHITE = new Color3(1, 1, 1);
const PANGYA_ACCURACY_THRESHOLD = 0.2; // PERFECT + GREAT both trigger the full effect

function hasDocument() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

export function isPangyaHit(accuracy) {
  return Number.isFinite(accuracy) && Math.abs(accuracy) <= PANGYA_ACCURACY_THRESHOLD;
}

function buildSparkleTexture(scene) {
  const size = 32;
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
      const intensity = Math.min(1, radial * radial * 0.9 + cross * 0.85);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(intensity * 255);
    }
  }
  return RawTexture.CreateRGBATexture(data, size, size, scene, false, false);
}

function drawPangyaBanner(tex) {
  const ctx = tex.getContext();
  if (!ctx) return;
  const W = 512;
  const H = 160;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 900 88px system-ui, -apple-system, "Segoe UI", sans-serif';

  // Outer cyan magical aura
  ctx.shadowColor = 'rgba(0, 255, 255, 0.95)';
  ctx.shadowBlur = 22;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#083a5e';
  ctx.strokeText('PANGYA!', W / 2, H / 2 + 4);

  // Crisp white inner rim
  ctx.shadowBlur = 0;
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText('PANGYA!', W / 2, H / 2 + 4);

  // Gold-to-pink anime gradient fill
  const grad = ctx.createLinearGradient(0, 26, 0, H - 26);
  grad.addColorStop(0, '#fff9c4');
  grad.addColorStop(0.45, '#ffd740');
  grad.addColorStop(1, '#ff4081');
  ctx.fillStyle = grad;
  ctx.fillText('PANGYA!', W / 2, H / 2 + 4);
  ctx.restore();
  tex.update(false);
}

export class PangyaHitVFX {
  constructor(scene) {
    this.scene = scene;
    this._disposed = false;
    this._timeouts = [];
    this.glowLayer = null;
    this._sparkleTexture = null;

    this._flashes = [];
    this._rings = [];
    this._particles = [];
    this._texts = [];
    this._ballTrails = [];
  }

  _ensureGlowLayer() {
    if (this.glowLayer || this._disposed || !this.scene) return this.glowLayer;
    this.glowLayer = new GlowLayer('pangya-hit-glow', this.scene);
    this.glowLayer.intensity = 1.9;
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

  _schedule(fn, delayMs) {
    const timer = setTimeout(() => {
      this._timeouts = this._timeouts.filter(x => x !== timer);
      if (!this._disposed) fn();
    }, delayMs);
    timer.unref?.();
    this._timeouts.push(timer);
    return timer;
  }

  triggerPangyaHit(position, ball) {
    if (this._disposed || !position || !this.scene) return;
    this._ensureGlowLayer();

    const pos = position.clone ? position.clone() : new Vector3(position.x, position.y, position.z);

    this.createImpactFlash(pos);
    this.createEnergyRings(pos);
    this.createMagicParticles(pos);
    this.createPangyaText(pos);

    if (ball && ball.mesh) {
      if (typeof ball.suppressTrail === 'function') ball.suppressTrail();
      this.createBallTrail(ball);
    }
  }

  // 1. Impact Flash — bright cyan/gold expanding sphere at the ball
  createImpactFlash(position) {
    const flash = MeshBuilder.CreateSphere('pangya-flash', { diameter: 1.0, segments: 20 }, this.scene);
    flash.position.copyFrom(position);
    flash.position.y += 0.15;
    flash.isPickable = false;
    flash.metadata = { pangyaGlow: true };

    const mat = new StandardMaterial('pangya-flash-mat', this.scene);
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    mat.emissiveColor = CYAN;
    mat.alpha = 0.92;
    flash.material = mat;

    this.glowLayer?.addIncludedOnlyMesh(flash);

    const scaleAnim = new Animation(
      'pangya-flash-scale',
      'scaling',
      60,
      Animation.ANIMATIONTYPE_VECTOR3,
      Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    scaleAnim.setKeys([
      { frame: 0, value: new Vector3(0.15, 0.15, 0.15) },
      { frame: 10, value: new Vector3(3.4, 3.4, 3.4) },
      { frame: 22, value: new Vector3(4.8, 4.8, 4.8) },
    ]);

    const alphaAnim = new Animation(
      'pangya-flash-alpha',
      'material.alpha',
      60,
      Animation.ANIMATIONTYPE_FLOAT,
      Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    alphaAnim.setKeys([
      { frame: 0, value: 0.92 },
      { frame: 8, value: 0.65 },
      { frame: 22, value: 0 },
    ]);

    flash.scaling.setAll(0.15);
    flash.animations = [scaleAnim, alphaAnim];
    const entry = { mesh: flash, material: mat };
    this._flashes.push(entry);
    this.scene.beginAnimation(flash, 0, 22, false, 1, () => this._disposeFlash(entry));
  }

  _disposeFlash(entry) {
    this._flashes = this._flashes.filter(item => item !== entry);
    if (!entry) return;
    if (entry.mesh && !entry.mesh.isDisposed()) {
      this.glowLayer?.removeIncludedOnlyMesh(entry.mesh);
      entry.mesh.dispose();
    }
    entry.material?.dispose();
  }

  // 2. Energy Rings — 3 glowing magical expanding rings
  createEnergyRings(position) {
    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
      const delayMs = i * 65;
      const ring = MeshBuilder.CreateTorus(
        `pangya-ring-${i}`,
        { diameter: 0.6, thickness: 0.055, tessellation: 32 },
        this.scene
      );
      ring.position.copyFrom(position);
      ring.position.y += 0.08 + i * 0.03;
      ring.isPickable = false;
      ring.setEnabled(delayMs === 0);
      ring.metadata = { pangyaGlow: true };

      const color = i % 2 === 0 ? CYAN : GOLD;
      const mat = new StandardMaterial(`pangya-ring-mat-${i}`, this.scene);
      mat.disableLighting = true;
      mat.emissiveColor = color;
      mat.alpha = 0.95;
      ring.material = mat;

      this.glowLayer?.addIncludedOnlyMesh(ring);

      const scaleAnim = new Animation(
        `pangya-ring-scale-${i}`,
        'scaling',
        60,
        Animation.ANIMATIONTYPE_VECTOR3,
        Animation.ANIMATIONLOOPMODE_CONSTANT
      );
      const maxScale = 7.5 + i * 1.8;
      scaleAnim.setKeys([
        { frame: 0, value: new Vector3(0.3, 0.3, 0.3) },
        { frame: 36, value: new Vector3(maxScale, 1.0, maxScale) },
      ]);

      const alphaAnim = new Animation(
        `pangya-ring-alpha-${i}`,
        'material.alpha',
        60,
        Animation.ANIMATIONTYPE_FLOAT,
        Animation.ANIMATIONLOOPMODE_CONSTANT
      );
      alphaAnim.setKeys([
        { frame: 0, value: 0.95 },
        { frame: 14, value: 0.72 },
        { frame: 36, value: 0 },
      ]);

      ring.scaling.setAll(0.3);
      ring.animations = [scaleAnim, alphaAnim];

      const entry = { mesh: ring, material: mat };
      this._rings.push(entry);

      const startRing = () => {
        if (this._disposed || ring.isDisposed()) return;
        ring.setEnabled(true);
        this.scene.beginAnimation(ring, 0, 36, false, 1, () => this._disposeRing(entry));
      };
      if (delayMs === 0) startRing();
      else this._schedule(startRing, delayMs);
    }
  }

  _disposeRing(entry) {
    this._rings = this._rings.filter(item => item !== entry);
    if (!entry) return;
    if (entry.mesh && !entry.mesh.isDisposed()) {
      this.glowLayer?.removeIncludedOnlyMesh(entry.mesh);
      entry.mesh.dispose();
    }
    entry.material?.dispose();
  }

  // 3. Magic Particles — cyan, gold, crystal sparkles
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
      ps.blendMode = ParticleSystem.BLENDMODE_ONEONE;
    };

    const cyan = new ParticleSystem('pangya-cyan', 140, this.scene);
    configureCommon(cyan);
    cyan.color1 = new Color4(0, 1, 1, 1);
    cyan.color2 = new Color4(0.1, 0.72, 1, 1);
    cyan.colorDead = new Color4(0, 0.2, 0.4, 0);
    cyan.minSize = 0.11;
    cyan.maxSize = 0.28;
    cyan.minLifeTime = 0.45;
    cyan.maxLifeTime = 0.95;
    cyan.emitRate = 280;
    cyan.minEmitPower = 2.2;
    cyan.maxEmitPower = 5.8;
    cyan.updateSpeed = 0.02;
    cyan.start();

    const gold = new ParticleSystem('pangya-gold', 110, this.scene);
    configureCommon(gold);
    gold.color1 = new Color4(1, 0.86, 0.15, 1);
    gold.color2 = new Color4(1, 0.52, 0.05, 1);
    gold.colorDead = new Color4(0.4, 0.2, 0, 0);
    gold.minSize = 0.13;
    gold.maxSize = 0.32;
    gold.minLifeTime = 0.55;
    gold.maxLifeTime = 1.15;
    gold.emitRate = 220;
    gold.minEmitPower = 2.6;
    gold.maxEmitPower = 6.8;
    gold.updateSpeed = 0.02;
    gold.start();

    const crystal = new ParticleSystem('pangya-crystal', 80, this.scene);
    configureCommon(crystal);
    crystal.minEmitBox = new Vector3(-0.26, 0, -0.26);
    crystal.maxEmitBox = new Vector3(0.26, 0.28, 0.26);
    crystal.color1 = new Color4(1, 1, 1, 1);
    crystal.color2 = new Color4(0.76, 0.9, 1, 1);
    crystal.colorDead = new Color4(0.2, 0.25, 0.35, 0);
    crystal.minSize = 0.09;
    crystal.maxSize = 0.22;
    crystal.minLifeTime = 0.65;
    crystal.maxLifeTime = 1.35;
    crystal.emitRate = 160;
    crystal.minEmitPower = 1.4;
    crystal.maxEmitPower = 4.2;
    crystal.updateSpeed = 0.018;
    crystal.start();

    const batch = [cyan, gold, crystal];
    this._particles.push(...batch);

    this._schedule(() => {
      for (const ps of batch) ps.emitRate = 0;
    }, 280);

    this._schedule(() => {
      for (const ps of batch) this._disposeParticleSystem(ps);
    }, 1600);
  }

  _disposeParticleSystem(ps) {
    this._particles = this._particles.filter(item => item !== ps);
    if (!ps) return;
    try {
      ps.stop();
    } catch {}
    // Detach shared sparkle texture before disposing the particle system so the shared texture survives for future hits.
    ps.particleTexture = null;
    try {
      ps.dispose(false);
    } catch {}
  }

  // 4. PANGYA! Text — animated floating billboard above the ball
  createPangyaText(position) {
    const plane = MeshBuilder.CreatePlane('pangya-text', { width: 2.8, height: 0.88 }, this.scene);
    const startY = position.y + 0.95;
    plane.position.set(position.x, startY, position.z);
    plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
    plane.isPickable = false;

    const mat = new StandardMaterial('pangya-text-mat', this.scene);
    mat.disableLighting = true;
    mat.backFaceCulling = false;
    mat.fogEnabled = false;
    mat.emissiveColor = WHITE;

    let tex = null;
    if (hasDocument()) {
      tex = new DynamicTexture('pangya-text-tex', { width: 512, height: 160 }, this.scene, false);
      tex.hasAlpha = true;
      drawPangyaBanner(tex);
      mat.diffuseTexture = tex;
      mat.opacityTexture = tex;
      mat.useAlphaFromDiffuseTexture = true;
    } else {
      mat.emissiveColor = GOLD;
    }
    plane.material = mat;

    const riseAnim = new Animation(
      'pangya-text-rise',
      'position.y',
      60,
      Animation.ANIMATIONTYPE_FLOAT,
      Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    riseAnim.setKeys([
      { frame: 0, value: startY },
      { frame: 18, value: startY + 0.95 },
      { frame: 54, value: startY + 1.75 },
    ]);

    const scaleAnim = new Animation(
      'pangya-text-scale',
      'scaling',
      60,
      Animation.ANIMATIONTYPE_VECTOR3,
      Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    scaleAnim.setKeys([
      { frame: 0, value: new Vector3(0.25, 0.25, 0.25) },
      { frame: 10, value: new Vector3(1.22, 1.22, 1.22) },
      { frame: 18, value: new Vector3(1.0, 1.0, 1.0) },
      { frame: 54, value: new Vector3(1.05, 1.05, 1.05) },
    ]);

    const alphaAnim = new Animation(
      'pangya-text-alpha',
      'material.alpha',
      60,
      Animation.ANIMATIONTYPE_FLOAT,
      Animation.ANIMATIONLOOPMODE_CONSTANT
    );
    alphaAnim.setKeys([
      { frame: 0, value: 0.0 },
      { frame: 6, value: 1.0 },
      { frame: 38, value: 1.0 },
      { frame: 54, value: 0.0 },
    ]);

    plane.scaling.setAll(0.25);
    plane.animations = [riseAnim, scaleAnim, alphaAnim];
    const entry = { mesh: plane, material: mat, texture: tex };
    this._texts.push(entry);
    this.scene.beginAnimation(plane, 0, 54, false, 1, () => this._disposeText(entry));
  }

  _disposeText(entry) {
    this._texts = this._texts.filter(item => item !== entry);
    if (!entry) return;
    if (entry.mesh && !entry.mesh.isDisposed()) entry.mesh.dispose();
    entry.texture?.dispose();
    entry.material?.dispose();
  }

  // 5. Ball Trail — glowing cyan/gold TrailMesh behind the ball in flight
  createBallTrail(ball) {
    this.clearBallTrails();
    if (!ball?.mesh || this._disposed) return;

    const outer = new TrailMesh(
      'pangya-ball-trail-cyan',
      ball.mesh,
      this.scene,
      { diameter: 0.14, length: 36, sections: 6, autoStart: true }
    );
    outer.isPickable = false;
    outer.metadata = { pangyaGlow: true };
    const outerMat = new StandardMaterial('pangya-ball-trail-cyan-mat', this.scene);
    outerMat.disableLighting = true;
    outerMat.backFaceCulling = false;
    outerMat.fogEnabled = false;
    outerMat.emissiveColor = CYAN;
    outerMat.alpha = 0.78;
    outer.material = outerMat;

    const core = new TrailMesh(
      'pangya-ball-trail-gold',
      ball.mesh,
      this.scene,
      { diameter: 0.065, length: 24, sections: 5, autoStart: true }
    );
    core.isPickable = false;
    core.metadata = { pangyaGlow: true };
    const coreMat = new StandardMaterial('pangya-ball-trail-gold-mat', this.scene);
    coreMat.disableLighting = true;
    coreMat.backFaceCulling = false;
    coreMat.fogEnabled = false;
    coreMat.emissiveColor = GOLD;
    coreMat.alpha = 0.92;
    core.material = coreMat;

    this.glowLayer?.addIncludedOnlyMesh(outer);
    this.glowLayer?.addIncludedOnlyMesh(core);

    this._ballTrails.push(
      { mesh: outer, material: outerMat },
      { mesh: core, material: coreMat }
    );
  }

  update(ball) {
    if (this._disposed) return;
    if (this._ballTrails.length > 0 && !ball?.moving) {
      this.clearBallTrails();
    }
  }

  clearBallTrails() {
    const trails = this._ballTrails.splice(0, this._ballTrails.length);
    for (const entry of trails) {
      if (entry.mesh && !entry.mesh.isDisposed()) {
        try {
          entry.mesh.stop?.();
        } catch {}
        this.glowLayer?.removeIncludedOnlyMesh(entry.mesh);
        entry.mesh.dispose();
      }
      entry.material?.dispose();
    }
  }

  clearActiveEffects() {
    for (const t of this._timeouts) clearTimeout(t);
    this._timeouts.length = 0;

    for (const entry of [...this._flashes]) this._disposeFlash(entry);
    for (const entry of [...this._rings]) this._disposeRing(entry);
    for (const ps of [...this._particles]) this._disposeParticleSystem(ps);
    for (const entry of [...this._texts]) this._disposeText(entry);
    this.clearBallTrails();
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.clearActiveEffects();
    this._sparkleTexture?.dispose();
    this._sparkleTexture = null;
    this.glowLayer?.dispose();
    this.glowLayer = null;
    this.scene = null;
  }
}
