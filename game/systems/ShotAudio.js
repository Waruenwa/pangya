// Short synthesized cues, created only inside a player gesture (Safari policy).
// Audio never schedules gameplay or participates in the deterministic simulation.
export class ShotAudio {
  constructor(createContext = () => {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    return Context ? new Context() : null;
  }) {
    this.createContext = createContext;
    this.enabled = true;
    this.volume = .75;
    this.voiceEpoch = 0;
    this.context = null;
    this.disposed = false;
  }
  setVolume(value) {
    if (Number.isFinite(value)) this.volume = Math.max(0, Math.min(1, value));
    if (this.master) this.master.gain.value = this.enabled ? this.volume : 0;
  }
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.setVolume(this.volume);
    if (!enabled) { this.stopVoice(); this.setPowerSpin(null); }
  }
  stopVoice() {
    this.voiceEpoch++;
    this.voice?.stop();
    this.voice = null;
  }
  async announce(tier) {
    if (!this.enabled || !this.master || !['birdie', 'eagle', 'ace'].includes(tier)) return;
    const epoch = this.voiceEpoch;
    try {
      const response = await fetch('/audio/results/' + tier + '.wav');
      const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
      if (this.disposed || epoch !== this.voiceEpoch || !this.enabled) return;
      const source = this.context.createBufferSource(), level = this.context.createGain();
      source.buffer = buffer;
      level.gain.value = .38;
      source.connect(level); level.connect(this.master);
      this.voice = source;
      source.onended = () => { source.disconnect(); level.disconnect(); if (this.voice === source) this.voice = null; };
      source.start();
    } catch { /* A missing voice clip still leaves the visual score and chime. */ }
  }
  play(cue) {
    if (!this.enabled || this.disposed) return;
    try {
      this.context ??= this.createContext();
      const context = this.context;
      if (!context || context.state === 'closed') return;
      if (context.state === 'suspended') void context.resume().catch(() => {});
      if (!this.master) {
        this.master = context.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(context.destination);
      }
      const results = {
        cup: [[470,0,.055],[252,.043,.10]], pop: [[595,0,.075],[895,.043,.11]],
        coins: [[1320,0,.08],[1660,.09,.08],[1976,.19,.14]],
        finale: [[523,0,.13],[659,.12,.13],[784,.24,.14],[1046,.39,.29]],
      };
      const notes = results[cue] ?? (cue === 'perfect' ? [[740,0,.09],[988,.07,.1],[1480,.14,.18]] :
        cue === 'miss' ? [[220,0,.14],[165,.08,.17]] :
        cue === 'strike' ? [[660,0,.08],[990,.025,.1]] :
        cue === 'lock' ? [[540,0,.065],[810,.045,.075]] : [[420,0,.07]]);
      for (const [frequency, delay, duration] of notes) {
        const oscillator = context.createOscillator(), gain = context.createGain();
        const time = context.currentTime + delay;
        oscillator.type = cue === 'miss' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, time);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(.07, time + .008);
        gain.gain.exponentialRampToValueAtTime(.001, time + duration);
        oscillator.connect(gain); gain.connect(this.master);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(time); oscillator.stop(time + duration + .01);
      }
    } catch { /* Unsupported or blocked audio must never interrupt a shot. */ }
  }
  setPowerSpin(mode) {
    const context = this.context;
    const previous = this.powerSpinLoop;
    if (previous?.mode === mode || (!previous && !mode)) return;
    if (previous) {
      const end = context.currentTime + .09;
      previous.level.gain.setTargetAtTime(0, context.currentTime, .018);
      previous.tone.stop(end); previous.flutter.stop(end);
      this.powerSpinLoop = null;
    }
    if (!mode || !this.enabled || this.disposed || context?.state !== 'running' || !this.master) return;
    const tone = context.createOscillator(), flutter = context.createOscillator();
    const level = context.createGain(), depth = context.createGain(), filter = context.createBiquadFilter();
    tone.type = 'triangle';
    tone.frequency.value = mode === 'backspin' ? 212 : 283;
    flutter.frequency.value = mode === 'backspin' ? 28 : 36;
    depth.gain.value = 32;
    filter.type = 'lowpass'; filter.frequency.value = 670;
    level.gain.setValueAtTime(0, context.currentTime);
    level.gain.setTargetAtTime(.039, context.currentTime, .028);
    flutter.connect(depth); depth.connect(tone.frequency);
    tone.connect(filter); filter.connect(level); level.connect(this.master);
    tone.onended = () => {
      tone.disconnect(); flutter.disconnect(); depth.disconnect(); filter.disconnect(); level.disconnect();
    };
    tone.start(); flutter.start();
    this.powerSpinLoop = { mode, tone, flutter, level };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopVoice();
    this.setPowerSpin(null);
    this.master?.disconnect();
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.context = null;
  }
}
