import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';

export function paint(mesh, color) {
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
  mesh.setVerticesData('color', Array.from({ length:mesh.getTotalVertices() }, () => [...rgb, 1]).flat());
  return mesh;
}

export function branch(scene, from, to, radius, group) {
  const direction = to.subtract(from), length = direction.length();
  const mesh = MeshBuilder.CreateCylinder('branch', { height:length, diameterBottom:radius * 2, diameterTop:radius, tessellation:5 }, scene);
  mesh.position.copyFrom(from.add(to).scale(.5));
  const axis = Vector3.Cross(Vector3.Up(), direction).normalize();
  mesh.rotationQuaternion = axis.lengthSquared() > 0 ? Quaternion.RotationAxis(axis, Math.acos(direction.y / length)) : Quaternion.Identity();
  group.push(mesh);
}

export function addCourseSky(scene, groups) {
  // Vertex-colour sky gradient uses the same unlit cloud material and batch.
  const sky = MeshBuilder.CreateSphere('storybook-sky', { diameter:1100, segments:16, sideOrientation:Mesh.BACKSIDE }, scene);
  const positions = sky.getVerticesData('position'), colors = [];
  for (let i = 0; i < positions.length; i += 3) {
    const t = Math.pow(Math.max(0, positions[i + 1] / 550), .45);
    colors.push(.72 + (.12 - .72) * t, .9 + (.49 - .9) * t, 1, 1);
  }
  sky.setVerticesData('color', colors); groups.clouds.push(sky);
}
