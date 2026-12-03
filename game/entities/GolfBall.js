import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { GAME_CONFIG } from '../config/gameConfig.js';

export class GolfBall {
  constructor(scene, material, radius = GAME_CONFIG.ballRadius) {
    this.mesh = MeshBuilder.CreateSphere('golf-ball', { diameter: radius * 2, segments: 20 }, scene);
    this.mesh.material = material;
  }
  sync(position) {
    const current = this.mesh.position;
    if (current.x === position.x && current.y === position.y && current.z === position.z) return;
    this.mesh.position.set(position.x, position.y, position.z);
  }
}
