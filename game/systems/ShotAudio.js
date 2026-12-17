import { AudioBank, voices, labSounds, gamePerfect, shotSounds } from '../audio/AudioBank.js';
import { AudioMixer } from '../audio/AudioMixer.js';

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
    this.active = new Set();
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
    if (!enabled) this.stopAll();
  }
  unlock() {
    if (this.disposed) return false;
    try {
      const ctx = this.context ??= this.createContext();
      if (!ctx || ctx.state === 'closed') return false;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') void ctx.resume().catch(() => {});
      if (!this.master) {
        this.mixer = new AudioMixer(ctx);
        this.master = this.mixer.master;
        this.bank = new AudioBank(ctx);
        this.setVolume(this.volume);
      }
      return true;
    } catch { return false; }
  }
  stopVoice() {
    this.voiceEpoch++;
    this.voice?.stop();
    this.voice = null;
  }
  async announce(tier) {
    if (!this.enabled || !this.master || !voices.includes(tier)) return;
    this.stopVoice();
    const epoch = this.voiceEpoch;
    const buffer = await this.bank.load(tier);
    if (!buffer || this.disposed || epoch !== this.voiceEpoch || !this.enabled) return;
    this.voice = this.sample(buffer, 'voice', .38, this.context.currentTime);
  }
  track(source, gain, bus, at, duration) {
    source.connect(gain);
    gain.connect(this.mixer.bus(bus));
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      source.disconnect();
      gain.disconnect();
      if (source === this.voice) this.voice = null;
    };
    source.start(at);
    if (duration) source.stop(at + duration);
  }
  sample(buffer, bus, volume, at) {
    const source = this.context.createBufferSource(), gain = this.context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    this.track(source, gain, bus, at);
    return source;
  }
  stopAll() {
    this.stopVoice();
    this.setTomahawk(null);
    this.setPowerSpin(null);
    for (const source of this.active) source.stop();
    this.active.clear();
    this.riser = null;
    this.lastEvent = null;
    this.approach = [];
  }
  // A breath of filtered air, without a sustained pitched oscillator.
  rise(at, duration, power) {
    if (!this.enabled || !this.master || this.disposed) return;
    const ctx = this.context, source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = this.wind();
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(400,at);
    filter.frequency.linearRampToValueAtTime(400+power*1050,at+duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.mixer.bus('ui'));
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(.021,at+.08);
    gain.gain.setValueAtTime(.021,at+duration-.04);
    gain.gain.linearRampToValueAtTime(0,at+duration);
    this.active.add(source);
    this.riser = {source,filter,gain};
    source.onended = () => {
      source.disconnect(); filter.disconnect(); gain.disconnect();
      this.active.delete(source);
      if (this.riser?.source===source) this.riser=null;
    };
    source.start(at);
    source.stop(at+duration);
  }
  wind() {
    if (!this.windBuffer) {
      const ctx=this.context;
      this.windBuffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const samples=this.windBuffer.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
    }
    return this.windBuffer;
  }
  gauge(power) {
    if (!this.enabled || !this.master || this.disposed) return;
    try {
      const now=this.context.currentTime;
      if (power == null) {
        if (this.riser) {
          const {gain,source}=this.riser;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setTargetAtTime(0,now,.004);
          source.stop(now+.02);
          this.riser=null;
        }
        return;
      }
      if (!this.riser) this.rise(now,8,0);
      const freq=this.riser.filter.frequency;
      freq.cancelScheduledValues(now);
      freq.setTargetAtTime(400+1050*power,now,.045);
    } catch { /* No audio device. */ }
  }
  // Start the backswing from the same return time as the animation.
  // Only a confirmed hit can start impact or Perfect.
  prepareSwing(seconds, impact, special, power, at=this.context?.currentTime) {
    if (!this.enabled || !this.master || this.disposed || impact==='putter') return;
    this.approach=[];
    const cue=(id,lead,level)=>{
      const start=at+Math.max(0,seconds-lead);
      const source=this.play(id,start,level);
      if (source) this.approach.push({id,source,start});
    };
    if (seconds>1.4) cue('lift',1.72,.085);
    if (special) {
      if (seconds>1.3) cue('charge',1.62,.48);
      cue('whistle',.49,.33);
    }
    cue('swing',.32,.4+.6*power);
  }
  feedback(grade, id, impact, power=1, special=false) {
    if (this.lastEvent === id) return;
    this.lastEvent = id;
    const now=this.context?.currentTime;
    for (const part of this.approach ?? []) {
      if (this.active.has(part.source) && (part.id!=='swing' || part.start>now)) part.source.stop();
    }
    this.approach=[];
    this.play(grade === 'PERFECT' ? gamePerfect : grade.toLowerCase(),now,impact==='putter' ? .55 : 1);
    if (impact) this.play(impact,now,.5+.5*power);
    if (special && grade==='PERFECT') this.play('launch',now);
  }
  play(cue, when, strength=1) {
    if (!this.enabled || !this.unlock()) return;
    try {
      const context = this.context;
      const at = when ?? context.currentTime;
      if (cue === 'start' && typeof window !== 'undefined') {
        // Retry failed downloads on the next gauge, never wait at contact.
        for (const id of shotSounds) void this.bank.load(id);
        if (!this.preloaded) {
          this.preloaded = true;
          for (const id of voices) void this.bank.load(id);
        }
      }
      if (labSounds.includes(cue) || shotSounds.includes(cue)) {
        const buffer = this.bank.buffers.get(cue);
        const perfect = cue.startsWith('perfect-');
        const magic = perfect || ['charge','whistle','launch','landing'].includes(cue);
        const level = { [gamePerfect]:.44, launch:.37, landing:.69, putter:.43, swing:.35 }[cue]
          ?? (perfect ? .24 : .59);
        if (buffer) return this.sample(buffer, magic ? 'magic' : 'impact', level*strength, at);
        if (!perfect && !['driver','wood','iron','wedge','putter'].includes(cue)) return;
        cue = perfect ? 'perfect' : 'strike';
      }
      const bus = cue === 'perfect' ? 'magic' : cue === 'strike' ? 'impact' : cue === 'cup' ? 'environment'
        : ['coins','pop','finale','storm','bogey'].includes(cue) ? 'celebration' : 'ui';
      const results = {
        start: [[390,0,.075],[980,.009,.10],[1960,.022,.085]],
        lock: [[2120,0,.021],[530,.003,.055],[1060,.014,.073]],
        great: [[698,0,.08],[1046,.045,.14]],
        good: [[523,0,.12],[784,.012,.07]],
        miss: [[185,0,.083],[119,.012,.105]],
        tick: [[880,0,.085]],
        extraTime: [[660,0,.12],[990,.12,.2]],
        timeOver: [[330,0,.18],[196,.16,.35]],
        bogey: [[392,0,.28],[330,.18,.35],[262,.4,.5]],
        storm: [[294,0,.32],[220,.23,.4],[147,.5,.7],[110,.56,.75]],
        cup: [[470,0,.055],[252,.043,.10]], pop: [[595,0,.075],[895,.043,.11]],
        coins: [[1320,0,.08],[1660,.09,.08],[1976,.19,.14]],
        finale: [[523,0,.13],[659,.12,.13],[784,.24,.14],[1046,.39,.29]],
      };
      const notes = results[cue] ?? (cue === 'perfect'
        ? [[740,0,.09],[988,.07,.1],[1480,.14,.18]] : [[660,0,.08],[990,.025,.1]]);
      for (const [frequency, delay, duration] of notes) {
        const oscillator = context.createOscillator(), gain = context.createGain();
        const time = at + delay;
        oscillator.type = cue === 'miss' ? 'triangle' : 'sine';
        if (cue==='start' || cue==='lock') {
          oscillator.frequency.setValueAtTime(frequency*(cue==='start' ? .58 : 1.6),time);
          oscillator.frequency.exponentialRampToValueAtTime(frequency,time+.016);
        } else oscillator.frequency.setValueAtTime(frequency, time);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(cue==='lock' ? .12 : .07, time + (cue==='lock' ? .001 : .005));
        gain.gain.exponentialRampToValueAtTime(.001, time + duration);
        this.track(oscillator, gain, bus, time, duration + .01);
      }
    } catch { /* Unsupported or blocked audio must never interrupt a shot. */ }
  }
  setTomahawk(phase) {
    const ctx = this.context, previous = this.tomahawk;
    if ((previous?.phase ?? null) === phase) return;
    if (previous?.level) {
      const now = ctx.currentTime;
      previous.level.gain.cancelScheduledValues(now);
      previous.level.gain.setTargetAtTime(0, now, .009);
      for (const source of previous.sources) source.stop(now+.05);
    }
    this.tomahawk = null;
    if (!phase || !this.enabled || this.disposed || ctx?.state !== 'running' || !this.master) return;
    // Charge is timed from lock and launch from confirmed contact. Do not
    // repeat them when the next rendered frame reports the same event.
    if (phase==='landing') this.play('landing');
    if (phase!=='flight' && phase!=='descent') {
      this.tomahawk={phase};
      return;
    }
    const diving=phase==='descent', now=ctx.currentTime;
    const level=ctx.createGain(), noise=ctx.createBufferSource(), filter=ctx.createBiquadFilter();
    noise.buffer=this.wind();
    noise.loop=true;
    filter.type='bandpass';
    filter.Q.value=diving ? 2.8 : 1.2;
    filter.frequency.setValueAtTime(diving ? 470 : 1850,now);
    filter.frequency.exponentialRampToValueAtTime(diving ? 1850 : 490,now+(diving ? .8 : 1.35));
    level.gain.setValueAtTime(0,now);
    level.gain.linearRampToValueAtTime(diving ? .17 : .14,now+.12);
    level.gain.exponentialRampToValueAtTime(diving ? .035 : .03,now+1.8);
    noise.connect(filter); filter.connect(level); level.connect(this.mixer.bus('magic'));
    const sources=[noise];
    if (diving) {
      const whistle=ctx.createOscillator(), air=ctx.createGain();
      whistle.frequency.setValueAtTime(1510,now);
      whistle.frequency.exponentialRampToValueAtTime(390,now+1.25);
      air.gain.setValueAtTime(0,now);
      air.gain.linearRampToValueAtTime(.26,now+.24);
      air.gain.exponentialRampToValueAtTime(.001,now+1.32);
      whistle.connect(air); air.connect(level);
      whistle.onended=()=>{whistle.disconnect(); air.disconnect();};
      whistle.start(now); whistle.stop(now+1.35);
      sources.push(whistle);
    }
    noise.onended=()=>{noise.disconnect(); filter.disconnect(); level.disconnect();};
    this.tomahawk={phase,level,sources};
    noise.start(now);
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
    tone.connect(filter); filter.connect(level); level.connect(this.mixer.bus('magic'));
    tone.onended = () => {
      tone.disconnect(); flutter.disconnect(); depth.disconnect(); filter.disconnect(); level.disconnect();
    };
    tone.start(); flutter.start();
    this.powerSpinLoop = { mode, tone, flutter, level };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAll();
    this.bank?.dispose();
    this.mixer?.dispose();
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
    this.context = null;
  }
}
