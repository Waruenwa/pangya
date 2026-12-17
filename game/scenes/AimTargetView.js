import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { TargetLabels } from './TargetLabels.js';

const SEGMENTS = 64, QUADS = SEGMENTS * 4 + 2;
const GREEN = [.12, 1, .38], CYAN = [.3, .88, 1], PIN = [1, .36, .3];
const RED_LINE = [.94, .12, .16], WHITE = [1, 1, 1], YELLOW = [1, .92, .32];

// A straight green direction guide, not a ballistic trajectory or accuracy promise.
// Reference range and actual wind-displaced contact remain separate world points.
export class AimTargetView {
  constructor(scene, terrain, radius, mesh) {
    this.terrain = terrain; this.radius = radius; this.mesh = mesh;
    this.labels = new TargetLabels(scene, terrain);
    this.positions = new Float32Array(QUADS * 12);
    this.colors = new Float32Array(QUADS * 16);
    const data = new VertexData();
    data.positions = this.positions; data.colors = this.colors; data.indices = [];
    for (let i = 0; i < QUADS; i++) {
      const v = i * 4; data.indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    mesh.geometry?.dispose(); data.applyToMesh(mesh, true); mesh.material?.dispose();
    this.material = new StandardMaterial('classic-target-guidance', scene);
    this.material.disableLighting = true; this.material.emissiveColor = Color3.White();
    this.material.backFaceCulling = false; this.material.fogEnabled = false;
    mesh.material = this.material; mesh.isPickable = false;
  }

  update(ball, aim, prediction, fallbackDistance, mode = 'behind', hole = null, _basis = null, puttPath = null, zoomRadius = 26) {
    const visible = !ball.moving && !ball.holed;
    this.mesh.setEnabled(visible);
    if (!visible) { this.labels.update([]); return; }
    const p = ball.position, distance = prediction?.distance ?? fallbackDistance;
    const dx = Math.sin(aim), dz = Math.cos(aim), top = mode !== 'behind';
    // The terrain includes the lake bed. Draw guidance on the visible surface.
    const hazards = this.terrain.config?.hazards;
    const ground = q => {
      let y = Math.max(this.terrain.heightAt(q.x, q.z), (q.y ?? -Infinity) - this.radius);
      if (hazards?.enabled) for (const water of hazards.waters) {
        if (!water.enabled || y >= water.surfaceHeight) continue;
        const u = (q.x - water.position.x) / water.radiusX;
        const v = (q.z - water.position.z) / water.radiusZ;
        if (u * u + v * v <= 1) y = water.surfaceHeight;
      }
      return { x:q.x, y:y + .065, z:q.z };
    };
    const isZoom = mode === 'landing';
    const scale = isZoom ? Math.max(.7, zoomRadius / 26) : 1;
    const hasCurve = Boolean(puttPath?.points?.length >= 2 && prediction?.kind === 'roll');
    const isPuttLineup = hasCurve && mode === 'behind';
    const pinDist = hole ? Math.hypot(hole.x - p.x, hole.z - p.z) : Infinity;
    const ref = hasCurve
      ? ground(prediction.position)
      : ground({ x: p.x + dx * distance, z: p.z + dz * distance });
    this.referencePosition = ref;
    this.predictionPosition = prediction ? { ...prediction.position } : null;
    const marker = prediction?.kind === 'landing' ? prediction.contacts?.ground?.point : null;
    const landing = hasCurve ? ref : prediction ? ground(marker ?? prediction.position) : ref;
    const showContact = prediction && ['landing', 'water', 'out-of-bounds', 'cup'].includes(prediction.kind);
    const rangeLabel = showContact
      ? `${{ landing: 'Land', water: 'Water', 'out-of-bounds': 'OB', cup: 'Land' }[prediction.kind]} ≈ ${distance.toFixed(1)} m`
      : `${prediction ? '' : 'Aim '}${distance.toFixed(1)} m`;
    const pin = hole ? ground(hole) : ref;
    const pinGap = hole ? Math.hypot(ref.x - pin.x, ref.z - pin.z) : Infinity;
    const atCup = (prediction?.kind === 'roll' && pinGap < 1) || Boolean(hasCurve);
    const pinElev = hole ? this.terrain.heightAt(hole.x, hole.z) - this.terrain.heightAt(p.x, p.z) : 0;
    const elevSuffix = Math.abs(pinElev) >= 0.05 ? ` (${pinElev > 0 ? '+' : ''}${pinElev.toFixed(1)}m)` : '';
    const stop = prediction?.kind === 'landing' && Number.isFinite(prediction.total) && prediction.endPosition ? ground(prediction.endPosition) : null;
    const hazard = prediction?.kind === 'water' || prediction?.kind === 'out-of-bounds';
    const items = [];
    const nearPin = stop && hole && Math.hypot(stop.x-pin.x,stop.z-pin.z) < 2.5 * scale;
    if (isZoom) {
      if (!atCup && prediction?.kind !== 'cup') {
        items.push({
          position: { ...landing, y: landing.y + 0.35 },
          text: prediction?.kind === 'landing' ? 'ตก ' + distance.toFixed(1) + ' ม.' : rangeLabel,
          offsetY: -28,
          color: hazard ? '#ff7788' : '#78edff',
          role: 'reference',
        });
      }
      if (stop) items.push({ position:stop, text:(nearPin ? '⚑ หยุด ' : 'หยุด ') + prediction.total.toFixed(1) + ' ม.',
        color:'#b1ff96', role:'stop', offsetY:!nearPin && Math.hypot(stop.x-landing.x,stop.z-landing.z) > 2.3*scale ? -22 : 26 });
      if (hole && !nearPin && (pinGap > 2.5 || atCup)) {
        items.push({
          position: { ...pin, y: pin.y + 0.35 },
          text: `${pinDist.toFixed(1)} m${elevSuffix}`,
          offsetY: 19,
          color: '#ffe066',
          role: 'pin',
        });
      }
    } else {
      if (!atCup && prediction?.kind !== 'cup') {
        items.push({
          position: { ...(showContact ? landing : ref), y: (showContact ? landing : ref).y + (top ? .35 : prediction?.kind === 'roll' ? 1 : 3) },
          text: rangeLabel,
          offsetY: top ? 18 : 0,
          color: showContact ? (prediction.kind === 'landing' ? '#96efff' : '#ff9aa9') : '#4cff68',
          role: 'reference',
        });
      }
      if (top && hole && pinGap > 5) {
        items.push({
          position: { ...pin, y: pin.y + .35 },
          text: pinDist.toFixed(1) + ' m',
          offsetY: -18,
          color: '#ff998b',
          role: 'pin',
        });
      }
    }
    if (this.showPinBeacon && hole && mode === 'behind' && pinDist > 18 && pinGap > 3) {
      // Lift both rows above the treeline when aiming along the fairway.
      const carry = items.find(item => item.role === 'reference');
      if (carry) carry.offsetY = 38;
      items.push({ position: { ...pin, y: pin.y + 2 }, text: `⚑ ${pinDist.toFixed(1)} m${elevSuffix}`,
        offsetY: carry ? 72 : 48, color: '#ffe066', role: 'pin' });
    }
    // The compact HUD owns distances behind the golfer. Keep hazards visible.
    this.labels.update(this.compactHud && !top && !hasCurve && !hazard && !prediction?.risk ? [] : items);
    const key = JSON.stringify([p, aim, prediction, distance, mode, hole, scale, hasCurve ? puttPath.endPosition : null]);
    if (key === this.key) return; this.key = key;
    this.mesh.position.set(p.x, p.y, p.z); this.mesh.rotation.y = aim;
    let index = 0;
    const quad = (points, color) => {
      for (let j = 0; j < 4; j++) {
        const q = points[j], x = q.x - p.x, z = q.z - p.z;
        this.positions.set([x * dz - z * dx, q.y - p.y, x * dx + z * dz], index * 12 + j * 3);
        this.colors.set([...color, 1], index * 16 + j * 4);
      }
      index++;
    };
    const ring = (center, r, color, count = SEGMENTS) => {
      for (let i = 0; i < count; i++) {
        const points = [];
        for (let j = 0; j < 4; j++) {
          const a = (i + (j >= 2 ? 1 : 0)) * Math.PI * 2 / count;
          const rr = r ? r + (j % 2 ? .035 : -.035) * scale : 0;
          points.push(ground({ x:center.x + Math.cos(a) * rr, z:center.z + Math.sin(a) * rr, y:center.y + this.radius - .065 }));
        }
        quad(points, color);
      }
    };
    const sight = (center, halfLen, thickness, yLift, color) => {
      const diag = [aim, aim + Math.PI / 2];
      for (const ang of diag) {
        const ax = Math.sin(ang), az = Math.cos(ang);
        const px = az * thickness, pz = -ax * thickness;
        const pts = [
          ground({ x: center.x - ax * halfLen - px, z: center.z - az * halfLen - pz }),
          ground({ x: center.x - ax * halfLen + px, z: center.z - az * halfLen + pz }),
          ground({ x: center.x + ax * halfLen - px, z: center.z + az * halfLen - pz }),
          ground({ x: center.x + ax * halfLen + px, z: center.z + az * halfLen + pz }),
        ];
        for (const pt of pts) pt.y += yLift;
        quad(pts, color);
      }
    };
    const r = isZoom ? 0.42 * scale : isPuttLineup ? 0.22 : hasCurve ? 0.24 : Math.max(.35, Math.min(.9, distance * .008));
    const lineupEndColor = isPuttLineup
      ? (puttPath.holed ? [1.0, 0.93, 0.36] : [1.0, 0.78, 0.32])
      : hasCurve
        ? CYAN
        : GREEN;
    // Reuse the original first two geometry slots: three 32-segment
    // circles plus up to sixteen dashes per connector.
    ring(ref, isZoom && !hasCurve ? .42 * scale : showContact || isZoom ? 0 : r, isZoom ? WHITE : lineupEndColor, 32);
    if (stop) ring(stop, .3 * scale, GREEN, 32);
    ring(landing, showContact || isZoom ? r : 0, hazard ? RED_LINE : CYAN, 32);
    const dashed = (a, b, color) => {
      const x = b.x - a.x, z = b.z - a.z, length = Math.hypot(x,z);
      if (length < .9) return;
      const count = Math.min(16, Math.ceil(length / .7));
      const point = (t, w) => ground({ x:a.x+x*t+z*w*scale/length, z:a.z+z*t-x*w*scale/length });
      for (let i = 0; i < count; i++) {
        const from = (i+.2)/count, to = (i+.8)/count;
        quad([point(from,-.045),point(from,.045),point(to,-.045),point(to,.045)], color);
      }
    };
    if (isZoom && showContact) dashed(ref, landing, hazard ? RED_LINE : CYAN);
    if (isZoom && stop) dashed(landing, stop, GREEN);
    this.positions.fill(0, index * 12, 2 * SEGMENTS * 12);
    index = 2 * SEGMENTS;
    // Slot 2: pin ring
    ring(pin, isZoom ? .46 : top && hole && pinGap > 5 ? .35 : 0, isZoom ? YELLOW : PIN);
    this.guideWidth = isZoom ? .055 * scale : isPuttLineup ? .052 : top ? Math.max(.025, Math.min(.055, distance * .001)) : .055;
    if (isPuttLineup) {
      // Sleek PangYa curved putting lineup: dashed glowing gradient ribbon following true green-slope physics!
      const pts = puttPath.points;
      const sample = f => {
        const idx = Math.min(pts.length - 2, Math.floor(f));
        const frac = f - idx;
        const a = pts[idx], b = pts[idx + 1];
        return { x: a.x + (b.x - a.x) * frac, z: a.z + (b.z - a.z) * frac };
      };
      const lerpCol = (c1, c2, t) => [
        c1[0] + (c2[0] - c1[0]) * t,
        c1[1] + (c2[1] - c1[1]) * t,
        c1[2] + (c2[2] - c1[2]) * t,
      ];
      const startCol = puttPath.holed ? [0.45, 1.0, 0.72] : [0.22, 0.90, 1.0];
      const midCol = puttPath.holed ? [0.98, 0.98, 0.78] : [0.88, 0.98, 1.0];
      const endCol = puttPath.holed ? [1.0, 0.90, 0.28] : [1.0, 0.76, 0.30];
      for (let i = 0; i < SEGMENTS; i++) {
        const t = i / (SEGMENTS - 1);
        const f0 = (i / SEGMENTS) * (pts.length - 1);
        const f1 = ((i + 1) / SEGMENTS) * (pts.length - 1);
        const a = sample(f0), b = sample(f1);
        // Clean rhythmic dashed look: 3 solid sub-segments, 1 crisp gap (except final approach to end point)
        if (i % 4 === 3 && i < SEGMENTS - 2) {
          const zPt = ground(a);
          quad([zPt, zPt, zPt, zPt], midCol);
          continue;
        }
        const sdx = b.x - a.x, sdz = b.z - a.z;
        const slen = Math.hypot(sdx, sdz) || 1;
        const w = this.guideWidth * (1.1 - t * 0.25);
        const px = (sdz / slen) * w;
        const pz = (-sdx / slen) * w;
        const lift = 0.014;
        const q0 = ground({ x: a.x - px, z: a.z - pz }); q0.y += lift;
        const q1 = ground({ x: a.x + px, z: a.z + pz }); q1.y += lift;
        const q2 = ground({ x: b.x - px, z: b.z - pz }); q2.y += lift;
        const q3 = ground({ x: b.x + px, z: b.z + pz }); q3.y += lift;
        const segCol = t < 0.5 ? lerpCol(startCol, midCol, t * 2) : lerpCol(midCol, endCol, (t - 0.5) * 2);
        quad([q0, q1, q2, q3], segCol);
      }
    } else {
      const lineColor = isZoom ? WHITE : GREEN;
      // An elevated tee can hide the near shore. Bridge the dip for the
      // behind-camera sightline only when this heading crosses water.
      const bridge = !top && !hasCurve && hazards?.enabled && hazards.waters.some(water => {
        if (!water.enabled) return false;
        const x = (p.x - water.position.x) / water.radiusX;
        const z = (p.z - water.position.z) / water.radiusZ;
        const u = dx / water.radiusX, v = dz / water.radiusZ;
        const d = Math.max(0, Math.min(distance, -(x*u + z*v) / (u*u + v*v)));
        return (x + d*u) ** 2 + (z + d*v) ** 2 <= 1;
      });
      const startY = bridge ? ground(p).y : 0;
      for (let i = 0; i < SEGMENTS; i++) {
        const points = [];
        for (let j = 0; j < 4; j++) {
          const d = (distance * (i + (j >= 2 ? 1 : 0))) / SEGMENTS;
          const width = bridge ? this.guideWidth + d * .0016 : this.guideWidth;
          const side = (j % 2 ? 1 : -1) * width;
          const point = ground({ x: p.x + dx * d + dz * side, z: p.z + dz * d - dx * side });
          if (bridge && distance > 0) point.y = Math.max(point.y, startY + (ref.y - startY) * d / distance);
          points.push(point);
        }
        quad(points, lineColor);
      }
    }
    // Separate the wind drift from the estimated ground displacement.
    if (isZoom && !hasCurve) sight(ref, .25 * scale, .037 * scale, .02, WHITE);
    else {
      const height = top || hasCurve || showContact ? 0 : prediction?.kind === 'roll' ? .6 : 3;
      for (const axis of ['x', 'z']) {
        const points = [];
        for (let j = 0; j < 4; j++) points.push({ ...ref, [axis]:ref[axis] + (j % 2 ? .025 : -.025), y:ref.y + (j >= 2 ? height : 0) });
        quad(points, GREEN);
      }
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions, true);
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.colors);
  }

  dispose() { this.labels.dispose(); this.mesh.dispose(); this.material.dispose(); }
}
