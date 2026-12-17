// Layered PangYa-style water pond (3-ring depth gradient + lily pads + UVs) and crisp OB stakes.
export function buildHazardGeometry(registry, terrain) {
  const water = { positions: [], indices: [], colors: [], normals: [], uvs: [] };
  const props = { positions: [], indices: [], colors: [], normals: [], uvs: [] };

  const addVertex = (target, x, y, z, color, u = x * 0.12, v = z * 0.12) => {
    const id = target.positions.length / 3;
    target.positions.push(x, y, z);
    target.colors.push(...color, 1);
    target.uvs.push(u, v);
    return id;
  };

  for (const pond of registry.waters) {
    const y = pond.surfaceHeight + 0.003;
    const cx = pond.position.x, cz = pond.position.z;
    const rx = pond.radiusX, rz = pond.radiusZ;
    const segs = 64;

    // 3 concentric rings for shallow foam shore -> turquoise mid-water -> deep azure center
    const center = addVertex(water, cx, y, cz, [0.08, 0.44, 0.72]);
    const innerStart = water.positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      addVertex(water, cx + Math.cos(a) * rx * 0.56, y, cz + Math.sin(a) * rz * 0.56, [0.14, 0.58, 0.82]);
    }
    const midStart = water.positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      addVertex(water, cx + Math.cos(a) * rx * 0.86, y, cz + Math.sin(a) * rz * 0.86, [0.24, 0.76, 0.88]);
    }
    const edgeStart = water.positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      addVertex(water, cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz, [0.74, 0.94, 0.98]);
    }

    for (let i = 0; i < segs; i++) {
      water.indices.push(center, innerStart + i, innerStart + i + 1);
      water.indices.push(innerStart + i, midStart + i, innerStart + i + 1);
      water.indices.push(innerStart + i + 1, midStart + i, midStart + i + 1);
      water.indices.push(midStart + i, edgeStart + i, midStart + i + 1);
      water.indices.push(midStart + i + 1, edgeStart + i, edgeStart + i + 1);
    }

    if (pond.saltwater) continue;
    // Charming floating green lily pads + tiny lotus blossoms on the pond (into props submesh!)
    const lilySpots = [
      { ox: -0.45, oz: -0.25, r: 0.75, flower: true },
      { ox: -0.28, oz: -0.42, r: 0.52, flower: false },
      { ox: 0.48, oz: 0.3, r: 0.72, flower: true },
      { ox: 0.34, oz: 0.46, r: 0.48, flower: false },
      { ox: -0.52, oz: 0.32, r: 0.6, flower: false },
    ];
    for (const pad of lilySpots) {
      const lx = cx + pad.ox * rx, lz = cz + pad.oz * rz, ly = y + 0.025;
      const pCenter = addVertex(props, lx, ly, lz, [0.16, 0.56, 0.24], 0.5, 0.5);
      const pStart = props.positions.length / 3;
      const pSegs = 10;
      for (let i = 0; i < pSegs; i++) {
        // Leave a small classic V-notch in the lily pad
        const a = 0.25 + (i / (pSegs - 1)) * (Math.PI * 2 - 0.5);
        addVertex(props, lx + Math.cos(a) * pad.r, ly, lz + Math.sin(a) * pad.r, [0.28, 0.74, 0.34], 0.5, 0.5);
      }
      for (let i = 0; i < pSegs - 1; i++) {
        props.indices.push(pCenter, pStart + i, pStart + i + 1);
      }
      if (pad.flower) {
        const fy = ly + 0.04;
        const fCenter = addVertex(props, lx, fy + 0.06, lz, [1.0, 0.92, 0.42], 0.5, 0.5);
        const fStart = props.positions.length / 3;
        const petals = 6;
        for (let i = 0; i <= petals; i++) {
          const a = (i / petals) * Math.PI * 2;
          addVertex(props, lx + Math.cos(a) * 0.24, fy, lz + Math.sin(a) * 0.24, [1.0, 0.72, 0.84], 0.5, 0.5);
        }
        for (let i = 0; i < petals; i++) {
          props.indices.push(fCenter, fStart + i, fStart + i + 1);
        }
      }
    }
  }

  // White OB stakes with red-tip top caps
  if (registry.data.enabled) {
    const b = registry.data.boundary;
    const corners = [[b.minX, b.minZ], [b.maxX, b.minZ], [b.maxX, b.maxZ], [b.minX, b.maxZ]];
    for (let edge = 0; edge < 4; edge++) {
      const [x1, z1] = corners[edge], [x2, z2] = corners[(edge + 1) % 4];
      const count = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 12);
      for (let i = 0; i < count; i++) {
        const x = x1 + ((x2 - x1) * i) / count;
        const z = z1 + ((z2 - z1) * i) / count;
        const y = terrain.heightAt(x, z);
        const start = props.positions.length / 3;
        const r = 0.07;
        for (const [height, col] of [
          [y, [0.88, 0.9, 0.86]],
          [y + 0.9, [0.99, 0.99, 0.96]],
        ]) {
          for (const [dx, dz] of [[-r, -r], [r, -r], [r, r], [-r, r]]) {
            addVertex(props, x + dx, height, z + dz, col, 0, 0);
          }
        }
        for (const face of [[0,1,4,1,5,4],[1,2,5,2,6,5],[2,3,6,3,7,6],[3,0,7,0,4,7],[4,5,7,5,6,7]]) {
          props.indices.push(...face.map(id => start + id));
        }
      }
    }
  }

  // Backward-compatible combined arrays + split `water` & `props` payloads for MultiMaterial submeshes
  const waterVertCount = water.positions.length / 3;
  return {
    positions: [...water.positions, ...props.positions],
    indices: [...water.indices, ...props.indices.map(id => id + waterVertCount)],
    colors: [...water.colors, ...props.colors],
    normals: [],
    uvs: [...water.uvs, ...props.uvs],
    water,
    props,
  };
}
