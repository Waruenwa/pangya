import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';

export function paint(mesh, color) {
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
  mesh.setVerticesData('color', Array.from({ length:mesh.getTotalVertices() }, () => [...rgb, 1]).flat());
  return mesh;
}

export function branch(scene, part, capsule) {
  const { position, height, radius, taperedRadius, axis } = part;
  const direction = new Vector3(axis.x, axis.y, axis.z);
  const mesh = capsule
    ? MeshBuilder.CreateCapsule(part.id, { height, radius, tessellation: 5, capSubdivisions: 1, subdivisions: 1 }, scene)
    : MeshBuilder.CreateCylinder(part.id, { height, diameterBottom: taperedRadius * 2, diameterTop: taperedRadius, tessellation: 5 }, scene);
  mesh.position.set(position.x, position.y, position.z);
  const rotationAxis = Vector3.Cross(Vector3.Up(), direction).normalize();
  mesh.rotationQuaternion = rotationAxis.lengthSquared() > 0 ? Quaternion.RotationAxis(rotationAxis, Math.acos(axis.y)) : Quaternion.Identity();
  if (capsule) {
    const vertices = mesh.getVerticesData('position');
    const triangles = mesh.getIndices();
    const indices = [];
    // Babylon emits two coincident vertices per triangle at each capsule pole.
    const sameVertex = (a, b) => Math.hypot(vertices[a * 3] - vertices[b * 3],
      vertices[a * 3 + 1] - vertices[b * 3 + 1], vertices[a * 3 + 2] - vertices[b * 3 + 2]) < 1e-8;
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
      if (!sameVertex(a, b) && !sameVertex(b, c) && !sameVertex(c, a)) indices.push(a, b, c);
    }
    mesh.setIndices(indices);
  }
  return mesh;
}

export function addCourseSky(scene, groups) {
  // Vertex-colour sky gradient uses the same unlit cloud material and batch.
  const sky = MeshBuilder.CreateSphere('storybook-sky', { diameter:1100, segments:16, sideOrientation:Mesh.BACKSIDE }, scene);
  const positions = sky.getVerticesData('position'), colors = [];
  for (let i = 0; i < positions.length; i += 3) {
    const t = Math.pow(Math.max(0, positions[i + 1] / 550), .54);
    colors.push(.81 - .55 * t, .92 - .34 * t, .96 - .04 * t, 1);
  }
  sky.setVerticesData('color', colors); groups.clouds.push(sky);
}

export function createRoughTufts(scene, root, terrain, obstacles, material) {
  const positions = [], normals = [], indices = [], colors = [];
  let seed = 6407;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (const tree of obstacles) {
    if (tree.type !== 'tree') continue;
    for (let tuft = 0; tuft < 10; tuft++) {
      const angle = random() * Math.PI * 2, distance = 1.4 + random() * 6.2;
      const x = tree.position.x + Math.cos(angle) * distance, z = tree.position.z + Math.sin(angle) * distance;
      if (terrain.surfaceAt(x, z) !== 'rough' || terrain.slopeAt(x, z) > .23) continue;
      const y = terrain.heightAt(x, z) - .025;
      const height = .15 + random() * .23;
      const tone = random();
      for (let blade = 0; blade < 5; blade++) {
        const azimuth = angle + blade * 2.4;
        const forwardX = Math.cos(azimuth), forwardZ = Math.sin(azimuth);
        const width = .018 + random() * .018, lean = .035 + random() * .13;
        const h = height * (.66 + random() * .50);
        const base = positions.length / 3;
        positions.push(
          x - forwardZ * width, y, z + forwardX * width,
          x + forwardZ * width, y, z - forwardX * width,
          x + forwardX * lean * .35, y + h * .58, z + forwardZ * lean * .35,
          x + forwardX * lean, y + h, z + forwardZ * lean,
        );
        for (let i = 0; i < 4; i++) normals.push(0, 1, 0);
        colors.push(.13, .31, .15, 1, .14, .33, .16, 1,
          .27 + tone * .07, .48 + tone * .07, .20, 1,
          .39 + tone * .08, .60 + tone * .07, .22 + tone * .04, 1);
        indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
      }
    }
  }
  if (!indices.length) return;
  const mesh = new Mesh('batched-rough-tufts', scene);
  const data = new VertexData();
  Object.assign(data, { positions, normals, indices, colors });
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.receiveShadows = true;
  mesh.parent = root;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
}
