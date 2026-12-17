import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { batch, flowers, hillside } from './WindmillValley.js';

// A separate curtain of falling water beyond the back boundary. Move the
// highlights within each ribbon so the crest and splash pool stay fixed.
function cascade(scene, root, rand) {
  const water = batch();
  const ribbons = [];
  for (const [x, z, y, width, height] of [
    [54, 546, 29, 20, 43],
    [52, 530, 1, 27, 31],
    [79, 544, 2, 6, 48],
  ]) {
    for (let i = 0; i < width; i++) {
      if (i > width * 0.63 && i < width * 0.73) continue;
      const u = x + i - width / 2;
      const lip = height - 1.5 * Math.sin(i * 0.47) - 1.6 * rand();
      const d = z + rand() * 1.6;
      const strip = (t, edge) => [u + edge + t * t * 1.9, y + lip * (1 - t * t), d - 10 * t];
      for (let j = 0; j < 12; j++) {
        const a = j / 12,
          b = (j + 1) / 12;
        water.face(i % 4 === 0 ? 0xe9ffff : 0x66d9ec, strip(a, 0), strip(a, 1.25), strip(b, 1.25), strip(b, 0));
      }
      ribbons.push(0.08 * rand() + 0.11 * Math.sin(0.48 * i));
    }
  }
  const mesh = water.mesh(scene, 'emerald-falls');
  mesh.parent = root;
  const material = new StandardMaterial('emerald-whitewater', scene);
  material.backFaceCulling = false;
  material.disableLighting = true;
  material.emissiveColor = new Color3(0.82, 0.95, 0.98);
  mesh.material = material;
  const colors = mesh.getVerticesData('color');
  mesh.setVerticesData('color', colors, true);
  let time = 0;
  const tick = scene.onBeforeRenderObservable.add(() => {
    time += Math.min(50, scene.getEngine().getDeltaTime()) * 0.001;
    for (let i = 0; i < ribbons.length; i++) {
      for (let j = 0; j <= 12; j++) {
        const t = j / 12;
        const pulse = Math.max(0, Math.sin((ribbons[i] + t * 2 - time * 0.73) * Math.PI * 2));
        const light = Math.min(1, 0.64 * pulse ** 3 + 0.12 * (i % 3) + t ** 8);
        const k = (i * 12 + j) * 16;
        for (const offset of [-8, -4, 0, 4]) {
          if ((j === 0 && offset < 0) || (j === 12 && offset >= 0)) continue;
          colors[k + offset] = 0.23 + 0.77 * light;
          colors[k + offset + 1] = 0.72 + 0.28 * light;
          colors[k + offset + 2] = 0.89 + 0.11 * light;
        }
      }
    }
    mesh.updateVerticesData('color', colors);
  });
  mesh.onDisposeObservable.add(() => scene.onBeforeRenderObservable.remove(tick));
}

export function emeraldBackdrop(scene, root, material, terrain) {
  const b = batch();
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  let seed = 314;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const ridges = [
    hillside(b, -153, 152, 65, 141, 32),
    hillside(b, 167, 184, 79, 165, 43),
    hillside(b, -165, 384, 77, 155, 48),
    hillside(b, 149, 408, 60, 110, 30),
    hillside(b, -70, 580, 109, 86, 47),
    hillside(b, 132, 563, 84, 72, 57),
    hillside(b, 36, 614, 145, 54, 109),
    hillside(b, -66, 596, 117, 82, 91),
    hillside(b, 144, 609, 104, 69, 115),
  ];
  // Overlapping rock shelves carry the cascade, with turf along the skyline.
  const ledges = [
    [-58, 578, 33, 75],
    [-58, 556, 24, 31],
    [-93, 565, 23, 58],
    [-116, 574, 26, 68],
    [-28, 571, 21, 64],
    [-11, 577, 19, 42],
    [-96, 547, 15, 32],
    [-31, 549, 12, 25],
  ];
  for (const [offset, z, r, h] of ledges) {
    const x = -offset - 3;
    b.tier(x, -3, z, r * 1.21, r, h + 3, [0x526e69, 0x637b70, 0x69847b, 0x49665f], 13);
    b.tier(x, h - 4, z, r * 1.03, r, 4, 0x488450, 13);
    b.tier(x, h, z, r, 0, 7, 0x86b854, 13);
    for (let n = 0; n < 6; n++) {
      const a = n * 2.4;
      const u = x + 0.83 * r * Math.cos(a),
        v = z + 0.83 * r * Math.sin(a);
      const size = 2 + rand() * 7;
      b.tier(u, h - 2, v, 0.4 * size, 0, size + 2, 0x327451, 7);
    }
  }
  // Stagger mossy shelves to break up the cliff face beside the water.
  for (let i = 0; i < 28; i++) {
    const side = i % 2 ? 1 : -1;
    const x = 53 + side * (18 + rand() * 18),
      z = 533 + rand() * 21;
    const h = 9 + rand() * 24 + Math.abs(x - 53) * 0.53;
    b.tier(x, -1, z, 10, 5, h, [0x708273, 0x506b62, 0x789080], 7);
    b.tier(x, h - 1, z, 5.4, 0, 3, 0x659b48, 7);
  }
  // Saplings and low shrubs break up the two shelves at the splash pool.
  for (let i = 0; i < 34; i++) {
    const x = 53 + (i % 2 ? 1 : -1) * (19 + rand() * 29),
      z = 511 + rand() * 16;
    const h = 5 + rand() * 14;
    b.tier(x, -1, z, h * 0.3, 0, h, 0x326d52, 7);
    b.tier(x, h * 0.26, z, h * 0.22, 0, h * 0.86, 0x579855, 7);
  }
  cascade(scene, root, rand);
  for (let i = 0; i < 94; i++) {
    const x = 54 + (rand() - 0.5) * 38,
      z = 517 + rand() * 6;
    const r = 1 + rand() * 3;
    b.tier(x, -0.2, z, r * 1.5, r, r * 0.78, 0x94dfed, 7);
    b.tier(x, r * 0.78 - 0.2, z, r, 0, r * 0.62, 0xe2ffff, 7);
  }
  for (let i = 0; i < 185; i++) {
    const rear = i < 62;
    const x = rear ? rand() * 183 - 91 : (i % 2 ? -1 : 1) * (95 + rand() * 35);
    const z = rear ? 500 + rand() * 24 : rand() * 477;
    if (rear && x > 29 && x < 80) continue;
    const y = Math.max(0, ...ridges.map((fn) => fn(x, z)));
    const h = 4 + rand() * 15;
    b.tier(x, y - 2, z, h * 0.24, 0, h, 0x265747, 7);
    b.tier(x, y + 0.25 * h, z, h * 0.19, 0, h * 0.85, i % 2 ? 0x418662 : 0x568e54, 7);
  }
  flowers(
    b,
    terrain,
    rand,
    [
      [-6, 9, 2, 3, 118],
      [6, 9, 2, 3, 118],
      [-12, 16, 5, 4, 125],
      [12, 16, 5, 4, 125],
      [-16, 451, 4, 6, 110],
      [15, 454, 5, 6, 115],
      [-6, 458, 6, 3, 90],
    ],
    0xb796fc,
  );
  return b.mesh(scene, 'emerald-ridges');
}
