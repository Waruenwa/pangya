import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';

const tau = Math.PI * 2;
const colors = {
  entrance: '#98faff',
  birdie: '#9aff9e',
  eagle: '#ffbd28',
  albatross: '#ffbd28',
  ace: '#ff89ed',
  par: '#88e8ff',
  WATER: '#67daff',
  OB: '#bca7ff',
  miss: '#ffe478',
};

// One transparent effects surface. All positions are evaluated from the presentation
// clock so skipping and restarting never leave emitters or delayed callbacks alive.
export class RoiEffects {
  constructor(canvas) {
    this.canvas = canvas;
  }
  clear() {
    if (!this.dirty) return;
    this.ctx.resetTransform();
    this.ctx.clearRect(0, 0, this.layer.width, this.layer.height);
    this.dirty = false;
  }
  entrance(view, t) {
    const scene = view.scene;
    const pos = Vector3.Project(
      Vector3.Zero(),
      view.root.computeWorldMatrix(true),
      scene.getTransformMatrix(),
      scene.activeCamera.viewport.toGlobal(1, 1),
    );
    const top = Vector3.Project(
      new Vector3(0, 3, 0).add(view.root.position),
      Matrix.Identity(),
      scene.getTransformMatrix(),
      scene.activeCamera.viewport.toGlobal(1, 1),
    );
    if (pos.z > 0 && pos.z < 1) this.draw('entrance', t, pos.x, pos.y, Math.abs(top.y - pos.y));
  }
  draw(phase, t, x, y, unit) {
    const canvas = this.canvas;
    if (!canvas?.ownerDocument || !canvas.parentElement || unit <= 0) return;
    if (!this.layer) {
      this.layer = canvas.ownerDocument.createElement('canvas');
      this.layer.setAttribute('aria-hidden', 'true');
      this.layer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';
      canvas.after(this.layer);
      this.ctx = this.layer.getContext('2d');
    }
    const c = this.ctx;
    if (!c) return;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (this.layer.width !== width || this.layer.height !== height) {
      this.layer.width = width;
      this.layer.height = height;
    }
    this.dirty = true;
    c.save();
    c.translate(width * x, height * y);
    const scale = unit * height;
    c.scale(scale, scale);
    const tint = colors[phase] ?? '#bbacff';
    const ace = phase === 'ace',
      gold = phase === 'eagle' || phase === 'albatross';
    const entrance = phase === 'entrance',
      premium = ace || gold;
    const power = Math.min(1, Math.max(0, (t - (entrance ? 0 : 0.22)) / 0.42));
    const fade = entrance ? 0.68 * Math.min(1, (0.86 - t) / 0.55) : 1;
    c.shadowColor = tint;
    c.shadowBlur = 10;
    c.lineWidth = 0.012;
    c.strokeStyle = tint;
    c.fillStyle = '#fff';
    if (['miss', 'WATER', 'OB', 'bogey', 'other'].includes(phase)) {
      c.globalAlpha = power;
      for (let i = 0; i < 4; i++) {
        const a = (t * 1.7 + i * 0.23) % 1;
        c.beginPath();
        c.ellipse(0.28 + i * 0.065, -1.94 + a * 0.44, 0.021, 0.064, -0.35, 0, tau);
        c.fillStyle = tint;
        c.fill();
      }
      c.restore();
      return;
    }
    c.globalAlpha = fade;
    for (let i = 0; i < (premium ? 3 : 1); i++) {
      const r = 0.38 + i * 0.17 + 0.06 * Math.sin(t * 5 + i);
      c.beginPath();
      c.ellipse(0, -0.035 - i * 0.035, r, r * 0.2, 0, t * 3 + i, t * 3 + i + 5.64);
      c.strokeStyle = i % 2 ? 'white' : tint;
      c.stroke();
    }
    if (ace) {
      const beam = c.createLinearGradient(0, 0, 0, -2.65);
      beam.addColorStop(0, tint + '58');
      beam.addColorStop(1, tint + '00');
      c.fillStyle = beam;
      for (const side of [-1, 1]) c.fillRect(side * 0.59 - 0.055, -2.65, 0.11, 2.65);
    }
    if (premium) {
      const flash = Math.sin(Math.PI * power);
      for (const side of [-1, 1]) {
        const glow = c.createRadialGradient(side * 0.37, -1.21, 0, side * 0.37, -1.21, 0.84);
        glow.addColorStop(0, '#fff9');
        glow.addColorStop(0.4, tint + '85');
        glow.addColorStop(1, tint + '00');
        c.globalAlpha = 0.44 * power + 0.55 * flash;
        c.fillStyle = glow;
        c.fillRect(side * 0.37 - 0.84, -2.05, 1.68, 1.68);
      }
      c.globalAlpha = power;
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side * power, 1);
        for (let i = 0; i < 7; i++) {
          const h = 1.98 - i * 0.17 + 0.04 * Math.sin(t * 6 + i);
          c.beginPath();
          c.moveTo(0.19, -1.19);
          if (ace) {
            c.quadraticCurveTo(0.57, -1.13, 1.02 - i * 0.047, -h);
            c.quadraticCurveTo(0.86 - i * 0.046, -h + 0.43, 0.19, -1.13);
            c.fillStyle = i % 2 ? '#fff5ff' : '#eac1ff';
            c.fill();
          } else {
            c.moveTo(0.33, -1.23);
            c.lineTo(0.72 + i * 0.026, -h);
          }
          c.strokeStyle = i % 2 ? 'white' : tint;
          c.stroke();
        }
        c.restore();
      }
      c.globalAlpha = power * (1 - power) * 3;
      c.beginPath();
      c.ellipse(0, -0.06, 0.35 + power, 0.22 * power, 0, 0, tau);
      c.stroke();
      if (gold) {
        for (let i = 0; i < 3; i++) {
          c.globalAlpha = power * (0.92 - 0.14 * i);
          c.lineWidth = 0.022 - 0.004 * i;
          c.beginPath();
          c.ellipse(0, -0.42 - i * 0.28, 0.64 + i * 0.025, 0.13, -0.4, t * 4 + i * 1.6, t * 4 + i * 1.6 + 4);
          c.strokeStyle = i === 1 ? '#fff6bc' : tint;
          c.stroke();
        }
      }
      c.lineWidth = 0.012;
      c.globalAlpha = power * 0.9;
      c.beginPath();
      c.ellipse(0, -0.55, 0.76, 0.16, -0.36, t * 5, t * 5 + 4.7);
      c.strokeStyle = 'white';
      c.stroke();
    }
    c.globalAlpha = fade;
    for (let i = 0; i < (premium ? 32 : entrance ? 7 : 14); i++) {
      const a = (i * 0.618 + t * 0.57) % 1;
      const px = (i % 2 ? 1 : -1) * (0.36 + 0.46 * (0.5 + 0.5 * Math.sin(i * 78.1 + t)));
      const py = -a * (entrance ? 1.15 : 2.28);
      const radius = (0.018 + 0.029 * (i % 3)) * Math.sin(a * Math.PI);
      c.fillStyle = i % 2 ? tint : '#fff';
      c.beginPath();
      for (let j = 0; j < 8; j++) {
        const r = radius * (j % 2 ? 0.22 : 1);
        c.lineTo(px + Math.cos((j * tau) / 8) * r, py + Math.sin((j * tau) / 8) * r);
      }
      c.fill();
    }
    c.restore();
  }
  dispose() {
    this.layer?.remove();
  }
}
