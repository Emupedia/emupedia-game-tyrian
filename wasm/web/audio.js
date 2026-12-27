// Sound output.  The module mixes the sound itself (its OPL music and its effects, wasm_audio_render); this connects that to the browser: an AudioContext with an
// AudioWorklet (audio-worklet.js) that asks for samples when it runs low.  While nothing asks (the browser not yet letting sound start, or the output stalled) the
// mixer is advanced by the clock instead, so that the music goes on where it would be.  Taken from the Raptor page of Emupedia.

export class Sound {
  constructor(module, { volume = 0.8, muted = false, log = () => {} } = {}) {
    this.M = module;
    this.log = log;
    this.volume = volume;
    this.muted = muted;
    this.ctx = null;
    this.node = null;
    this.gain = null;
    this.rate = 44100;
    this.lastPull = 0;
    this.lastTick = performance.now();
    this.pulls = 0;
    this.peakSeen = 0;
    this.worklet = null;
    this.stopped = false;
  }

  /** Before the game starts: the mixer takes the output's rate. */
  async start() {
    this.fallbackTimer = setInterval(() => this.fallback(), 20);
    document.addEventListener('visibilitychange', () => this.visibility());
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      try { this.ctx = new AC({ sampleRate: 44100, latencyHint: 'interactive' }); } catch { this.ctx = new AC(); }
      this.rate = this.ctx.sampleRate;
      this.M._wasm_audio_set_rate(this.rate);
      // (under the version this module was asked for, page-version.mjs: a worklet is not reached by the page's import map)
      await this.ctx.audioWorklet.addModule(new URL(`audio-worklet.js${new URL(import.meta.url).search}`, import.meta.url).href);
      this.node = new AudioWorkletNode(this.ctx, 'tyrian-pcm', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      this.gain = this.ctx.createGain();
      this.applyGain();
      this.node.connect(this.gain).connect(this.ctx.destination);
      this.node.port.onmessage = (e) => {
        if (e.data.need) this.pull(e.data.need);
        else if (e.data.stats) { this.worklet = e.data.stats; this.peakSeen = Math.max(this.peakSeen, e.data.stats.peak); }
      };
    } catch (e) {
      this.log(`audio output unavailable (${e && e.message}); the game continues silently`, true);
    }
  }

  /** Browsers only let audio start after a click or key press. */
  unlock() {
    if (this.ctx && !this.stopped && this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
  }

  applyGain() {
    if (this.gain) this.gain.gain.value = this.muted ? 0 : this.volume * this.volume;   // perceptual taper
  }
  setVolume(v) { this.volume = v; this.applyGain(); }
  setMuted(m) { this.muted = m; this.applyGain(); }

  visibility() {
    if (!this.ctx || this.stopped) return;
    if (document.hidden) this.ctx.suspend().catch(() => {});
    else { this.lastTick = performance.now(); this.ctx.resume().catch(() => {}); }
  }

  render(frames) {
    const ptr = this.M._wasm_audio_render(frames);
    return new Float32Array(this.M.HEAPU8.buffer, ptr, frames * 2);
  }

  pull(frames) {
    frames = Math.min(Math.max(frames, 128), 8192);
    const copy = this.render(frames).slice();
    this.node.port.postMessage(copy.buffer, [copy.buffer]);
    this.pulls++;
    this.lastPull = this.lastTick = performance.now();
  }

  /** No audio device is asking for samples: advance the mixer by wall time and discard the result. */
  fallback() {
    const now = performance.now();
    const dt = now - this.lastTick;
    this.lastTick = now;
    if (document.hidden || now - this.lastPull < 150) return;
    const frames = Math.min(Math.round((dt * this.rate) / 1000), 8192);
    if (frames > 0) this.render(frames);
  }

  /** The game has exited: the sound ends for good.  The mixer of a game that has quit still holds its song, so a click, a key or the tab being shown again must not start the output
   *  (that is what unlock() and visibility() do), and the output is closed, not only suspended. */
  stop() {
    this.stopped = true;
    clearInterval(this.fallbackTimer);
    if (this.node) { this.node.port.onmessage = null; try { this.node.disconnect(); } catch { /* not connected */ } }
    if (this.ctx) this.ctx.close().catch(() => {});
  }
}
