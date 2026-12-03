import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { terrainContact } from '../physics/TerrainContact.js';

// Two reusable lines, allocated only when the existing FPS/debug toggle is on.
export class TerrainDebugView {
  constructor(scene) { this.scene = scene; this.lines = []; }
  setEnabled(enabled) {
    if (!enabled) { this.dispose(); return; }
    if (this.lines.length) return;
    this.points = [[new Vector3(), new Vector3()], [new Vector3(), new Vector3()]];
    this.lines = this.points.map((points, i) => {
      const line = MeshBuilder.CreateLines(`terrain-debug-${i}`, { points, updatable: true }, this.scene);
      line.color = Color3.FromHexString(i ? '#ffe28a' : '#65e9ff'); line.isPickable = false; return line;
    });
  }
  update(ball, terrain, radius) {
    if (!this.lines.length) return;
    const { point: p, normal: n } = terrainContact(terrain, ball.position, radius);
    const length = Math.hypot(n.x, n.z);
    const ends = [{ x: p.x + n.x * 2, y: p.y + n.y * 2, z: p.z + n.z * 2 },
      { x: p.x + (length ? n.x / length * 2 : 0), y: p.y, z: p.z + (length ? n.z / length * 2 : 0) }];
    ends[1].y = terrain.heightAt(ends[1].x, ends[1].z) + 0.04;
    for (let i = 0; i < 2; i++) {
      this.points[i][0].set(p.x, p.y + 0.04, p.z);
      this.points[i][1].set(ends[i].x, ends[i].y, ends[i].z);
      MeshBuilder.CreateLines(`terrain-debug-${i}`, { points: this.points[i], instance: this.lines[i] }, this.scene);
    }
  }
  dispose() { for (const line of this.lines) line.dispose(); this.lines = []; }
}
