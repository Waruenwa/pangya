// One static vertex-coloured mesh for water and all OB stakes. No shaders/loops.
export function buildHazardGeometry(registry, terrain) {
  const positions = [], indices = [], colors = [], normals = [];
  const vertex = (x, y, z, color) => { const id = positions.length / 3; positions.push(x, y, z); colors.push(...color, 1); return id; };
  for (const water of registry.waters) {
    const center = vertex(water.position.x, water.surfaceHeight + 0.003, water.position.z, [0.12, 0.46, 0.64]);
    const first = positions.length / 3;
    for (let i = 0; i <= 64; i++) vertex(water.position.x + Math.cos(i * Math.PI / 32) * water.radiusX,
      water.surfaceHeight + 0.003, water.position.z + Math.sin(i * Math.PI / 32) * water.radiusZ, [0.25, 0.66, 0.76]);
    for (let i = 0; i < 64; i++) indices.push(center, first + i, first + i + 1);
  }
  if (registry.data.enabled) {
    const b = registry.data.boundary;
    const corners = [[b.minX, b.minZ], [b.maxX, b.minZ], [b.maxX, b.maxZ], [b.minX, b.maxZ]];
    for (let edge = 0; edge < 4; edge++) {
      const [x1, z1] = corners[edge], [x2, z2] = corners[(edge + 1) % 4];
      const count = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 12);
      for (let i = 0; i < count; i++) {
        const x = x1 + (x2 - x1) * i / count, z = z1 + (z2 - z1) * i / count, y = terrain.heightAt(x, z);
        const start = positions.length / 3, color = [0.96, 0.97, 0.91], r = 0.07;
        for (const height of [y, y + 0.9]) for (const [dx, dz] of [[-r, -r], [r, -r], [r, r], [-r, r]]) vertex(x + dx, height, z + dz, color);
        for (const face of [[0,1,4,1,5,4],[1,2,5,2,6,5],[2,3,6,3,7,6],[3,0,7,0,4,7],[4,5,7,5,6,7]]) indices.push(...face.map(id => start + id));
      }
    }
  }
  return { positions, indices, colors, normals };
}
