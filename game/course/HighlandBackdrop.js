import { batch, flowers, hillside } from './WindmillValley.js';

// A connected band with varying thickness avoids a staircase silhouette.
export function stoneArch(b, x, z, radius, height) {
  function point(i, outer, side) {
    const a = Math.PI*i/32;
    const rim = outer ? 1.23+.035*Math.sin(a*9)+.028*Math.cos(a*14) : .81+.028*Math.cos(a*12);
    return [x+radius*rim*Math.cos(a), -1+height*rim*Math.sin(a),z+side*(4+Math.sin(a*5))];
  }
  for (let i=0; i<32; i++) {
    for (const side of [-1,1]) {
      b.face(i%5 ? 0xc69273 : 0xd7a67b, point(i,0,side), point(i,1,side), point(i+1,1,side), point(i+1,0,side));
    }
    for (const outer of [0,1]) {
      b.face(!outer ? 0x86636a : i>5 && i<26 ? 0x7ba34f : 0xd8b487,
        point(i,outer,-1), point(i+1,outer,-1), point(i+1,outer,1), point(i,outer,1));
    }
  }
}

function gate(b,x,y,z,s) {
  for (const side of [-1,1]) {
    b.tier(x+side*s*8,y-3,z,1.1*s,.85*s,20*s+3,0xb42622);
    b.tier(x+side*s*8,y-3,z,1.35*s,1.25*s,3*s+3,0x352c48);
    b.box(x+side*12*s,y+20*s,z,4*s,1.7*s,3*s,0x352c48);
  }
  b.box(x,y+14*s,z,22*s,1.5*s,1.4*s,0xef3f24);
  b.box(x,y+18*s,z,26*s,2*s,2*s,0xef3f24);
  b.box(x,y+19.6*s,z,27*s,1.4*s,3*s,0x352c48);
  b.box(x,y+15*s,z-1*s,3*s,4*s,1*s,0xe6aa42);
}

// Share radial normals across petals so the distant groves catch soft light.
function blossom(b,x,y,z,r,tint) {
  const point = (i,j) => {
    const a = Math.PI*i/4, t = Math.PI*j/4;
    const dx = Math.cos(a)*Math.sin(t), dz = Math.sin(a)*Math.sin(t), dy = -Math.cos(t);
    const size = r*(1+.09*Math.sin(3*a+x+j));
    return [x+size*dx, y+.84*size*dy, z+size*dz, j<2 ? 0xc5799c : tint, [dx,dy,dz]];
  };
  for (let i=0;i<8;i++) {
    b.face(0, point(i,0), point(i,1), point(i+1,1));
    for (let j=1;j<3;j++) b.face(0, point(i,j), point(i,j+1), point(i+1,j+1), point(i+1,j));
    b.face(0, point(i,3), point(i,4), point(i+1,3));
  }
}

function island(b,x,y,z,r) {
  b.tier(x,y-r*1.54,z,.1*r,r,1.48*r,[0x535692,0x605a99,0x7e76b2],9);
  b.tier(x,y-.06*r,z,r,r*.96,.12*r,0x4aa8ac,9);
  b.tier(x,y+.06*r,z,r*.96,0,.12*r,0x97d3ad,9);
  for (let i=0;i<7;i++) {
    const a = i*2.4, u = x+r*.77*Math.cos(a), v = z+r*.77*Math.sin(a);
    const h = r*(.14+.11*Math.cos(3*a));
    b.tier(u,y,v,r*.105,0,h+.18*r,0x65cecc,5);
    b.tier(u,y-r*.6,v,0,r*.09,r*.56,0x796bbd,5);
  }
}

function spire(b,x,y,z,h) {
  b.tier(x,y,z,h*.14,h*.12,h*.72,0xfff3df,8);
  b.tier(x,y+h*.68,z,h*.16,h*.16,h*.05,0xf3ad43,8);
  b.tier(x,y+h*.73,z,h*.19,0,h*.48,0x5f54c1,8);
  b.box(x,y+h*.37,z-h*.13,h*.06,h*.19,.7,0x534483);
  b.tier(x,y+h*1.2,z,.6,0,4,0xffce56,6);
}

export function highlandBackdrop(scene, config, terrain) {
  const b = batch();
  const end = (config.surfaceGeometry.green.center ?? config.hole).z, number = config.holeNumber;
  let seed = number*1027;
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  if (number <= 9) {
    for (const side of [-1,1]) {
      const x = 118*side;
      const ground = hillside(b,x,end*.59,42,end*.55,21,null,true);
      for (let i=0;i<25;i++) {
        const u = x + random()*36-18, z = end*(.21+random()*.76);
        const y = ground(u,z), h = 4+random()*6;
        b.tier(u,y-2,z,.6,.32,h+2,0x704246,6);
        for (const dx of [-3,0,3]) {
          const v = y+h-(dx ? 2 : 0);
          blossom(b,u+dx,v,z+Math.sin(i+dx)*1.8,3.1+random()*1.7,i%2 ? 0xffabd1 : 0xffccdc);
        }
      }
    }
    if (number === 9) stoneArch(b,0,end+85,42,45);
    else {
      gate(b,number === 7 ? -33 : 34,0,end+75,2.3);
      if (number === 8) gate(b,-39,0,end+85,1.45);
    }
  } else {
    for (let i=0;i<18;i++) {
      const x = (i%2 ? 1 : -1)*(121+random()*87);
      const y = 22+random()*54, z = end*(.23+random()*.92);
      const r = 8+random()*17;
      island(b,x,y,z,r);
      spire(b,x,y,z,r*1.45);
    }
    const sites = number === 12 ? [56] : number === 11 ? [-68,68] : [45];
    for (const x of sites) {
      const y = number === 12 ? 57 : 32;
      const z = end+63;
      island(b,x,y,z,y*.84);
      for (let i=-2;i<=2;i++) spire(b,x+i*y*.27,y,z-6*Math.abs(i),y*(1.44-.32*Math.abs(i)));
    }
  }
  flowers(b,terrain,random,[[-6,10,2,4,120],[6,10,2,4,120],[-19,end,3,9,90],[19,end,3,9,90]],
    number<=9 ? 0xff709a : 0x94ffff);
  return b.mesh(scene,'highland-scenery');
}
