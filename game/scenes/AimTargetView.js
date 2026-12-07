import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { TargetLabels } from './TargetLabels.js';

const SEGMENTS = 64, QUADS = SEGMENTS * 4 + 2;
const GREEN = [.12, 1, .38], CYAN = [.3, .88, 1], PIN = [1, .36, .3];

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

  update(ball, aim, prediction, fallbackDistance, mode = 'behind', hole = null) {
    const visible = !ball.moving && !ball.holed;
    this.mesh.setEnabled(visible);
    if (!visible) { this.labels.update([]); return; }
    const p = ball.position, distance = prediction?.distance ?? fallbackDistance;
    const dx = Math.sin(aim), dz = Math.cos(aim), top = mode !== 'behind';
    const ground = q => ({ x:q.x, y:Math.max(this.terrain.heightAt(q.x, q.z), (q.y ?? -Infinity) - this.radius) + .065, z:q.z });
    const ref = ground({ x:p.x + dx * distance, z:p.z + dz * distance });
    this.referencePosition = ref;
    this.predictionPosition = prediction ? { ...prediction.position } : null;
    const landing = prediction ? ground(prediction.position) : ref;
    const separated = prediction && Math.hypot(ref.x - landing.x, ref.z - landing.z) > .4;
    const pin = hole ? ground(hole) : ref;
    const pinGap = hole ? Math.hypot(ref.x - pin.x, ref.z - pin.z) : Infinity;
    const atCup = prediction?.kind === 'roll' && pinGap < 1;
    // The green range numeral belongs to the reference. The cyan contact uses
    // a small ring and the compact HUD estimate, without a second floating essay.
    // At the cup, the HUD already gives pin and roll distances. A third numeral
    // over the cup/flag adds clutter rather than useful targeting information.
    const items = atCup ? [] : [{ position:{ ...ref, y:ref.y + (top ? .35 : prediction?.kind === 'roll' ? 1 : 4) },
      text:distance.toFixed(1) + ' m', offsetY:top ? 18 : 0, color:'#4cff68', role:'reference' }];
    if (top && hole && pinGap > 5) {
      items.push({ position:{ ...pin, y:pin.y + .35 }, text:Math.hypot(hole.x - p.x, hole.z - p.z).toFixed(1) + ' m',
        offsetY:-18, color:'#ff998b', role:'pin' });
    }
    this.labels.update(items);
    const key = JSON.stringify([p, aim, prediction, distance, mode, hole]);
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
    const ring = (center, r, color) => {
      for (let i = 0; i < SEGMENTS; i++) {
        const points = [];
        for (let j = 0; j < 4; j++) {
          const a = (i + (j >= 2 ? 1 : 0)) * Math.PI * 2 / SEGMENTS;
          const rr = r ? r + (j % 2 ? .035 : -.035) : 0;
          points.push(ground({ x:center.x + Math.cos(a) * rr, z:center.z + Math.sin(a) * rr, y:center.y + this.radius - .065 }));
        }
        quad(points, color);
      }
    };
    const r = mode === 'landing' ? 2.4 : Math.max(.35, Math.min(.9, distance * .008));
    ring(ref, r, GREEN); ring(landing, separated ? r * .65 : 0, CYAN); ring(mode === 'landing' ? landing : pin, mode === 'landing' ? 3.5 : top && hole && pinGap > 5 ? .35 : 0, mode === 'landing' ? CYAN : PIN);
    this.guideWidth = top ? Math.max(.025, Math.min(.055, distance * .001)) : .055;
    for (let i = 0; i < SEGMENTS; i++) {
      const points = [];
      for (let j = 0; j < 4; j++) {
        const d = distance * (i + (j >= 2 ? 1 : 0)) / SEGMENTS;
        const side = (j % 2 ? 1 : -1) * this.guideWidth;
        points.push(ground({ x:p.x + dx * d + dz * side, z:p.z + dz * d - dx * side }));
      }
      quad(points, GREEN);
    }
    // A small range sight, instead of the former 28 m beam across the sky.
    const height = top ? 0 : prediction?.kind === 'roll' ? .6 : 3;
    for (const axis of ['x', 'z']) {
      const points = [];
      for (let j = 0; j < 4; j++) points.push({ ...ref, [axis]:ref[axis] + (j % 2 ? .025 : -.025), y:ref.y + (j >= 2 ? height : 0) });
      quad(points, GREEN);
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions, true);
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.colors);
  }

  dispose() { this.labels.dispose(); this.mesh.dispose(); this.material.dispose(); }
}
