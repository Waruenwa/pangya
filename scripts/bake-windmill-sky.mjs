// Bake a seamless panorama once, keeping noise and cloud lighting off mobile GPUs.
import sharp from 'sharp';

const width = 3072, height = 512;
const skies = [
  ['windmill', [221,247,255], [15,123,238], [170,203,236], [255,255,255]],
  ['sakura', [255,221,204], [97,146,230], [210,176,211], [255,247,237]],
  ['sunset', [255,194,117], [101,68,161], [194,116,152], [255,219,167]],
  ['celestial', [202,216,255], [46,41,129], [159,148,237], [238,245,255]],
].map(([name, low, high, shade, light]) => ({ name, low, high, shade, light, pixels: Buffer.alloc(width*height*3) }));
let seed = 281;
const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
const grid = Float32Array.from({ length: 256 * 256 }, random);
const ease = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = t => Math.min(1, Math.max(0, t));
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  const sample = (a,b) => grid[(a & 255) + ((b & 255) << 8)];
  const u = ease(x-i), v = ease(y-j);
  return mix(mix(sample(i,j), sample(i+1,j), u), mix(sample(i,j+1), sample(i+1,j+1), u), v) - .5;
}

const banks = [];
for (let i = 0; i < 16; i++) {
  const center = i * width/16 + 67;
  const base = 48 + random() * 58;
  const size = 38 + random() * 30;
  for (let k = -4; k <= 4; k++) {
    const r = size * (1 - Math.abs(k)*.15) * (.52 + random()*.52);
    banks.push([center + k*size*.48, base + r*.37, r*1.25, r]);
    banks.push([center + k*size*.51 + Math.sin(i*k)*14, base + r*.83, r*.65, r*.81]);
  }
}
for (let x = 0; x < width; x++) {
  const near = banks.map(([cx,...rest]) => [(x-cx+1.5*width)%width-width/2,...rest])
    .filter(([dx,,r]) => Math.abs(dx)<r*1.4);
  for (let y = 0; y < height; y++) {
    const t = Math.pow(clamp(y/285), .56);
    const u = x/width;
    const wisps = noise(u*16,y/10)*.06 + noise(u*32,y/25)*.07;
    let density = 0, light = 0;
    if (y < 235) {
      const edge = noise(u*128,y/22)*.45 + noise(u*256,y/11)*.24 +
        noise(u*512,y/5)*.08 + noise(u*1024,y/3)*.045;
      for (const [dx,cy,w,h] of near) {
        const v = (y-cy)/h;
        const d = 1 - (dx/w)**2 - (v*(v<0 ? 1.75 : 1))**2 + edge;
        if (d <= 0) continue;
        density = Math.max(density, ease(clamp(d*9)));
        light = Math.max(light, clamp(.27 + v*.76 + dx/w*.22 + edge*.66 + .16*Math.sqrt(d))*ease(clamp(d*3)));
      }
    }
    for (const sky of skies) {
      const star = sky.name === 'celestial' && y>40 && random()<.0011;
      for (let c=0;c<3;c++) {
        const blue = mix(sky.low[c], sky.high[c], t);
        const cloud = mix(sky.shade[c], sky.light[c], light);
        sky.pixels[((height-1-y)*width+x)*3+c] = star ? 255 :
          Math.round(mix(blue+wisps*(255-blue),cloud,density*.97));
      }
    }
  }
}
for (const { name, pixels } of skies) {
  await sharp(pixels,{raw:{width,height,channels:3}}).webp({quality:94}).toFile('public/assets/course/'+name+'-sky.webp');
}
