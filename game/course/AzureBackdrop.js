import { stoneArch } from './HighlandBackdrop.js';
import { batch } from './WindmillValley.js';

const ivory = 0xfff4cf,
  coral = 0xe74438,
  navy = 0x1e4465;

function lighthouse(b, x, z) {
  b.tier(x, -3, z, 26, 17, 9, 0x84797a, 13);
  b.tier(x, 6, z, 17, 14, 2, 0x83b74f, 13);
  for (let i = 0; i < 5; i++) {
    const r = 8 - i * 0.7;
    b.tier(x, 8 + i * 8, z, r, r - 0.7, 8, i % 2 ? coral : ivory, 16);
    b.box(x, 10 + i * 8, z - r, 1.5, 3, 0.5, navy);
  }
  b.tier(x, 48, z, 5, 7, 2, navy, 16);
  b.tier(x, 50, z, 7, 0, 1, navy, 16);
  b.tier(x, 50, z, 4.2, 4.2, 7, [0xffdf74, 0xfffcbb], 12);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    b.box(x + 4.25 * Math.cos(a), 50, z + 4.25 * Math.sin(a), 0.45, 7, 0.45, navy);
  }
  b.tier(x, 57, z, 5.7, 0, 5, coral, 16);
  b.tier(x, 61, z, 0.28, 0.22, 5, navy);
  b.face(coral, [x, 66, z], [x, 63, z], [x + 6, 65, z]);
}

function yacht(b, x, z, s, color) {
  b.tier(x, -0.6, z, 3 * s, 4 * s, 1.8 * s, navy, 8);
  b.tier(x, 1.8 * s - 0.6, z, 4 * s, 0, 0.4 * s, ivory, 8);
  b.box(x, 1, z, 0.25 * s, 16 * s, 0.25 * s, navy);
  b.face(ivory, [x - 0.25 * s, 17 * s, z], [x - 6 * s, 3 * s, z], [x - 0.25 * s, 3 * s, z]);
  b.face(color, [x + 0.25 * s, 14 * s, z], [x + 0.25 * s, 3 * s, z], [x + 5 * s, 3 * s, z]);
}

// All landmarks sit outside the playable boundary. The in-bounds bay is
// rendered separately from the same ellipse used by the hazard detector.
export function azureBackdrop(scene, config) {
  const b = batch();
  const end = config.hole.z;
  // Cover the decorative grass skirt only outside the playable rectangle.
  const { minX, maxX, maxZ, minZ } = config.renderTerrain;
  function sea(left, right, near, far) {
    b.face(0x268dbc, [left, 0.04, near], [right, 0.04, near], [right, 0.04, far], [left, 0.04, far]);
    for (let i = 0; i < 260; i++) {
      const x = left + (right - left - 11) * (0.5 + 0.5 * Math.sin(i * 337));
      const z = near + (far - near - 2) * (0.5 + 0.5 * Math.cos(i * 197));
      b.face(0x99e4ed, [x, 0.1, z], [x + 10, 0.1, z + 0.45], [x + 3, 0.1, z + 1]);
    }
  }
  sea(-420, 420, maxZ, 730);
  sea(-420, 420, -280, minZ);
  sea(-420, minX, minZ, maxZ);
  sea(maxX, 420, minZ, maxZ);
  for (let i = 0; i < 13; i++) {
    const x = (i % 2 ? -1 : 1) * (64 + i * 16),
      z = end + 155 + 48 * Math.sin(i);
    const r = 21 + (i % 4) * 8,
      h = 10 + ((i * 17) % 30);
    b.tier(x, -2, z, r, r * 0.68, h, [0x689ba5, 0x83a7a4, 0x67979c], 9);
    b.tier(x, h - 2, z, r * 0.68, 0, 8, 0x6db682, 9);
  }
  // A small whitewashed port on the far headland, west of the playing line.
  if (config.holeNumber !== 6) {
    const z = end + 94;
    b.tier(-72, -1, z, 53, 43, 7, 0xbf9b75, 18);
    b.tier(-72, 6, z, 43, 0, 3, 0x7bac58, 18);
    for (let i = 0; i < 8; i++) {
      const x = -100 + i * 9,
        h = 7 + ((i * 7) % 11),
        d = z - 8 + (i % 3) * 8;
      b.box(x, 6, d, 9, h, 10, i % 2 ? 0xffedd0 : 0xfbfdfb);
      b.tier(x, h + 6, d, 8, 0, 5, i % 3 ? 0xe56944 : 0x3186b3, 4);
      for (const offset of [-2, 2]) b.box(x + offset, h + 1, d - 5, 1.8, 3, 0.4, navy);
    }
  }
  if (config.holeNumber === 4) {
    lighthouse(b, 47, 450);
    yacht(b, -88, 152, 1.1, coral);
  } else if (config.holeNumber === 5) {
    for (const [x, z, s, c] of [
      [91, 194, 1.2, coral],
      [111, 225, 1.8, ivory],
      [95, 282, 1.7, 0xffbd33],
      [83, 365, 1, coral],
      [38, 493, 2.35, coral],
      [-24, 524, 1.55, 0x24bde5],
    ])
      yacht(b, x, z, s, c);
  } else {
    yacht(b, -32, 255, 1.25, coral);
    yacht(b, 45, 296, 1.55, 0xffbd33);
    // A sea arch frames the channel behind the putting green.
    stoneArch(b,18,252,23,22);
  }
  return b.mesh(scene, 'azure-coast');
}
