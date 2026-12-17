export const gamePerfect = 'perfect-v2';
export const impacts = ['driver','wood','iron','wedge','putter'];
export const labSounds = ['perfect-a','perfect-b','perfect-c','swing',...impacts];
export const shotSounds = [gamePerfect,'swing','lift',...impacts,'charge','whistle','launch','landing'];
export const voices = ['birdie','eagle','ace'];
export const samples = Object.fromEntries([
  ...labSounds.slice(0,3).map(id => [id, '/audio/gf01/' + id + '.wav']),
  ...shotSounds.map(id => [id, '/audio/gf02/' + (id === gamePerfect ? 'perfect' : id) + '.wav']),
  ...voices.map(id => [id, '/audio/results/' + id + '.wav']),
]);

// Cache the pending decode as well as the buffer. Failed loads can be retried.
export class AudioBank {
  constructor(context) {
    this.context = context;
    this.pending = new Map();
    this.buffers = new Map();
    this.abort = new AbortController();
  }
  load(id) {
    if (this.pending.has(id)) return this.pending.get(id);
    if (!samples[id] || this.abort.signal.aborted) return Promise.resolve(null);
    const request = fetch(samples[id], { signal: this.abort.signal })
      .then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('Missing audio')))
      .then(data => this.context.decodeAudioData(data))
      .then(buffer => {
        if (this.abort.signal.aborted) return null;
        this.buffers.set(id, buffer);
        return buffer;
      }).catch(() => { this.pending.delete(id); return null; });
    this.pending.set(id, request);
    return request;
  }
  dispose() {
    this.abort.abort();
    this.pending.clear();
    this.buffers.clear();
  }
}
