import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';

// The playable Clover Meadow hole and its practice variants share the same
// base terrain. Select the artwork by course AND hole, never by round index.
export function isWindmillValley(config) {
  return config.courseId === 'clover-meadow' && config.holeId === 'hole_01' && config.courseVersion === 3;
}

const tau = Math.PI * 2;
const cream = 0xffedc9,
  cherry = 0xdf4851,
  timber = 0x693c36,
  slate = 0x325475;

// Flat-shaded triangles in world metres, packed into the existing backdrop.
// Only the sails need a separate transform and draw.
export function batch() {
  const hillNormals = [];
  const positions = [],
    colors = [],
    indices = [];
  function face(tint, ...points) {
    const start = positions.length / 3;
    for (const [x, y, z, color = tint, normal] of points) {
      if (normal) hillNormals.push([positions.length, normal]);
      positions.push(x, y, z);
      colors.push((color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, 1);
    }
    indices.push(start, start + 1, start + 2);
    if (points.length === 4) indices.push(start, start + 2, start + 3);
  }
  function tier(x, y, z, r, top, h, color, sides = 10) {
    const point = (i, d, lift) => [
      x + d * Math.cos((i * tau) / sides),
      y + lift,
      z + d * Math.sin((i * tau) / sides),
    ];
    for (let i = 0; i < sides; i++) {
      const c = Array.isArray(color) ? color[i % color.length] : color;
      const a = point(i, r, 0),
        b = point(i + 1, r, 0),
        d = point(i, top, h);
      if (top) face(c, a, b, point(i + 1, top, h), d);
      else face(c, a, b, d);
    }
  }
  function box(x, y, z, w, h, d, color) {
    const a = x - w / 2,
      b = x + w / 2,
      c = z - d / 2,
      e = z + d / 2;
    face(color, [a, y, c], [b, y, c], [b, y + h, c], [a, y + h, c]);
    face(color, [b, y, e], [a, y, e], [a, y + h, e], [b, y + h, e]);
    face(color, [a, y, e], [a, y, c], [a, y + h, c], [a, y + h, e]);
    face(color, [b, y, c], [b, y, e], [b, y + h, e], [b, y + h, c]);
    face(color, [a, y + h, c], [b, y + h, c], [b, y + h, e], [a, y + h, e]);
  }
  function mesh(scene, name) {
    const normals = [];
    VertexData.ComputeNormals(positions, indices, normals);
    for (const [i, n] of hillNormals) [normals[i], normals[i+1], normals[i+2]] = n;
    const data = new VertexData();
    Object.assign(data, { positions, indices, colors, normals });
    const result = new Mesh(name, scene);
    data.applyToMesh(result);
    result.isPickable = false;
    return result;
  }
  return { face, tier, box, mesh };
}

function windmill(land, scene, root, material, siteX, siteY, siteZ, scale) {
  // Behind the green, outside the boundary. A flared stone base, timber gallery, red
  // shingled cap and cloth sails remain readable from the tee.
  const x = 0,
    z = 0,
    y = 0;
  const b = {
    face: (color, ...points) =>
      land.face(color, ...points.map(([u, v, w]) => [siteX + u * scale, siteY + v * scale, siteZ + w * scale])),
    box: (u, v, w, a, h, d, c) =>
      land.box(siteX + u * scale, siteY + v * scale, siteZ + w * scale, a * scale, h * scale, d * scale, c),
    tier: (u, v, w, r, t, h, ...args) =>
      land.tier(siteX + u * scale, siteY + v * scale, siteZ + w * scale, r * scale, t * scale, h * scale, ...args),
  };
  b.tier(x, y - 11, z, 12, 10, 17, [0x99867a, 0x978677, 0x948376, 0xa38c78], 16);
  b.tier(x, y + 6, z, 10, 6, 25, [cream, 0xf6e2be, 0xffefce, 0xfbe7c5], 16);
  for (const [lift, r, h, color] of [
    [6, 10.4, 1.2, timber],
    [14, 11, 0.9, timber],
    [15, 11, 0.42, cream],
    [17, 11, 0.5, timber],
    [28, 7.5, 1.1, cherry],
    [30, 8.8, 1.3, timber],
  ]) {
    b.tier(x, y + lift, z, r, r, h, color, 16);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16;
    b.box(x + 10.8 * Math.cos(a), y + 15, z + 10.8 * Math.sin(a), 0.37, 2.3, 0.37, timber);
    if (i % 2 === 0) {
      b.box(x + 7.5 * Math.cos(a), y + 21, z + 7.5 * Math.sin(a), 1.8, 3, 1.8, slate);
      b.box(x + 9 * Math.cos(a), y + 9, z + 9 * Math.sin(a), 2, 2.8, 2, cherry);
    }
  }
  b.tier(x, y + 31, z, 9, 4, 8, [cherry, 0xcf3748], 16);
  b.tier(x, y + 39, z, 4, 0, 6, cherry, 16);
  b.tier(x, y + 44, z, 0.55, 0.45, 4, timber);
  b.face(0xffbe42, [x, y + 48, z], [x + 5, y + 47, z], [x, y + 46, z]);

  const rotor = batch();
  for (let i = 0; i < 4; i++) {
    const a = (tau * i) / 4;
    const pt = (u, v, d) => [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a), d];
    const panel = (u, v, w, h, d, c) =>
      rotor.face(c, pt(u, v, d), pt(u + w, v, d), pt(u + w, v + h, d), pt(u, v + h, d));
    panel(-0.45, 0, 0.9, 23, 0, timber);
    panel(0.3, 5, 3.1, 17, 0, cream);
    panel(0.3, 19.9, 3.1, 2.1, -0.06, cherry);
    panel(3.3, 5, 0.25, 17, -0.1, timber);
    for (let j = 5; j <= 22; j += 2.1) panel(0.3, j, 3.2, 0.2, -0.14, timber);
  }
  rotor.box(0, -1.65, 0, 3.3, 3.3, 3.3, timber);
  rotor.box(0, -1, -1.8, 2, 2, 0.5, 0xffbc4f);
  const sails = rotor.mesh(scene, 'windmill-sails');
  sails.material = material;
  sails.parent = root;
  sails.position.set(siteX - 3 * scale, siteY + 26 * scale, siteZ - 11 * scale);
  sails.scaling.setAll(scale);
  sails.rotation.y = 0.32;
  sails.rotation.z = scale * 0.83;
  const tick = scene.onBeforeRenderObservable.add(() => {
    sails.rotation.z -= (Math.min(50, scene.getEngine().getDeltaTime()) * 0.000235) / scale;
  });
  sails.onDisposeObservable.add(() => scene.onBeforeRenderObservable.remove(tick));
}

// Blend sunlit crests into cooler foothills instead of painting horizontal bands.
export function hillside(b, x, z, rx, rz, height, mill = null, smooth = false) {
  const ground = (u, v) => height * Math.max(0, 1 - ((u - x) / rx) ** 2 - ((v - z) / rz) ** 2) ** 2 - 0.55;
  function point(i, t) {
    const a = (i * tau) / 32;
    const rise = (1 - t * t) ** 2;
    const u = x + Math.cos(a) * rx * t,
      v = z + Math.sin(a) * rz * t;
    const shade = mill
      ? 0.7 * Math.exp(-(((u - mill.x) / 17) ** 2 + ((v - mill.z) / 16) ** 2)) +
        0.48 * Math.exp(-(((u - mill.x + 19) / 23) ** 2 + ((v - mill.z - 9) / 10) ** 2))
      : 0;
    const sun = rise * (0.8 + 0.16 * Math.cos(a) * t + 0.04 * Math.sin(u * 0.17 + v * 0.1)) * (1 - shade);
    const color = ((69 + 102 * sun) << 16) | ((131 + 75 * sun) << 8) | Math.round(88 + 10 * sun);
    if (!smooth) return [u, ground(u, v), v, color];
    // Analytic gradient of the hill keeps the sparse rings smoothly lit.
    const dx = 4 * height * (1-t*t) * (u-x) / (rx*rx);
    const dz = 4 * height * (1-t*t) * (v-z) / (rz*rz);
    const length = Math.hypot(dx, 1, dz);
    return [u, ground(u, v), v, color, [dx/length, 1/length, dz/length]];
  }
  for (let i = 0; i < 32; i++) {
    b.face(0, point(i, 0), point(i, 0.125), point(i + 1, 0.125));
    for (let j = 1; j < 8; j++) {
      b.face(0, point(i, j / 8), point(i, (j + 1) / 8), point(i + 1, (j + 1) / 8), point(i + 1, j / 8));
    }
  }
  return ground;
}

function river(b) {
  // The stream follows the far bank outside the western boundary.
  const bank = (i, w, h) => [-80 + 6 * Math.sin(i * 0.38) + w, h + 0.76, -30 + i * 10];
  for (let i = 0; i < 50; i++) {
    const strip = (a, y, c, h, color) =>
      b.face(color, bank(i, a, y), bank(i, c, h), bank(i + 1, c, h), bank(i + 1, a, y));
    strip(-60, 5, -11, 0, 0x579662);
    strip(-11, 0, -9, -0.6, 0xe6d49a);
    strip(-9, -0.6, -6, -0.6, 0x68d4cc);
    strip(-6, -0.6, 6, -0.6, 0x279db9);
    strip(6, -0.6, 9, -0.6, 0x73dcd4);
    strip(9, -0.6, 10, 0, 0xf6dea7);
    strip(10, 0, 14, -0.9, 0x518c51);
    const a = bank(i, Math.sin(i * 8) * 4, -0.54);
    b.face(0xb0efed, a, [a[0] + 3, a[1], a[2] + 0.15], [a[0] + 1, a[1], a[2] + 0.42]);
  }
  // Small outcrops and reeds on the stream margins.
  for (let i = 0; i < 46; i += 2) {
    const [x, y, z] = bank(i, (i % 3 ? -1 : 1) * (8.7 + Math.cos(i)), -0.66);
    const r = 0.55 + 0.32 * Math.sin(i * 7);
    b.tier(x, y, z, r * 1.6, r, r * 0.8, 0x607879, 7);
    b.tier(x, y + r * 0.8, z, r, 0, r * 0.4, 0xa5b2a0, 7);
    for (let j = 0; j < 6; j++) {
      const u = x + Math.sin(j * 5) * 1.2;
      b.face(
        j % 2 ? 0x709c40 : 0x92b942,
        [u - 0.15, y, z + 1],
        [u + 0.15, y, z + 1],
        [u + 0.4 * Math.cos(j), y + 1 + r, z + 1.3],
      );
    }
  }
}

export function flowers(
  b,
  terrain,
  rand,
  beds = [
    [-6, 2, 2.1, 4, 115],
    [6, 2, 2.1, 4, 115],
    [-10, 13, 4, 6, 85],
    [15, 18, 5, 6, 95],
    [-17, 394, 2, 7, 100],
    [17, 389, 2, 7, 90],
    [-9, 409, 7, 2, 100],
    [9, 410, 7, 2, 115],
  ],
  accent = 0xffdb55,
  meadow = false,
) {
  for (const [cx, cz, rx, rz, count] of beds) {
    for (let i = 0; i < count * 0.42; i++) {
      const x = cx + (rand() * 2 - 1) * rx,
        z = cz + (rand() * 2 - 1) * rz;
      if (terrain.surfaceAt(x, z) !== 'rough') continue;
      const y = terrain.heightAt(x, z),
        h = 0.1 + rand() * 0.19,
        w = h * 0.34;
      const color = meadow ? [0xfffbea,0xffae23,0xff6684,0xfffbef,0xb29bff][Math.floor(rand()*5)]
        : rand() < 0.7 ? 0xfffceb : accent;
      b.face(0x599d39, [x - w * 0.35, y - 0.04, z], [x + w * 0.35, y - 0.04, z], [x, y + h, z]);
      b.face(0x92be48, [x, y, z], [x + w * 1.65, y + h * 0.74, z], [x, y + h * 0.36, z + w * 0.33]);
      for (let j = 0; j < 5; j++) {
        const angle = (tau * j) / 5 + x;
        const petal = (t) => [x + Math.cos(t) * w, y + h + Math.sin(t) * w * 0.74, z + Math.sin(t) * w * 0.6];
        b.face(color, [x, y + h, z], petal(angle - 0.5), petal(angle + 0.5));
      }
      b.face(
        0xffaf28,
        [x - w * 0.45, y + h, z - w * 0.36],
        [x + w * 0.45, y + h, z - w * 0.36],
        [x, y + h + 0.45 * w, z - w * 0.36],
      );
    }
  }
}

function cottage(b, x, y, z, scale, roof) {
  const point = (u,v,w) => [x+u*scale, y+v*scale, z+w*scale];
  const box = (u,v,w,s,h,d,c) => b.box(...point(u,v,w),s*scale,h*scale,d*scale,c);
  box(0,-4,0,14,10,10,cream);
  box(0,-3,0,14.4,3.4,10.3,0x927259);
  for (const side of [-1,1]) {
    const eave = side*8;
    b.face(roof, point(eave,5.5,-6), point(0,11,-6), point(0,11,6), point(eave,5.5,6));
    b.face(cream, point(-7,6,5*side), point(7,6,5*side), point(0,11,5*side));
    box(4.6*side,2,-5.1,2.25,2.4,.3,slate);
    box(4.6*side,1.7,-5.3,3.25,.38,.6,0xb94136);
    box(6.65*side,0,-5.1,.45,6,.4,timber);
    box(4.6*side,3,-5.3,2.3,.2,.2,cream);
    box(4.6*side,2,-5.3,.22,2.4,.2,cream);
    box(7*side,1.8,0,.25,2.8,3,slate);
  }
  box(0,5,-5.2,14,.55,.4,timber);
  box(0,-1,-5.1,2.6,5,.35,timber);
  box(0,7,-5.1,1.4,1.6,.3,slate);
  box(4,7,2,1.6,4,1.6,timber);
  box(4,10.8,2,2,.5,2,0xb74239);
  box(0,10.6,0,.55,.55,12.2,timber);
}

export function valleyBackdrop(scene, root, material, terrain) {
  const b = batch();
  let seed = 1201;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  river(b);
  const hill = (x,z,rx,rz,h,mill) => hillside(b,x,z,rx,rz,h,mill,true);
  const slopes = [
    hill(145, 244, 55, 123, 32),
    hill(137, 95, 47, 104, 17),
    hill(-146, 204, 48, 124, 29),
    hill(-138, 86, 42, 82, 14),
    hill(-65, 510, 119, 84, 34),
    hill(-27, 462, 54, 36, 10),
    hill(72, 462, 62, 36, 21),
  ];
  const mill = { x: 62, z: 479 };
  const ground = hill(67, 490, 95, 64, 24, mill);
  windmill(b, scene, root, material, mill.x, ground(mill.x, mill.z) - 2, mill.z, 1.02);
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4,
      d = 12 + rand() * 13;
    const x = mill.x + d * Math.cos(a),
      z = mill.z + d * Math.sin(a);
    const r = 1.4 + rand() * 3.1,
      rock = i % 5 === 0;
    const y = Math.max(ground(x, z), ...slopes.map((sample) => sample(x, z))) - r * 0.74;
    b.tier(x, y, z, r, r * 0.78, r * 1.16, rock ? 0x797969 : 0x3d7547, 7);
    b.tier(x, y + r * 1.16, z, r * 0.78, 0, r * 0.52, rock ? 0xb3ad93 : 0x80ae52, 7);
  }

  // A distant treeline in the same draw as the hills. Shaded tiers keep
  // these silhouettes legible without alpha-tested leaf cards or shadows.
  const land = (x,z) => Math.max(0, ground(x,z), ...slopes.map(sample => sample(x,z)));
  for (const [cx,cz,width] of [
    [-128,145,68], [-127,228,66], [-116,333,56], [128,100,72],
    [139,236,68], [112,315,57], [-46,469,40], [71,452,28],
  ]) {
    for (let i = 0; i < 22; i++) {
      const x = cx + (rand()-.5)*(cz>430 ? width*1.65 : 28);
      const z = cz + (rand()-.5)*(cz>430 ? 19 : width*1.8);
      const y = land(x,z);
      const h = 4 + rand()*9, r = h*(.23+rand()*.14);
      // A low branching skirt softens the connection with the hill.
      const pine = i%3 ? 0x316a59 : 0x487e4f;
      b.tier(x-.36*r,y-1.4,z,r*1.36,0,h*.48,0x3d7145,5);
      b.tier(x,y-1,z,r,0,h*.84,pine,5);
      b.tier(x,y+h*.32,z,r*.8,0,h*.68,i%3 ? 0x478769 : 0x73a54c,5);
    }
  }
  for (const [x,z,size,roof] of [
    [-137,233,1.08,0xcd553a], [-110,265,.84,slate], [136,251,1.06,0xd44c36],
    [113,285,.83,slate], [-45,479,1.05,0xca4935], [-26,466,.85,0xeb7842],
    [28,469,.74,slate], [94,464,.98,0xcd553a],
  ]) cottage(b,x,land(x,z)+1.4,z,size,roof);
  flowers(b, terrain, rand, undefined, undefined, true);
  return b.mesh(scene, 'valley-static');
}

// Shoreline plants are decorative. The lake and its penalty share the course ellipse.
export function lakeBackdrop(scene, material, terrain, lake) {
  const b = batch();
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  let seed = 207;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const ridges = [
    hillside(b, -104, 128, 43, 136, 28),
    hillside(b, 135, 177, 44, 104, 37),
    hillside(b, -44, 326, 117, 71, 31),
    hillside(b, 60, 338, 86, 80, 39),
  ];
  for (let i = 0; i < 125; i++) {
    const x = i < 64 ? rand() * 172 - 77 : i % 2 ? -68 - rand() * 19 : 96 + rand() * 21;
    const z = i < 64 ? 277 + rand() * 19 : 45 + rand() * 206;
    const y = Math.max(terrain.heightAt(x, z), ...ridges.map((sample) => sample(x, z)));
    const h = 4 + rand() * 12;
    b.tier(x, y - 2, z, h * 0.25, 0, h, 0x275d56, 7);
    b.tier(x, y + h * 0.27, z, h * 0.205, 0, h * 0.82, i % 2 ? 0x408365 : 0x377769, 7);
  }
  for (let i = 0; i < 72; i++) {
    const a = rand() * tau;
    for (let j = 0; j < 4; j++) {
      const t = a + rand() * 0.12;
      const x = lake.position.x + Math.cos(t) * lake.radiusX;
      const z = lake.position.z + Math.sin(t) * lake.radiusZ;
      const y = lake.surfaceHeight - 0.08;
      if (j === 0) {
        const r = 0.18 + rand() * 0.52;
        b.tier(x, y, z, r * 1.7, r, r * 0.75, 0x68837e, 6);
        b.tier(x, y + r * 0.75, z, r, 0, r * 0.34, 0xb8b698, 6);
      }
      for (let k = 0; k < 8; k++) {
        const u = x + rand() - 0.5,
          v = z + rand() - 0.5;
        b.face(
          k % 2 ? 0x679443 : 0xacc857,
          [u - 0.11, y, v],
          [u + 0.11, y, v],
          [u + rand() * 0.55 - 0.18, y + rand() * 1.1 + 0.36, v + 0.15],
        );
      }
    }
  }
  flowers(b, terrain, rand, [
    [-6, 10, 2.2, 4, 139],
    [6, 10, 2.2, 4, 139],
    [-11, 16, 4, 5, 110],
    [12, 16, 5, 5, 110],
    [-14, 229, 6, 2, 110],
    [12, 230, 5, 2, 115],
  ]);
  return b.mesh(scene, 'lake-shore');
}
