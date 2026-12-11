import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { rimPoint } from '../course/holeData.js';

export class HoleDebugView {
  constructor(scene, hole, terrain) { this.scene = scene; this.hole = hole; this.terrain = terrain; this.lines = []; }
  setEnabled(enabled) {
    if (!enabled) { this.dispose(); return; }
    if (this.lines.length) return;
    const h = this.hole, bottom = h.position.y - h.depth;
    const paths = [[], []];
    for (let i = 0; i <= 64; i++) {
      const p = rimPoint(h, this.terrain, i * Math.PI / 32);
      paths[0].push(new Vector3(p.x, p.y + 0.01, p.z));
      paths[1].push(new Vector3(p.x, bottom, p.z));
    }
    for (let i = 0; i < 4; i++) {
      const p = rimPoint(h, this.terrain, i * Math.PI / 2);
      paths.push([new Vector3(p.x, p.y, p.z), new Vector3(p.x, bottom, p.z)]);
    }
    if (h.flagstickEnabled) {
      for (let i = 0; i < 4; i++) {
        const x = h.position.x + Math.cos(i * Math.PI / 2) * h.flagstickRadius;
        const z = h.position.z + Math.sin(i * Math.PI / 2) * h.flagstickRadius;
        paths.push([new Vector3(x, bottom, z), new Vector3(x, h.position.y + h.flagstickHeight, z)]);
      }
    }
    this.contact = [new Vector3(), new Vector3()];
    const outline = MeshBuilder.CreateLineSystem('hole-debug-outline', { lines: paths }, this.scene);
    const contact = MeshBuilder.CreateLines('hole-debug-contact', { points: this.contact, updatable: true }, this.scene);
    outline.color = Color3.FromHexString('#ffdc64'); contact.color = Color3.FromHexString('#ff7799');
    outline.isPickable = contact.isPickable = false;
    this.lines = [outline, contact];
  }

  update(physics) {
    if (!this.lines.length || !physics.last?.normal) return;
    const { point: p, normal: n } = physics.last;
    this.contact[0].set(p.x, p.y, p.z); this.contact[1].set(p.x + n.x, p.y + n.y, p.z + n.z);
    MeshBuilder.CreateLines('hole-contact', { points: this.contact, instance: this.lines.at(-1) }, this.scene);
  }
  dispose() { for (const line of this.lines) line.dispose(); this.lines = []; }
}
