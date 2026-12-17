import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GAME_CONFIG } from '../config/gameConfig.js';

const TRAIL_POINTS = 22;

function trailColorFor(ball) {
  const type = ball?.shotType ?? 'normal';
  if (type === 'tomahawk_backspin') return [1.0, 0.32, 0.64];
  if (type === 'tomahawk_topspin') return [1.0, 0.84, 0.18];
  if (type === 'tomahawk') return [1.0, 0.52, 0.14];
  if (type === 'backspin' || (ball?.spin?.vertical ?? 0) <= -0.45) return [0.24, 0.78, 1.0];
  if (type === 'topspin' || (ball?.spin?.vertical ?? 0) >= 0.45) return [0.34, 1.0, 0.56];
  return [0.92, 0.98, 1.0];
}

function createBallSpinTexture(scene) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const tex = new DynamicTexture('golf-ball-spin-tex', { width: 128, height: 64 }, scene, false);
  const ctx = tex.getContext();
  if (!ctx) return null;
  ctx.fillStyle = '#fffdf4';
  ctx.fillRect(0, 0, 128, 64);
  // Subtle dimple pattern
  ctx.fillStyle = 'rgba(130, 152, 174, 0.24)';
  for (let y = 6; y < 64; y += 8) {
    for (let x = (y % 16 === 6 ? 4 : 8); x < 128; x += 10) {
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Crisp PangYa-style alignment band + coral/cyan dots so 3D rotation is unmistakably visible
  ctx.fillStyle = 'rgba(30, 136, 229, 0.85)';
  ctx.fillRect(0, 30, 128, 4);
  ctx.fillStyle = '#ff2f7a';
  ctx.beginPath();
  ctx.arc(32, 32, 6, 0, Math.PI * 2);
  ctx.arc(96, 32, 6, 0, Math.PI * 2);
  ctx.fill();
  tex.update(false);
  return tex;
}

export class GolfBall {
  constructor(scene, material, radius = GAME_CONFIG.ballRadius) {
    this.scene = scene;
    this.radius = radius;
    this.mesh = MeshBuilder.CreateSphere('golf-ball', { diameter: radius * 2, segments: 20 }, scene);
    this.mesh.material = material;
    this.mesh.rotationQuaternion = Quaternion.Identity();
    this.spinAxis = new Vector3();
    this.spinStep = Quaternion.Identity();
    this.spinTexture = createBallSpinTexture(scene);
    if (this.spinTexture && material && !material.diffuseTexture) {
      material.diffuseTexture = this.spinTexture;
    }
    this.trailPoints = [];
    this.trailMesh = null;
    this.trailMaterial = null;
    this.trailPositions = null;
    this.trailColors = null;
    this.trailSuppressed = false;
  }

  suppressTrail() {
    this.clearTrail();
    this.trailSuppressed = true;
  }

  ensureTrail() {
    if (this.trailMesh || !this.scene) return;
    const quads = TRAIL_POINTS - 1;
    this.trailPositions = new Float32Array(quads * 12);
    this.trailColors = new Float32Array(quads * 16);
    const indices = [];
    for (let i = 0; i < quads; i++) {
      const v = i * 4;
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    this.trailMesh = new Mesh('golf-ball-trail', this.scene);
    const data = new VertexData();
    data.positions = this.trailPositions;
    data.colors = this.trailColors;
    data.indices = indices;
    data.applyToMesh(this.trailMesh, true);
    this.trailMaterial = new StandardMaterial('golf-ball-trail-mat', this.scene);
    this.trailMaterial.disableLighting = true;
    this.trailMaterial.emissiveColor = Color3.White();
    this.trailMaterial.backFaceCulling = false;
    this.trailMaterial.fogEnabled = false;
    this.trailMaterial.alpha = 0.85;
    this.trailMaterial.needAlphaBlending = () => true;
    this.trailMesh.material = this.trailMaterial;
    this.trailMesh.isPickable = false;
    this.trailMesh.hasVertexAlpha = true;
    this.trailMesh.doNotSyncBoundingInfo = true;
  }

  clearTrail() {
    this.trailSuppressed = false;
    this.trailPoints.length = 0;
    this.trailMesh?.dispose();
    this.trailMaterial?.dispose();
    this.trailMesh = null;
    this.trailMaterial = null;
    this.trailPositions = null;
    this.trailColors = null;
  }

  updateTrail(position, ball) {
    if (ball?.rimRoll) {
      if (this.trailMesh) this.clearTrail();
      return;
    }
    if (!ball?.moving) {
      this.trailSuppressed = false;
      if (this.trailMesh) this.clearTrail();
      return;
    }
    if (this.trailSuppressed) return;
    const last = this.trailPoints[this.trailPoints.length - 1];
    if (!last || Math.hypot(position.x - last.x, position.y - last.y, position.z - last.z) >= 0.35) {
      this.trailPoints.push({ x: position.x, y: position.y, z: position.z });
      if (this.trailPoints.length > TRAIL_POINTS) this.trailPoints.shift();
    }
    if (this.trailPoints.length < 2) return;
    this.ensureTrail();
    if (!this.trailMesh) return;
    const col = trailColorFor(ball);
    const quads = TRAIL_POINTS - 1;
    const count = this.trailPoints.length - 1;
    for (let i = 0; i < quads; i++) {
      if (i >= count) {
        this.trailPositions.fill(0, i * 12, (i + 1) * 12);
        this.trailColors.fill(0, i * 16, (i + 1) * 16);
        continue;
      }
      const a = this.trailPoints[i];
      const b = this.trailPoints[i + 1];
      const t0 = i / count;
      const t1 = (i + 1) / count;
      const w0 = this.radius * 0.9 * t0;
      const w1 = this.radius * 0.9 * t1;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const px = -dz / len;
      const pz = dx / len;
      this.trailPositions.set(
        [
          a.x - px * w0, a.y, a.z - pz * w0,
          a.x + px * w0, a.y, a.z + pz * w0,
          b.x - px * w1, b.y, b.z - pz * w1,
          b.x + px * w1, b.y, b.z + pz * w1,
        ],
        i * 12
      );
      const a0 = t0 * 0.65;
      const a1 = t1 * 0.85;
      this.trailColors.set(
        [
          col[0], col[1], col[2], a0,
          col[0], col[1], col[2], a0,
          col[0], col[1], col[2], a1,
          col[0], col[1], col[2], a1,
        ],
        i * 16
      );
    }
    this.trailMesh.updateVerticesData(VertexBuffer.PositionKind, this.trailPositions, true);
    this.trailMesh.updateVerticesData(VertexBuffer.ColorKind, this.trailColors);
  }

  sync(position, ball = null, dt = 0) {
    const current = this.mesh.position;
    if (current.x !== position.x || current.y !== position.y || current.z !== position.z) {
      this.mesh.position.set(position.x, position.y, position.z);
    }
    if (ball?.moving && dt > 0) {
      const vx = ball.velocity?.x ?? 0;
      const vz = ball.velocity?.z ?? 0;
      const hx = ball.heading?.x ?? 0;
      const hz = ball.heading?.z ?? 1;
      // Translate ground roll into rotation only while the ball contacts the turf.
      // In flight its visible direction comes from the signed spin on the shot.
      const roll = ball.motionState === 'ROLLING' ? 1 / Math.max(0.05, this.radius) : 0;
      const poweredRate = ball.powerSpin?.phase === 'active' ? ball.powerSpin.angularSpeed : 0;
      const verticalRate = (ball.spin?.vertical ?? 0) * 26 + poweredRate;
      const sideRate = (ball.spin?.horizontal ?? 0) * 18;
      this.spinAxis.set(vz * roll + hz * verticalRate, sideRate, -vx * roll - hx * verticalRate);
      const angularSpeed = this.spinAxis.length();
      if (angularSpeed > 1e-6) {
        const orientation = this.mesh.rotationQuaternion;
        Quaternion.RotationAxisToRef(this.spinAxis, angularSpeed * dt, this.spinStep);
        this.spinStep.multiplyToRef(orientation, orientation).normalize();
      }
    }
    if (ball) this.updateTrail(position, ball);
  }

  dispose() {
    this.clearTrail();
    this.spinTexture?.dispose();
    this.spinTexture = null;
  }
}
