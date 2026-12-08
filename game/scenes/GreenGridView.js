import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';

const GRID_STEP = 1.0; // Exact 1.0 m per PangYa counting square
const GREEN_HALF = 14; // Covers the entire putting green cleanly
const BEAD_SIZE_PUTT = 0.056; // Clean, small round PangYa dots along thin green lines
const BEAD_SIZE_ZOOM = 0.054;
const BEAD_SIDES = 8; // Octagonal disc reads as a crisp round dot on screen
const BEAD_UPDATE_INTERVAL = 1 / 30; // 30 Hz bead animation saves GPU uploads

// Authentic PangYa Green Putting & Zoom Grid:
// - Thin crisp dark-green 1m x 1m grid lines aligned straight along ball -> hole when putting
// - Small round slope beads gliding smoothly along each grid edge
// - Bright-green solid cup square + floating yellow ring + vertical light beam when putting
// - Optional orange PangYa ground marker ('วางมาร์กเกอร์')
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

  build(mode, showCupBeam, axisAngle = 0, marker = null) {
    this.clear();
    const hole = this.config.hole;
    if (!hole && !marker) return;

    const isZoom = mode === 'landing';
    const showGrid = mode === 'landing' || mode === 'putt';
    const halfCells = GREEN_HALF;
    const isGreen = (x, z) => this.terrain.surfaceAt(x, z) === 'green';
    const yAt = (x, z, lift = 0.044) => this.terrain.heightAt(x, z) + lift;

    const fx = Math.sin(axisAngle);
    const fz = Math.cos(axisAngle);
    const rx = fz;
    const rz = -fx;
    const toWorld = (u, v) => ({
      x: hole.x + rx * u + fx * v,
      z: hole.z + rz * u + fz * v,
    });

    const lineColor = isZoom ? [0.04, 0.36, 0.13, 0.78] : [0.03, 0.34, 0.12, 0.84];
    const lineWidth = isZoom ? 0.015 : 0.012;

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
      // 1. Solid bright-green 1m x 1m cup highlight square (aligned with the grid)
      const c00 = toWorld(-GRID_STEP * 0.5, -GRID_STEP * 0.5);
      const c10 = toWorld(GRID_STEP * 0.5, -GRID_STEP * 0.5);
      const c01 = toWorld(-GRID_STEP * 0.5, GRID_STEP * 0.5);
      const c11 = toWorld(GRID_STEP * 0.5, GRID_STEP * 0.5);
      const tileCol = showCupBeam ? [0.12, 0.90, 0.22, 0.58] : [0.12, 0.90, 0.24, 0.42];
      pushFlatQuad(
        c00.x, yAt(c00.x, c00.z, 0.028), c00.z,
        c10.x, yAt(c10.x, c10.z, 0.028), c10.z,
        c01.x, yAt(c01.x, c01.z, 0.028), c01.z,
        c11.x, yAt(c11.x, c11.z, 0.028), c11.z,
        tileCol
      );

      // 2. Thin dark-green 1m x 1m grid lines + small round edge-aligned slope beads
      for (let iu = -halfCells; iu <= halfCells; iu++) {
        const u = (iu - 0.5) * GRID_STEP;
        for (let iv = -halfCells; iv <= halfCells; iv++) {
          const v = (iv - 0.5) * GRID_STEP;

          if (iu < halfCells) {
            const p0 = toWorld(u, v);
            const pm = toWorld(u + GRID_STEP * 0.5, v);
            const p1 = toWorld(u + GRID_STEP, v);
            if (isGreen(pm.x, pm.z) && (isGreen(p0.x, p0.z) || isGreen(p1.x, p1.z))) {
              pushLineSegment(p0.x, p0.z, pm.x, pm.z, lineColor, lineWidth);
              pushLineSegment(pm.x, pm.z, p1.x, p1.z, lineColor, lineWidth);

              const n = this.terrain.normalAt(pm.x, pm.z);
              const slopeAlong = n.x * rx + n.z * rz;
              const mag = Math.abs(slopeAlong);
              const sign = mag > 0.006 ? Math.sign(slopeAlong) : 0;
              beads.push({
                x: pm.x,
                z: pm.z,
                dx: rx * sign,
                dz: rz * sign,
                slope: mag,
                speed: mag > 0.006 ? Math.min(1.65, 0.24 + mag * 15) : 0,
                seed: (((iu * 7 + iv * 13) % 10) + 10) / 10,
              });
            }
          }

          if (iv < halfCells) {
            const p0 = toWorld(u, v);
            const pm = toWorld(u, v + GRID_STEP * 0.5);
            const p1 = toWorld(u, v + GRID_STEP);
            if (isGreen(pm.x, pm.z) && (isGreen(p0.x, p0.z) || isGreen(p1.x, p1.z))) {
              pushLineSegment(p0.x, p0.z, pm.x, pm.z, lineColor, lineWidth);
              pushLineSegment(pm.x, pm.z, p1.x, p1.z, lineColor, lineWidth);

              const n = this.terrain.normalAt(pm.x, pm.z);
              const slopeAlong = n.x * fx + n.z * fz;
              const mag = Math.abs(slopeAlong);
              const sign = mag > 0.006 ? Math.sign(slopeAlong) : 0;
              beads.push({
                x: pm.x,
                z: pm.z,
                dx: fx * sign,
                dz: fz * sign,
                slope: mag,
                speed: mag > 0.006 ? Math.min(1.65, 0.24 + mag * 15) : 0,
                seed: (((iu * 11 + iv * 5) % 10) + 10) / 10,
              });
            }
          }
        }
      }

      // 3. Classic PangYa Putting Cup Yellow Floating Ring + Tall Vertical Light Pillar
      if (showCupBeam) {
        const cupY = this.terrain.heightAt(hole.x, hole.z);
        const ringSegs = 36;
        const ringR = 0.80;
        const ringHalfW = 0.09;
        const ringY = cupY + 0.44;
        const ringCol = [1.0, 0.93, 0.16, 0.95];
        for (let i = 0; i < ringSegs; i++) {
          const a0 = (i / ringSegs) * Math.PI * 2;
          const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0);
          const c1 = Math.cos(a1), s1 = Math.sin(a1);
          pushFlatQuad(
            hole.x + c0 * (ringR - ringHalfW), ringY, hole.z + s0 * (ringR - ringHalfW),
            hole.x + c0 * (ringR + ringHalfW), ringY, hole.z + s0 * (ringR + ringHalfW),
            hole.x + c1 * (ringR - ringHalfW), ringY, hole.z + s1 * (ringR - ringHalfW),
            hole.x + c1 * (ringR + ringHalfW), ringY, hole.z + s1 * (ringR + ringHalfW),
            ringCol
          );
        }

        const beamSegs = 14;
        const beamR = 0.18;
        const beamH = 4.6;
        const botCol = [1.0, 0.99, 0.86, 0.36];
        const topCol = [1.0, 0.99, 0.86, 0.0];
        for (let i = 0; i < beamSegs; i++) {
          const a0 = (i / beamSegs) * Math.PI * 2;
          const a1 = ((i + 1) / beamSegs) * Math.PI * 2;
          const x0 = hole.x + Math.cos(a0) * beamR;
          const z0 = hole.z + Math.sin(a0) * beamR;
          const x1 = hole.x + Math.cos(a1) * beamR;
          const z1 = hole.z + Math.sin(a1) * beamR;
          pushFlatQuad(
            x0, cupY + 0.02, z0,
            x1, cupY + 0.02, z1,
            x0, cupY + beamH, z0,
            x1, cupY + beamH, z1,
            botCol, botCol, topCol, topCol
          );
        }
      }
    }

    // 4. Optional Orange PangYa Aiming Marker ('วางมาร์กเกอร์')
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

    // Small round 8-sided slope beads (center + 8 rim vertices = 9 verts, 8 tris per bead)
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

    this.mode = mode;
    const mKey = marker ? `${marker.x.toFixed(2)},${marker.z.toFixed(2)}` : 'none';
    this.anchorKey = `${mode}:${showCupBeam ? 1 : 0}:${Math.round(axisAngle * 100)}:${hole?.x ?? 0},${hole?.z ?? 0}:${mKey}`;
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
      const moving = b.speed > 0;
      const t = moving ? ((this.phase * b.speed + b.seed) % 1) - 0.5 : 0;
      const bx = b.x + b.dx * t * GRID_STEP * 0.88;
      const bz = b.z + b.dz * t * GRID_STEP * 0.88;
      const by = this.terrain.heightAt(bx, bz) + 0.056;
      const fade = moving ? 0.45 + 0.55 * Math.sin((t + 0.5) * Math.PI) : 0.92;
      const r = moving ? baseSize : baseSize * 0.88;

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

      const col = !moving
        ? [0.02, 0.36, 0.14, 0.92]
        : b.slope > 0.04
          ? [0.98, 0.22, 0.12, 0.96 * fade]
          : b.slope > 0.016
            ? [0.98, 0.84, 0.08, 0.95 * fade]
            : [0.02, 0.40, 0.15, 0.93 * fade];

      const cBase = i * vertsPerBead * 4;
      for (let j = 0; j < vertsPerBead; j++) {
        this.beadColors.set(col, cBase + j * 4);
      }
    }
    this.beadMesh.updateVerticesData(VertexBuffer.PositionKind, this.beadPositions, true);
    this.beadMesh.updateVerticesData(VertexBuffer.ColorKind, this.beadColors);
  }

  update(ball, putting, dt, cameraMode = 'behind', marker = null) {
    const showZoom = cameraMode === 'landing' && !ball.moving && !ball.holed;
    const onGreenPutt = Boolean(putting && !ball.moving && !ball.holed && this.terrain.surfaceAt(ball.position.x, ball.position.z) === 'green');
    const showMarkerOnly = Boolean(marker && !ball.moving && !ball.holed);
    if (!showZoom && !onGreenPutt && !showMarkerOnly) {
      if (this.active) this.clear();
      return;
    }
    const mode = showZoom ? 'landing' : onGreenPutt ? 'putt' : 'marker';
    const showCupBeam = onGreenPutt && !showZoom;
    const hole = this.config.hole;
    const axisAngle =
      onGreenPutt && !showZoom && hole
        ? Math.atan2(hole.x - ball.position.x, hole.z - ball.position.z)
        : 0;
    const mKey = marker ? `${marker.x.toFixed(2)},${marker.z.toFixed(2)}` : 'none';
    const key = `${mode}:${showCupBeam ? 1 : 0}:${Math.round(axisAngle * 100)}:${hole?.x ?? 0},${hole?.z ?? 0}:${mKey}`;
    if (!this.active || this.anchorKey !== key) {
      this.build(mode, showCupBeam, axisAngle, marker);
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
