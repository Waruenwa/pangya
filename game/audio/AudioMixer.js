export const channels = ['ui','impact','magic','environment','voice','celebration'];
const levels = new Float32Array(4097);
for (let i = 0; i < levels.length; i++) {
  const x = i / 2048 - 1;
  // Reserve headroom on summed transients without compressing the soft gauge.
  levels[i] = Math.sign(x) * (Math.abs(x) < .72 ? Math.abs(x) : .72 + .21 * Math.tanh((Math.abs(x) - .72) / .21));
}

export class AudioMixer {
  constructor(ctx) {
    this.master = ctx.createGain();
    this.buses = {};
    if (ctx.createWaveShaper) {
      this.ceiling = ctx.createWaveShaper();
      this.ceiling.curve = levels;
      this.master.connect(this.ceiling);
      this.ceiling.connect(ctx.destination);
    } else this.master.connect(ctx.destination);
  }
  bus(name) {
    if (!this.buses[name]) {
      const bus = this.master.context?.createGain();
      if (!bus) return this.master;
      bus.connect(this.master);
      this.buses[name] = bus;
    }
    return this.buses[name];
  }
  set(name, value) {
    if (channels.includes(name) && Number.isFinite(value)) this.bus(name).gain.value = Math.max(0,Math.min(1,value));
  }
  dispose() {
    for (const bus of Object.values(this.buses)) bus.disconnect();
    this.master.disconnect();
    this.ceiling?.disconnect();
  }
}
