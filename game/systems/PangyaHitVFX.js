/**
 * PANGYA Hit VFX System
 *
 * Triggers a full anime-style celebration effect whenever the player hits a
 * "PANGYA" shot (accuracy within +/-0.2, covering both PERFECT and GREAT).
 *
 * Effects (all triggered at the moment of club-ball impact):
 *  1. Impact Flash — bright cyan/gold sphere expanding at the ball
 *  2. Energy Rings — 2-3 glowing magical rings expanding outward
 *  3. Magic Particles — cyan, gold, crystal sparkles (ParticleSystem)
 *  4. PANGYA! Text — animated floating billboard above the ball
 *  5. Ball Trail — glowing cyan/gold TrailMesh behind the ball in flight
 *
 * All temporary meshes, particles, animations, and timers are cleaned up
 * automatically. A single shared GlowLayer is used for all effects.
 */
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

const CYAN = new Color3(0, 1, 1);
const GOLD = new Color3(1, 0.84, 0);
const WHITE = new Color3(1, 1, 1);
const PANGYA_ACCURACY_THRESHOLD = 0.2; // PERFECT + GREAT both trigger the full effect

function hasDocument() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

export function isPangyaHit(accuracy) {
  return Math.abs(accuracy) <= PANGYA_ACCURACY_THRESHOLD;
}

export class PangyaHitVFX {
  constructor(scene) {
    this.scene = scene;
    this._disposed = false;
    this._timeouts = [];

    this.glowLayer = new GlowLayer('pangya-hit-glow', scene);
    this.glowLayer.intensity = 2.2;

    this._flashes = [];
    this._rings = [];
    this._particles = [];
    this._texts = [];
    this._ballTrails = [];
  }

  triggerPangyaHit(position, ball) {
    if (this._disposed || !position) return;

    const pos = position.clone ? position.clone() : new Vector3(position.x, position.y, position.z);

    this.createImpactFlash(pos);
    this.createEnergyRings(pos);
    this.createMagicParticles(pos);
    this.createPangyaText(pos);

    if (ball && ball.mesh) {
      this.createBallTrail(ball);
      if (typeof ball.suppressTrail === 'function') ball.suppressTrail();
    }
  }

  // 1. Impact Flash — bright cyan/gold expanding sphere at the ball
  createImpactFlash(position) {
    const flash = MeshBuilder.CreateSphere('pangya-flash', { diameter: 1.2, segments: 24 }, this.scene);
    flash.position.copyFrom(position);
    flash.position.y += 0.2;
    flash.isPickable = false;

    const mat = new StandardMaterial('pangya-flash-mat', this.scene);
    mat.disableLighting = true;
    mat.emissiveColor = CYAN;
    mat.alpha = 1;
    flash.material = mat;

    this.glowLayer.addIncludedOnlyMesh(flash);

    const scaleAnim = new Animation('flash-scale', 'scaling.x', 30, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT);
    scaleAnim.setKeys([
      { frame: 0, value: 0.1 },
      { frame: 10, value: 6.0 },
      { frame: 20, value: 0.1 },
    ]);
    flash.scaling.setAll(0.1);
    flash.animations = [scaleAnim];
    this.scene.beginAnimation(flash, 0, 20, false, 1, () => this._disposeFlash(flash));

    this._flashes.push({ mesh: flash, material: mat });
  }

  // 2. Energy Rings — 3 glowing magical expanding rings
  createEnergyRings(position) {
    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
      const delayMs = i * 60;
      const ring = MeshBuilder.CreateTorus('pangya-ring', { diameter: 0.5, thickness: 0.06, tessellation: 32 }, this.scene);
      ring.position.copyFrom(position);
      ring.position.y += 0.1;
      ring.rotation.x = Math.PI / 2;
      ring.isPickable = false;

      const color = i % 2 === 0 ? CYAN : GOLD;
      const mat = new StandardMaterial(`pangya-ring-mat-${i}`, this.scene);
      mat.disableLighting = true;
      mat.emissiveColor = color;
      mat.alpha = 1;
      ring.material = mat;

      this.glowLayer.addIncludedOnlyMesh(ring);

      const scaleAnim = new Animation('ring-scale', 'scaling.x', 30, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT);
      scaleAnim.setKeys([
        { frame: 0, value: 0.3 },
        { frame: 40, value: 12 },
      ]);
      ring.scaling.setAll(0.3);
      ring.animations = [scaleAnim];

      const t = setTimeout(() => {
        this._timeouts = this._timeouts.filter(x => x !== t);
        if (this._disposed || ring.isDisposed()) return;
        this.scene.beginAnimation(ring, 0, 40, false, 1, () => this._disposeRing(ring));
      }, delayMs);
      this._timeouts.push(t);

      this._rings.push({ mesh: ring, material: mat, timeout: t });
    }
  }

  // 3. Magic Particles — cyan, gold, crystal sparkles
  createMagicParticles(position) {
    const emitPos = new Vector3(position.x, position.y + 0.3, position.z);

    const cyan = new ParticleSystem('pangya-cyan', 150, this.scene);
    cyan.particleEmitter = emitPos;
    cyan.minEmitBox = new Vector3(-0.2, 0, -0.2);
    cyan.maxEmitBox = new Vector3(0.2, 0.2, 0.2);
    cyan.color1 = new Color4(0, 1, 1, 1);
    cyan.color2 = new Color4(0, 0.7, 1, 1);
    cyan.colorDead = new Color4(0, 0.2, 0.4, 0);
    cyan.minSize = 0.12; cyan.maxSize = 0.3;
    cyan.minLife = 0.5; cyan.maxLife = 1.0;
    cyan.emitRate = 300;
    cyan.blendMode = ParticleSystem.BLENDMODE_ONEONE;
    cyan.minEmitPower = 2; cyan.maxEmitPower = 6;
    cyan.updateSpeed = 0.05;
    cyan.start();
    this.glowLayer.addIncludedOnlyMesh(cyan);
    this._particles.push(cyan);

    const gold = new ParticleSystem('pangya-gold', 120, this.scene);
    gold.particleEmitter = emitPos;
    gold.minEmitBox = new Vector3(-0.2, 0, -0.2);
    gold.maxEmitBox = new Vector3(0.2, 0.2, 0.2);
    gold.color1 = new Color4(1, 0.84, 0, 1);
    gold.color2 = new Color4(1, 0.55, 0, 1);
    gold.colorDead = new Color4(0.4, 0.2, 0, 0);
    gold.minSize = 0.15; gold.maxSize = 0.35;
    gold.minLife = 0.6; gold.maxLife = 1.2;
    gold.emitRate = 240;
    gold.blendMode = ParticleSystem.BLENDMODE_ONEONE;
    gold.minEmitPower = 3; gold.maxEmitPower = 8;
    gold.updateSpeed = 0.05;
    gold.start();
    this.glowLayer.addIncludedOnlyMesh(gold);
    this._particles.push(gold);

    const crystal = new ParticleSystem('pangya-crystal', 90, this.scene);
    crystal.particleEmitter = emitPos;
    crystal.minEmitBox = new Vector3(-0.3, 0, -0.3);
    crystal.maxEmitBox = new Vector3(0.3, 0.3, 0.3);
    crystal.color1 = new Color4(1, 1, 1, 1);
    crystal.color2 = new Color4(0.75, 0.88, 1, 1);
    crystal.colorDead = new Color4(0.2, 0.25, 0.35, 0);
    crystal.minSize = 0.1; crystal.maxSize = 0.25;
    crystal.minLife = 0.8; crystal.maxLife = 1.6;
    crystal.emitRate = 180;
    crystal.blendMode = ParticleSystem.BLENDMODE_ONEONE;
    crystal.minEmitPower = 1; crystal.maxEmitPower = 4;
    crystal.updateSpeed = 0.04;
    crystal.start();
    this.glowLayer.addIncludedOnlyMesh(crystal);
    this._particles.push(crystal);

    const stopEmission = () => {
      cyan.emitRate = 0;
      gold.emitRate = 0;
      crystal.emitRate = 0;
    };
    const t1 = setTimeout(stopEmission, 300);
    this._timeouts.push(t1);

    const t2 = setTimeout(() => {
      this._timeouts = this._timeouts.filter(x => x !== t2);
      if (this._disposed) return;
      for (const ps of [cyan, gold, crystal]) {
        try { ps.stop(); } catch {}
        try { ps.dispose(); } catch {}
      }
      this._particles = this._particles.filter(p => p !== cyan && p !== gold && p !== crystal);
    }, 1800);
    this._timeouts.push(t2);
  }