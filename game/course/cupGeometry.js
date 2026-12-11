import { rimPoint } from './holeData.js';

// Subtract a convex 64-sided circular aperture from each intersecting triangle.
// Clipping preserves every exterior triangle and samples the shared heightfield.
export function cutCupOpening(data, hole, terrain, colorAt, segments = 64) {
  const ring = Array.from({ length: segments }, (_, i) => rimPoint(hole, terrain, i * Math.PI * 2 / segments));
  return cutTerrainOpening(data, ring, terrain, colorAt);
}

// Stitch the circular aperture to existing grid edges. Both rings keep their
// vertices, so the cup patch never introduces a T-junction in the heightfield.
export function stitchCupOpening(outer, hole, positions, indices, vertex, segments = 64) {
  const turn = 2 * Math.PI;
  const outerAngles = outer.map(index => {
    const x = positions[index * 3] - hole.position.x, z = positions[index * 3 + 2] - hole.position.z;
    return { index, angle: (Math.atan2(z, x) + turn) % turn, outer: true };
  });
  const innerAngles = Array.from({ length: segments }, (_, i) => {
    const angle = i * turn / segments;
    const x = hole.position.x + hole.radius * Math.cos(angle), z = hole.position.z + hole.radius * Math.sin(angle);
    return { index: vertex(x, z), angle, outer: false };
  });
  const angles = [...outerAngles, ...innerAngles].sort((a, b) => a.angle - b.angle);
  let lastOuter = angles.findLast(point => point.outer).index;
  let lastInner = innerAngles.at(-1).index;
  for (const point of angles) {
    indices.push(lastOuter, point.index, lastInner);
    if (point.outer) lastOuter = point.index;
    else lastInner = point.index;
  }
}

export function cutTerrainOpening(data, ring, terrain, colorAt) {
  const segments = ring.length;
  const bounds = { minX: Math.min(...ring.map(p => p.x)), maxX: Math.max(...ring.map(p => p.x)),
    minZ: Math.min(...ring.map(p => p.z)), maxZ: Math.max(...ring.map(p => p.z)) };
  const output = { positions: [], normals: [], colors: [], indices: [] };
  function emit(polygon) {
    if (polygon.length < 3) return;
    const first = output.positions.length / 3;
    for (const p of polygon) {
      const n = terrain.normalAt(p.x, p.z);
      output.positions.push(p.x, terrain.heightAt(p.x, p.z), p.z);
      output.normals.push(n.x, n.y, n.z); output.colors.push(...colorAt(p.x, p.z), 1);
    }
    for (let i = 1; i + 1 < polygon.length; i++) {
      const a = polygon[0], b = polygon[i], c = polygon[i + 1];
      if (Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) > 1e-12)
        output.indices.push(first, first + i, first + i + 1);
    }
  }
  // Reuse all untouched vertices; only clipped triangles create new vertices.
  output.positions = [...data.positions]; output.normals = [...data.normals]; output.colors = [...data.colors];
  for (let i = 0; i < data.indices.length; i += 3) {
    const tri = data.indices.slice(i, i + 3).map(index => ({ x: data.positions[index * 3], z: data.positions[index * 3 + 2] }));
    if (Math.min(...tri.map(p => p.x)) > bounds.maxX || Math.max(...tri.map(p => p.x)) < bounds.minX ||
        Math.min(...tri.map(p => p.z)) > bounds.maxZ || Math.max(...tri.map(p => p.z)) < bounds.minZ) {
      output.indices.push(...data.indices.slice(i, i + 3)); continue;
    }
    // A separating edge means the entire triangle misses the convex opening.
    if (ring.some((a, j) => {
      const b = ring[(j + 1) % segments];
      return tri.every(p => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x) < -1e-10);
    })) { output.indices.push(...data.indices.slice(i, i + 3)); continue; }
    let inside = tri;
    for (let j = 0; j < segments && inside.length; j++) {
      const a = ring[j], b = ring[(j + 1) % segments];
      const side = p => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
      const keep = [], outside = [];
      for (let k = 0; k < inside.length; k++) {
        const p = inside[k], q = inside[(k + 1) % inside.length], sp = side(p), sq = side(q);
        (sp >= 0 ? keep : outside).push(p);
        if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
          const t = sp / (sp - sq), point = { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t };
          keep.push(point); outside.push(point);
        }
      }
      emit(outside); inside = keep;
    }
  }
  // Drop unused original/degenerate vertices, preserving the existing budget.
  const compact = { positions: [], normals: [], colors: [], indices: [] }, mapping = new Map(), coordinates = new Map();
  for (const index of output.indices) {
    if (!mapping.has(index)) {
      const key = `${output.positions[index * 3].toFixed(10)},${output.positions[index * 3 + 2].toFixed(10)}`;
      if (coordinates.has(key)) { mapping.set(index, coordinates.get(key)); compact.indices.push(mapping.get(index)); continue; }
      mapping.set(index, compact.positions.length / 3); coordinates.set(key, compact.positions.length / 3);
      compact.positions.push(...output.positions.slice(index * 3, index * 3 + 3));
      compact.normals.push(...output.normals.slice(index * 3, index * 3 + 3));
      compact.colors.push(...output.colors.slice(index * 4, index * 4 + 4));
    }
    compact.indices.push(mapping.get(index));
  }
  return compact;
}

export function buildCupData(hole, terrain, segments = 64) {
  const positions = [], indices = [], normals = [], colors = [];
  const bottom = hole.position.y - hole.depth;
  for (let i = 0; i <= segments; i++) {
    const angle = i * Math.PI * 2 / segments, rim = rimPoint(hole, terrain, angle);
    // Separate radial wall normals keep the lining crisp against the grass.
    positions.push(rim.x, rim.y, rim.z, rim.x, bottom, rim.z);
    const nx = -Math.cos(angle), nz = -Math.sin(angle);
    normals.push(nx, 0, nz, nx, 0, nz);
    colors.push(0.66, 0.74, 0.68, 1, 0.12, 0.18, 0.19, 1);
    if (i < segments) { const a = i * 2; indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  }
  const center = positions.length / 3;
  positions.push(hole.position.x, bottom, hole.position.z);
  normals.push(0, 1, 0);
  colors.push(0.062, 0.102, 0.11, 1);
  for (let i = 0; i <= segments; i++) {
    const wall = i * 6 + 3;
    positions.push(positions[wall], bottom, positions[wall + 2]);
    normals.push(0, 1, 0);
    colors.push(0.096, 0.145, 0.15, 1);
    if (i < segments) indices.push(center, center + i + 1, center + i + 2);
  }
  // A pale inner edge and a close-cut turf collar follow the shared heightfield.
  const lip = [[0, [0.84, 0.87, 0.75]], [.34, [0.65, 0.71, 0.57]],
    [1.0, [0.27, 0.44, 0.235]], [2.1, [0.43, 0.61, 0.332]]];
  const start = positions.length / 3;
  for (let i = 0; i <= segments; i++) {
    const angle = i * Math.PI * 2 / segments;
    for (let j = 0; j < lip.length; j++) {
      const [width, color] = lip[j], r = hole.radius + width * hole.lipWidth;
      const x = hole.position.x + r * Math.cos(angle), z = hole.position.z + r * Math.sin(angle);
      const n = terrain.normalAt(x, z);
      positions.push(x, terrain.heightAt(x, z) + 0.0015, z);
      normals.push(n.x, n.y, n.z);
      colors.push(...color, 1);
      if (i < segments && j + 1 < lip.length) {
        const a = start + i * lip.length + j, b = a + lip.length;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  return { positions, indices, normals, colors };
}
