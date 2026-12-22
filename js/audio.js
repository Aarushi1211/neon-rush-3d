/* NEON RUSH 3D - procedural sound effects and synthwave music (Web Audio API, no audio files) */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});

  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  class AudioManager {
    constructor() {
      this.ctx = null;
      this.soundOn = true;
      this.musicOn = true;
      this.supported = !!(window.AudioContext || window.webkitAudioContext);
      this.musicPlaying = false;
      this._timer = null;
      this._step = 0;
      this._nextTime = 0;
      this._coinCombo = 0;
      this._lastCoin = 0;
    }

    /** Must be called from a user gesture (click / key / touch) - browsers block audio otherwise. */
    unlock() {
      if (!this.supported) return;
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          this.ctx = new AC();
          this._buildGraph();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      } catch (e) {
        console.warn('[audio] unavailable:', e);
        this.supported = false;
        this.ctx = null;
      }
    }

    _buildGraph() {
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.soundOn ? 0.85 : 0;
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 4;
      this.master.connect(this.comp);
      this.comp.connect(ctx.destination);

      this.sfx = ctx.createGain();
      this.sfx.gain.value = 0.75;
      this.sfx.connect(this.master);

      this.music = ctx.createGain();
      this.music.gain.value = 0;
      this.musicFilter = ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 18000;
      this.music.connect(this.musicFilter);
      this.musicFilter.connect(this.master);

      // feedback delay gives the arpeggio a wide synthwave feel
      this.delay = ctx.createDelay(1.0);
      this.delay.delayTime.value = 0.4;
      this.delayFb = ctx.createGain();
      this.delayFb.gain.value = 0.32;
      this.delayOut = ctx.createGain();
      this.delayOut.gain.value = 0.4;
      this.delay.connect(this.delayFb);
      this.delayFb.connect(this.delay);
      this.delay.connect(this.delayOut);
      this.delayOut.connect(this.music);

      // one shared white-noise buffer (re-used by every noise sound)
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }

    get ready() { return !!this.ctx && this.ctx.state !== 'closed'; }

    setSound(on) {
      this.soundOn = !!on;
      if (this.ready) this.master.gain.setTargetAtTime(this.soundOn ? 0.85 : 0, this.ctx.currentTime, 0.03);
    }

    setMusic(on) {
      this.musicOn = !!on;
      if (!this.ready) return;
      if (this.musicOn && this._wantMusic) this._startScheduler();
      if (!this.musicOn) this._stopScheduler(true);
    }

    suspend() { if (this.ready && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
    resume() { if (this.ready && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }

    // ---------------------------------------------------------- building blocks
    _tone(type, f0, f1, dur, vol, opts) {
      opts = opts || {};
      const ctx = this.ctx;
      const t = (opts.at !== undefined ? opts.at : ctx.currentTime) + (opts.delay || 0);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      const attack = opts.attack || 0.004;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      let last = g;
      let filter = null;
      if (opts.filter) {
        filter = ctx.createBiquadFilter();
        filter.type = opts.filter;
        filter.frequency.setValueAtTime(opts.f || 1200, t);
        if (opts.fEnd) filter.frequency.exponentialRampToValueAtTime(opts.fEnd, t + dur);
        filter.Q.value = opts.q || 1;
        g.connect(filter);
        last = filter;
      }
      o.connect(g);
      last.connect(opts.dest || this.sfx);
      if (opts.send) last.connect(opts.send);
      o.start(t);
      o.stop(t + dur + 0.03);
      o.onended = () => { o.disconnect(); g.disconnect(); if (filter) filter.disconnect(); };
    }

    _noise(dur, vol, opts) {
      opts = opts || {};
      const ctx = this.ctx;
      const t = (opts.at !== undefined ? opts.at : ctx.currentTime) + (opts.delay || 0);
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = opts.type || 'lowpass';
      f.frequency.setValueAtTime(opts.f || 2000, t);
      if (opts.fEnd) f.frequency.exponentialRampToValueAtTime(opts.fEnd, t + dur);
      f.Q.value = opts.q || 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + (opts.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(opts.dest || this.sfx);
      const offset = Math.random() * 0.5;
      src.start(t, offset, dur + 0.05);
      src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); };
    }

    // ---------------------------------------------------------- sound effects
    play(name, arg) {
      if (!this.ready || !this.soundOn) return;
      try {
        switch (name) {
          case 'coin': {
            const now = this.ctx.currentTime;
            this._coinCombo = now - this._lastCoin < 0.45 ? Math.min(this._coinCombo + 1, 10) : 0;
            this._lastCoin = now;
            const base = 1046 * Math.pow(2, this._coinCombo / 24);
            this._tone('square', base, base, 0.06, 0.07, { filter: 'lowpass', f: 5000 });
            this._tone('triangle', base * 1.5, base * 1.5, 0.16, 0.12, { delay: 0.05 });
            break;
          }
          case 'jump':
            this._tone('square', 240, 720, 0.16, 0.09, { filter: 'lowpass', f: 2600 });
            this._tone('sine', 480, 960, 0.12, 0.08);
            break;
          case 'land':
            this._tone('sine', 150, 55, 0.12, 0.22);
            this._noise(0.06, 0.06, { type: 'lowpass', f: 900 });
            break;
          case 'slide':
            this._noise(0.32, 0.16, { type: 'bandpass', f: 2400, fEnd: 500, q: 1.4 });
            break;
          case 'slam':
            this._tone('sawtooth', 500, 80, 0.18, 0.08, { filter: 'lowpass', f: 1800 });
            break;
          case 'lane':
            this._noise(0.09, 0.07, { type: 'highpass', f: 1800, fEnd: 5000 });
            break;
          case 'bump':
            this._tone('square', 140, 90, 0.08, 0.07, { filter: 'lowpass', f: 900 });
            break;
          case 'powerup': {
            const notes = [72, 76, 79, 84, 88];
            notes.forEach((n, i) => this._tone('triangle', midi(n), midi(n), 0.18, 0.12, { delay: i * 0.055 }));
            this._tone('sine', midi(60), midi(72), 0.35, 0.08);
            break;
          }
          case 'shieldBreak':
            this._noise(0.5, 0.3, { type: 'bandpass', f: 3000, fEnd: 300, q: 0.9 });
            this._tone('square', 900, 120, 0.4, 0.09, { filter: 'lowpass', f: 3000 });
            break;
          case 'crash':
            this._noise(0.9, 0.5, { type: 'lowpass', f: 3800, fEnd: 120, q: 0.6 });
            this._tone('sine', 120, 28, 0.8, 0.5);
            this._tone('sawtooth', 300, 40, 0.6, 0.12, { filter: 'lowpass', f: 1200 });
            break;
          case 'gameover': {
            const seq = [64, 60, 57, 52];
            seq.forEach((n, i) => this._tone('triangle', midi(n), midi(n), 0.32, 0.12, { delay: 0.35 + i * 0.17 }));
            break;
          }
          case 'milestone': {
            [79, 83, 86, 91].forEach((n, i) => this._tone('square', midi(n), midi(n), 0.12, 0.05, { delay: i * 0.06, filter: 'lowpass', f: 4000 }));
            break;
          }
          case 'newBest': {
            [72, 76, 79, 84, 79, 84, 88].forEach((n, i) => this._tone('triangle', midi(n), midi(n), 0.22, 0.12, { delay: i * 0.09 }));
            break;
          }
          case 'click':
            this._tone('square', 1500, 1100, 0.04, 0.05, { filter: 'lowpass', f: 4000 });
            break;
          case 'count':
            this._tone('square', arg ? 1320 : 660, arg ? 1320 : 660, arg ? 0.35 : 0.14, 0.09, { filter: 'lowpass', f: 3500 });
            break;
          default:
            break;
        }
      } catch (e) {
        console.warn('[audio] play failed', name, e);
      }
    }

    // ---------------------------------------------------------- music
    startMusic() {
      this._wantMusic = true;
      if (!this.ready || !this.musicOn) return;
      this._startScheduler();
    }

    stopMusic() {
      this._wantMusic = false;
      this._stopScheduler(true);
    }

    /** Muffle the music (pause screen / game over) without stopping it. */
    setMusicMuffled(on) {
      if (!this.ready) return;
      this.musicFilter.frequency.setTargetAtTime(on ? 700 : 18000, this.ctx.currentTime, 0.15);
    }

    _startScheduler() {
      if (this.musicPlaying || !this.ready) return;
      this.musicPlaying = true;
      this._nextTime = this.ctx.currentTime + 0.08;
      this.music.gain.cancelScheduledValues(this.ctx.currentTime);
      this.music.gain.setTargetAtTime(0.34, this.ctx.currentTime, 0.4);
      this._timer = setInterval(() => this._schedule(), 25);
    }

    _stopScheduler(fade) {
      if (this._timer) { clearInterval(this._timer); this._timer = null; }
      if (this.ready && this.musicPlaying) {
        this.music.gain.cancelScheduledValues(this.ctx.currentTime);
        this.music.gain.setTargetAtTime(0, this.ctx.currentTime, fade ? 0.12 : 0.01);
      }
      this.musicPlaying = false;
    }

    _schedule() {
      if (!this.ready || this.ctx.state !== 'running') return;
      const spb = 60 / 112 / 4; // one 16th note at 112 BPM
      // never schedule a backlog after the tab was throttled
      if (this._nextTime < this.ctx.currentTime - 0.2) this._nextTime = this.ctx.currentTime + 0.05;
      while (this._nextTime < this.ctx.currentTime + 0.12) {
        this._playStep(this._step, this._nextTime);
        this._nextTime += spb;
        this._step = (this._step + 1) % 64;
      }
    }

    _playStep(step, t) {
      const bar = Math.floor(step / 16);
      const s = step % 16;
      // Am - F - C - G
      const roots = [45, 41, 48, 43];
      const minor = [true, false, false, false];
      const root = roots[bar];
      const third = minor[bar] ? 3 : 4;
      const m = this.music;

      // kick: four on the floor
      if (s % 4 === 0) this._tone('sine', 140, 42, 0.16, 0.55, { at: t, dest: m });
      // snare on 2 and 4
      if (s === 4 || s === 12) {
        this._noise(0.14, 0.22, { at: t, type: 'bandpass', f: 1900, q: 0.7, dest: m });
        this._tone('triangle', 220, 160, 0.08, 0.08, { at: t, dest: m });
      }
      // off-beat hats
      if (s % 4 === 2) this._noise(0.035, 0.08, { at: t, type: 'highpass', f: 8000, dest: m });
      if (s % 2 === 1) this._noise(0.02, 0.025, { at: t, type: 'highpass', f: 10000, dest: m });
      // driving 8th-note bass with octave bounce
      if (s % 2 === 0) {
        const n = root - 12 + (s % 4 === 2 ? 12 : 0);
        this._tone('sawtooth', midi(n), midi(n), 0.14, 0.16, { at: t, dest: m, filter: 'lowpass', f: 900, fEnd: 260, q: 4 });
      }
      // arpeggio lead with delay send
      const arp = [0, third, 7, 12, 7, third, 12, 15];
      const note = root + 24 + arp[s % 8];
      this._tone('triangle', midi(note), midi(note), 0.11, 0.045, { at: t, dest: m, send: this.delay });
      // pad-ish long note at bar start
      if (s === 0) {
        this._tone('sawtooth', midi(root + 12), midi(root + 12), 1.9, 0.03, { at: t, dest: m, filter: 'lowpass', f: 1400, attack: 0.3 });
        this._tone('sawtooth', midi(root + 12 + third), midi(root + 12 + third), 1.9, 0.025, { at: t, dest: m, filter: 'lowpass', f: 1400, attack: 0.3 });
      }
    }

    dispose() {
      this._stopScheduler(false);
      if (this.ctx) { this.ctx.close().catch(() => {}); this.ctx = null; }
    }
  }

  NR.AudioManager = AudioManager;
})();
