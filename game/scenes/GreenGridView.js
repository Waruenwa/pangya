import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';

const GRID_STEP = 1;
const BEAD_SIZE_PUTT = 0.043;
const BEAD_SIZE_ZOOM = 0.036;
const BEAD_SIDES = 6;
const BEAD_UPDATE_INTERVAL = 1 / 30;

export class GreenGridView {
  constructor(scene, terrain, config) {
    this.scene = scene;
    this.terrain = terrain;
    this.config = config;
    this.active = false;
    this.phase = 0;
    this.beadTimer = 0;
    this.gridMesh = null;
    this.beadMesh = null;
    this.material = null;
    this.beads = [];
  }

  build(mode, axisAngle = 0, marker = null) {
    this.clear();
    const hole = this.config.hole;
    if (!hole && !marker) return;

    const isZoom = mode === 'landing';
    const showGrid = mode === 'landing' || mode === 'putt';
    const { center = hole, radiusX, radiusZ } = this.config.surfaceGeometry.green;
    const halfCells = Math.ceil(Math.max(radiusX, radiusZ));
    const clearCup = this.config.holeRadius + .32;
    const isGreen = (x, z) => this.terrain.surfaceAt(x, z) === 'green';
    const yAt = (x, z, lift = 0.044) => this.terrain.heightAt(x, z) + lift;

    const fx = Math.sin(axisAngle);
    const fz = Math.cos(axisAngle);
    const rx = fz;
    const rz = -fx;
    const toWorld = (u, v) => ({
      x: center.x + rx * u + fx * v,
      z: center.z + rz * u + fz * v,
    });

    const lineColor = isZoom ? [0.042, 0.20, 0.105, 0.54] : [0.038, 0.19, 0.105, 0.61];
    const lineWidth = isZoom ? 0.012 : 0.011;

    const quads = [];
    const beads = [];

    const pushFlatQuad = (x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4, c1, c2 = c1, c3 = c1, c4 = c1) => {
      quads.push({
        pos: [x1, y1, z1, x2, y2, z2, x3, y3, z3, x4, y4, z4],
        col: [...c1, ...c2, ...c3, ...c4],
      });
    };

    const pushLineSegment = (x1, z1, x2, z2, color, width, lift = 0.044) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz) || 1;
      const px = (-dz / len) * width;
      const pz = (dx / len) * width;
      const y1 = yAt(x1, z1, lift);
      const y2 = yAt(x2, z2, lift);
      pushFlatQuad(
        x1 - px, y1, z1 - pz,
        x1 + px, y1, z1 + pz,
        x2 - px, y2, z2 - pz,
        x2 + px, y2, z2 + pz,
        color
      );
    };

    if (showGrid && hole) {
      const visible = point => isGreen(point.x, point.z) &&
        Math.hypot(point.x - hole.x, point.z - hole.z) > clearCup;
      for (const [du, dv, dx, dz] of [[1, 0, rx, rz], [0, 1, fx, fz]]) {
        for (let iu = -halfCells; iu < halfCells; iu++) {
          for (let iv = -halfCells; iv < halfCells; iv++) {
            const u = (iu - .5) * GRID_STEP, v = (iv - .5) * GRID_STEP;
            const p0 = toWorld(u, v), mid = toWorld(u + du * .5, v + dv * .5);
            const p1 = toWorld(u + du, v + dv);
            // Leave an uncluttered halo around the physical opening.
            if (![p0, mid, p1].every(visible)) continue;
            pushLineSegment(p0.x, p0.z, mid.x, mid.z, lineColor, lineWidth);
            pushLineSegment(mid.x, mid.z, p1.x, p1.z, lineColor, lineWidth);
            if ((iu + iv + du) % 2 !== 0) continue;
            const n = this.terrain.normalAt(mid.x, mid.z);
            const along = n.x * dx + n.z * dz, slope = Math.abs(along);
            if (slope < .006) continue;
            const sign = Math.sign(along);
            beads.push({ x: mid.x, z: mid.z, dx: dx * sign, dz: dz * sign, slope,
              speed: Math.min(.81, .13 + slope * 8),
              seed: (((iu * 7 + iv * 13 + du * 3) % 10) + 10) / 10 });
          }
        }
      }
    }

    // Optional aiming marker has its own location and never covers the cup.
    if (marker) {
      const my = this.terrain.heightAt(marker.x, marker.z);
      const mRingSegs = 24;
      const mR = 0.32;
      const mW = 0.06;
      const mCol = [1.0, 0.56, 0.12, 0.96];
      for (let i = 0; i < mRingSegs; i++) {
        const a0 = (i / mRingSegs) * Math.PI * 2;
        const a1 = ((i + 1) / mRingSegs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        pushFlatQuad(
          marker.x + c0 * (mR - mW), my + 0.065, marker.z + s0 * (mR - mW),
          marker.x + c0 * (mR + mW), my + 0.065, marker.z + s0 * (mR + mW),
          marker.x + c1 * (mR - mW), my + 0.065, marker.z + s1 * (mR - mW),
          marker.x + c1 * (mR + mW), my + 0.065, marker.z + s1 * (mR + mW),
          mCol
        );
      }
      // Vertical glowing orange marker beacon
      for (const ang of [0, Math.PI / 2]) {
        const ax = Math.cos(ang) * 0.055, az = Math.sin(ang) * 0.055;
        pushFlatQuad(
          marker.x - ax, my + 0.05, marker.z - az,
          marker.x + ax, my + 0.05, marker.z + az,
          marker.x - ax * 0.4, my + 2.2, marker.z - az * 0.4,
          marker.x + ax * 0.4, my + 2.2, marker.z + az * 0.4,
          [1.0, 0.62, 0.14, 0.92],
          [1.0, 0.62, 0.14, 0.92],
          [1.0, 0.92, 0.55, 0.0],
          [1.0, 0.92, 0.55, 0.0]
        );
      }
    }

    if (!quads.length && !beads.length) return;

    this.material = new StandardMaterial('pangya-green-grid-mat', this.scene);
    this.material.disableLighting = true;
    this.material.emissiveColor = Color3.White();
    this.material.backFaceCulling = false;
    this.material.fogEnabled = false;
    this.material.alpha = 0.96;
    this.material.needAlphaBlending = () => true;
    this.material.freeze();

    if (quads.length) {
      const gPos = new Float32Array(quads.length * 12);
      const gCol = new Float32Array(quads.length * 16);
      const gIdx = [];
      for (let i = 0; i < quads.length; i++) {
        const v = i * 4;
        gIdx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        gPos.set(quads[i].pos, i * 12);
        gCol.set(quads[i].col, i * 16);
      }
      this.gridMesh = new Mesh('pangya-green-grid', this.scene);
      const gData = new VertexData();
      gData.positions = gPos;
      gData.colors = gCol;
      gData.indices = gIdx;
      gData.applyToMesh(this.gridMesh, false);
      this.gridMesh.material = this.material;
      this.gridMesh.isPickable = false;
      this.gridMesh.hasVertexAlpha = true;
      this.gridMesh.doNotSyncBoundingInfo = true;
      this.gridMesh.freezeWorldMatrix();
    }

    this.mode = mode;
    this.beads = beads;
    if (beads.length) {
      const vertsPerBead = BEAD_SIDES + 1;
      this.beadPositions = new Float32Array(beads.length * vertsPerBead * 3);
      this.beadColors = new Float32Array(beads.length * vertsPerBead * 4);
      const bIdx = [];
      for (let i = 0; i < beads.length; i++) {
        const base = i * vertsPerBead;
        for (let k = 0; k < BEAD_SIDES; k++) {
          bIdx.push(base, base + 1 + k, base + 1 + ((k + 1) % BEAD_SIDES));
        }
      }
      this.beadMesh = new Mesh('pangya-green-beads', this.scene);
      const bData = new VertexData();
      bData.positions = this.beadPositions;
      bData.colors = this.beadColors;
      bData.indices = bIdx;
      bData.applyToMesh(this.beadMesh, true);
      this.beadMesh.material = this.material;
      this.beadMesh.isPickable = false;
      this.beadMesh.hasVertexAlpha = true;
      this.beadMesh.doNotSyncBoundingInfo = true;
      this.beadMesh.freezeWorldMatrix();
      this.updateBeads(0, true);
    }

    const mKey = marker ? `${marker.x.toFixed(2)},${marker.z.toFixed(2)}` : 'none';
    this.anchorKey = `${mode}:${Math.round(axisAngle * 100)}:${hole?.x ?? 0},${hole?.z ?? 0}:${mKey}`;
  }

  updateBeads(dt, force = false) {
    if (!this.beadMesh || !this.beads.length) return;
    this.phase += dt;
    this.beadTimer += dt;
    if (!force && this.beadTimer < BEAD_UPDATE_INTERVAL) return;
    this.beadTimer = 0;
    const baseSize = this.mode === 'putt' ? BEAD_SIZE_PUTT : BEAD_SIZE_ZOOM;
    const vertsPerBead = BEAD_SIDES + 1;

    for (let i = 0; i < this.beads.length; i++) {
      const b = this.beads[i];
      const t = ((this.phase * b.speed + b.seed) % 1) - 0.5;
      const bx = b.x + b.dx * t * GRID_STEP * 0.88;
      const bz = b.z + b.dz * t * GRID_STEP * 0.88;
      const by = this.terrain.heightAt(bx, bz) + 0.056;
      const fade = .35 + .65 * Math.sin((t + .5) * Math.PI);
      const r = baseSize;

      const pBase = i * vertsPerBead * 3;
      this.beadPositions[pBase] = bx;
      this.beadPositions[pBase + 1] = by;
      this.beadPositions[pBase + 2] = bz;
      for (let k = 0; k < BEAD_SIDES; k++) {
        const ang = (k / BEAD_SIDES) * Math.PI * 2;
        const idx = pBase + (k + 1) * 3;
        this.beadPositions[idx] = bx + Math.cos(ang) * r;
        this.beadPositions[idx + 1] = by;
        this.beadPositions[idx + 2] = bz + Math.sin(ang) * r;
      }

      const weight = Math.min(1, b.slope / .055);
      const col = [.54 + .22 * weight, .84 + .07 * weight, .54 - .07 * weight, (.56 + .21 * weight) * fade];

      const cBase = i * vertsPerBead * 4;
      for (let j = 0; j < vertsPerBead; j++) {
        this.beadColors.set(col, cBase + j * 4);
      }
    }
    this.beadMesh.updateVerticesData(VertexBuffer.PositionKind, this.beadPositions, true);
    this.beadMesh.updateVerticesData(VertexBuffer.ColorKind, this.beadColors);
  }

  update(ball, putting, dt, cameraMode = 'behind', marker = null, reliefMarker = false) {
    const showZoom = cameraMode === 'landing' && !ball.moving && !ball.holed;
    const onGreenPutt = Boolean(putting && !ball.moving && !ball.holed && this.terrain.surfaceAt(ball.position.x, ball.position.z) === 'green');
    const showMarkerOnly = Boolean(marker && !ball.moving && !ball.holed);
    if (!showZoom && !onGreenPutt && !showMarkerOnly) {
      if (this.active) this.clear();
      return;
    }
    const mode = showZoom ? 'landing' : onGreenPutt ? 'putt' : 'marker';
    const hole = this.config.hole;
    if (!reliefMarker && marker && hole && Math.hypot(marker.x - hole.x, marker.z - hole.z) < this.config.holeRadius + .4) marker = null;
    const axisAngle =
      onGreenPutt && !showZoom && hole
        ? Math.atan2(hole.x - ball.position.x, hole.z - ball.position.z)
        : 0;
    const mKey = marker ? `${marker.x.toFixed(2)},${marker.z.toFixed(2)}` : 'none';
    const key = `${mode}:${Math.round(axisAngle * 100)}:${hole?.x ?? 0},${hole?.z ?? 0}:${mKey}`;
    if (!this.active || this.anchorKey !== key) {
      this.build(mode, axisAngle, marker);
      this.active = true;
    }
    this.updateBeads(dt);
  }

  clear() {
    this.active = false;
    this.anchorKey = null;
    this.beads = [];
    this.gridMesh?.dispose();
    this.beadMesh?.dispose();
    this.material?.dispose();
    this.gridMesh = null;
    this.beadMesh = null;
    this.material = null;
  }

  dispose() {
    this.clear();
  }
}
