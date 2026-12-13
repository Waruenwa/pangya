import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCanvasTexture(scene, name, size, draw, { uScale = 1, vScale = 1 } = {}) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const ctx = tex.getContext();
  draw(ctx, size);
  tex.update(true);
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = uScale;
  tex.vScale = vScale;
  tex.anisotropicFilteringLevel = Math.min(8, scene.getEngine().getCaps().maxAnisotropy || 4);
  return tex;
}

// Stylized hand-painted rock texture with stone grain and subtle moss flecks.
export function createRockTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-rock-256',
    256,
    (ctx, S) => {
      const rand = makeRng(5051);
      ctx.fillStyle = '#c8d0d6';
      ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 240; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const rx = 6 + rand() * 22;
        const ry = 4 + rand() * 14;
        const tone = rand();
        ctx.fillStyle =
          tone > 0.65
            ? 'rgba(240, 244, 248, 0.34)'
            : tone > 0.2
              ? 'rgba(130, 142, 154, 0.28)'
              : 'rgba(116, 156, 98, 0.24)';
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle stylized rock cracks
      ctx.strokeStyle = 'rgba(72, 82, 94, 0.32)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 28; i++) {
        let x = rand() * S;
        let y = rand() * S;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
          x += (rand() - 0.5) * 28;
          y += (rand() - 0.5) * 24;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },
    { uScale: 1.5, vScale: 1.5 }
  );
}

// Stylized golf-course stonework retaining wall texture.
export function createWallTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-wall-256',
    256,
    (ctx, S) => {
      const rand = makeRng(6067);
      ctx.fillStyle = '#bfb8a4';
      ctx.fillRect(0, 0, S, S);
      const rows = 8;
      const rowH = S / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const cols = 4;
        const colW = S / cols;
        const offset = (r % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset;
          const v = 212 + Math.floor(rand() * 34);
          ctx.fillStyle = `rgb(${v}, ${v - 6}, ${v - 18})`;
          ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
          // Warm sunlit top highlight + cool lower lip
          ctx.fillStyle = 'rgba(255, 252, 240, 0.35)';
          ctx.fillRect(x + 2, y + 2, colW - 4, 3);
          ctx.fillStyle = 'rgba(92, 86, 72, 0.32)';
          ctx.fillRect(x + 2, y + rowH - 5, colW - 4, 3);
        }
      }
    },
    { uScale: 2.5, vScale: 1.2 }
  );
}

// Sparkling PangYa anime water caustics + gentle ripple highlights.
export function createWaterTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-water-512',
    512,
    (ctx, S) => {
      const rand = makeRng(7079);
      ctx.fillStyle = '#cbefff';
      ctx.fillRect(0, 0, S, S);

      // Soft organic caustic cells (seamless tiling)
      for (let i = 0; i < 90; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const rx = 20 + rand() * 36;
        const ry = 12 + rand() * 22;
        for (const ox of [-S, 0, S]) {
          for (const oy of [-S, 0, S]) {
            if (x + ox + rx < 0 || x + ox - rx > S || y + oy + ry < 0 || y + oy - ry > S) continue;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.ellipse(x + ox, y + oy, rx, ry, 0.2, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // Crisp horizontal water shimmer streaks
      for (let i = 0; i < 240; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const w = 14 + rand() * 34;
        ctx.fillStyle = rand() > 0.35 ? 'rgba(255, 255, 255, 0.52)' : 'rgba(130, 214, 248, 0.35)';
        ctx.fillRect(x, y, w, 2);
      }
    },
    { uScale: 3.0, vScale: 3.0 }
  );
}

export function createFoliageTexture(scene) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const texture = new Texture('/assets/course/foliage-painted.webp', scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'painted-foliage-512';
  texture.uScale = 2; texture.vScale = 1.5;
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  return texture;
}


export function createBarkTexture(scene) {
  return createCanvasTexture(scene, 'clover-bark-256', 256, (ctx, size) => {
    const random = makeRng(887);
    ctx.fillStyle = '#d5b591';
    ctx.fillRect(0, 0, size, size);
    // Longer broken bark plates give the same physical trunk a readable grain.
    for (let i = 0; i < 55; i++) {
      const x = random() * size, y = random() * size;
      const length = 24 + random() * 116, bend = (random() - .5) * 13;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.fillStyle = i % 3 ? '#a38568' : '#e1c29d';
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(x + ox + bend - 4, y + oy + length * .57, x + ox + bend, y + oy + length);
          ctx.quadraticCurveTo(x + ox + bend + 4, y + oy + length * .53, x + ox, y + oy);
          ctx.fill();
        }
      }
    }
    for (let i = 0; i < 128; i++) {
      const x = random() * size, y = random() * size;
      const stretch = 10 + random() * 42, lean = (random() - .5) * 6;
      ctx.strokeStyle = i % 3 === 0 ? '#8e6f56' : i % 3 === 1 ? '#e6c9a2' : '#bd9a76';
      ctx.lineWidth = .55 + random() * 1.8;
      for (const offset of [-size, 0, size]) {
        ctx.beginPath();
        ctx.moveTo(x, y + offset);
        ctx.quadraticCurveTo(x + lean, y + stretch * .55 + offset, x + lean * .6, y + stretch + offset);
        ctx.stroke();
      }
    }
  }, { uScale: 1.2, vScale: 2 });
}
