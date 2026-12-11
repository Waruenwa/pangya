import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { COLLISION_CONFIG as C } from '../config/collisionConfig.js';
import { branch } from '../course/CourseAppearance.js';

export class CollisionDebugView {
  constructor(scene, registry) { this.scene = scene; this.registry = registry; this.meshes = []; this.materials = []; this.enabled = false; }
  addOutline(name, sources, color, showThrough = false) {
    if (!sources.length) return;
    const material = new StandardMaterial(`collision-debug-${name}-material`, this.scene);
    material.wireframe = true; material.disableLighting = true; material.emissiveColor = Color3.FromHexString(color);
    material.zOffset = -3; this.materials.push(material);
    if (showThrough) {
      // Soft volumes lie inside the visible foliage. Display their boundaries through its surface.
      material.depthFunction = Constants.ALWAYS;
      material.disableDepthWrite = true;
      material.alpha = .45;
    }
    const merged = Mesh.MergeMeshes(sources, true, true);
    merged.name = `collision-debug-${name}`; merged.material = material; merged.isPickable = false;
    merged.freezeWorldMatrix(); this.meshes.push(merged);
  }

  setEnabled(enabled) {
    if (enabled === this.enabled) return;
    this.dispose(); this.enabled = enabled;
    if (!enabled) return;
    const colors = { sphere: '#65e9ff', capsule: '#ffe28a', box: '#f49cfa' };
    for (const [shape, color] of Object.entries(colors)) {
      const sources = this.registry.enabled.filter(o => o.shape === shape).map(o => {
        const mesh = shape === 'sphere' ? MeshBuilder.CreateSphere('collider', { diameter: o.radius * 2, segments: 8 }, this.scene) :
          shape === 'capsule' ? MeshBuilder.CreateCapsule('collider', { radius: o.radius, height: o.height, tessellation: 8, capSubdivisions: 2 }, this.scene) :
            MeshBuilder.CreateBox('collider', { width: o.dimensions.x, height: o.dimensions.y, depth: o.dimensions.z }, this.scene);
        mesh.position.set(o.position.x, o.position.y, o.position.z); mesh.rotation.y = o.rotation; return mesh;
      });
      this.addOutline(shape, sources, color);
    }
    this.addOutline('branches', this.registry.branches.map(part => branch(this.scene, part, true)), '#ff8861');
    for (const [type, color] of [['leaves', '#7fe5a2'], ['shrub', '#6dd8ef']]) {
      const volumes = this.registry.vegetation.flatMap(tree => tree.volumes.filter(volume => volume.type === type));
      this.addOutline(type, volumes.map(({ position: p, radii: r }) => {
        const mesh = MeshBuilder.CreateSphere('drag-volume', { diameter: 2, segments: 4 }, this.scene);
        mesh.position.set(p.x, p.y, p.z); mesh.scaling.set(r.x, r.y, r.z);
        return mesh;
      }), color, true);
    }
    const contactMaterial = new StandardMaterial('collision-debug-contact-material', this.scene);
    contactMaterial.disableLighting = true; contactMaterial.emissiveColor = Color3.White(); this.materials.push(contactMaterial);
    this.point = MeshBuilder.CreateSphere('collision-debug-contact', { diameter: 0.14, segments: 6 }, this.scene);
    this.point.material = contactMaterial; this.point.isPickable = false;
    this.points = [new Vector3(), new Vector3(0, 1, 0)];
    this.line = MeshBuilder.CreateLines('collision-debug-normal', { points: this.points, updatable: true }, this.scene);
    this.line.color = Color3.FromHexString('#ff8377'); this.line.isPickable = false;
    this.meshes.push(this.point, this.line); this.seen = -1; this.seenDrag = -1;
    this.point.setEnabled(false); this.line.setEnabled(false);
  }
  update(collisions) {
    if (!this.enabled || (collisions.count === this.seen && collisions.dragCount === this.seenDrag)) return;
    this.seen = collisions.count; this.seenDrag = collisions.dragCount;
    const { last: hit, lastDrag: drag } = collisions;
    const showSolid = Boolean(hit && (!drag || hit.tick >= drag.tick));
    const point = showSolid ? hit.point : drag?.point;
    this.point.setEnabled(Boolean(point)); this.line.setEnabled(showSolid);
    if (!point) return;
    this.point.material.emissiveColor = showSolid ? Color3.White() : Color3.FromHexString('#74f5ba');
    this.point.position.set(point.x, point.y, point.z);
    if (!showSolid) return;
    this.points[0].copyFrom(this.point.position);
    this.points[1].set(hit.point.x + hit.normal.x * C.debugNormalLength, hit.point.y + hit.normal.y * C.debugNormalLength,
      hit.point.z + hit.normal.z * C.debugNormalLength);
    MeshBuilder.CreateLines('collision-debug-normal', { points: this.points, instance: this.line }, this.scene);
  }
  dispose() {
    for (const mesh of this.meshes) mesh.dispose();
    for (const material of this.materials) material.dispose();
    this.meshes = []; this.materials = []; this.enabled = false;
  }
}
