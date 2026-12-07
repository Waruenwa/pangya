// Short synthesized cues, created only inside a player gesture (Safari policy).
// Audio never schedules gameplay or participates in the deterministic simulation.
export class ShotAudio {
  constructor(createContext = () => {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    return Context ? new Context() : null;
  }) {
    this.createContext = createContext;
    this.enabled = true;
    this.context = null;
    this.disposed = false;
  }
  setEnabled(enabled) { this.enabled = Boolean(enabled); }
  play(cue) {
    if (!this.enabled || this.disposed) return;
    try {
      this.context ??= this.createContext();
      const context = this.context;
      if (!context || context.state === 'closed') return;
      if (context.state === 'suspended') void context.resume().catch(() => {});
      const notes = cue === 'perfect' ? [[740,0,.09],[988,.07,.1],[1480,.14,.18]] :
        cue === 'miss' ? [[220,0,.14],[165,.08,.17]] :
        cue === 'strike' ? [[660,0,.08],[990,.025,.1]] :
        cue === 'lock' ? [[540,0,.065],[810,.045,.075]] : [[420,0,.07]];
      for (const [frequency, delay, duration] of notes) {
        const oscillator = context.createOscillator(), gain = context.createGain();
        const time = context.currentTime + delay;
        oscillator.type = cue === 'miss' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, time);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(.07, time + .008);
        gain.gain.exponentialRampToValueAtTime(.001, time + duration);
        oscillator.connect(gain); gain.connect(context.destination);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(time); oscillator.stop(time + duration + .01);
      }
    } catch { /* Unsupported or blocked audio must never interrupt a shot. */ }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.context = null;
  }
}
