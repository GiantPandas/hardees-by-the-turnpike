// js/audio.js — Soundtrack from the two .ogg remixes + procedural engine/SFX (WebAudio)

export const TRACK_FILES = [
  "hardees-remix-1.ogg",
  "hardees-remix-2.ogg",
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.tracks = [];        // decoded AudioBuffers (null on failure)
    this.trackNames = TRACK_FILES;
    this.current = null;     // { index, src, gain }
    this._lastBeep = 0;
    this._lastHorn = 0;
  }

  async init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.62;
    this.musicBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    // Shared noise buffer (crashes / drums-free SFX)
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this._initEngine();
  }

  /* ================= soundtrack (.ogg remixes) ================= */

  async loadTracks() {
    if (!this.ctx || this.tracks.length) return;
    for (const name of this.trackNames) {
      try {
        const res = await fetch(encodeURI(name));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.arrayBuffer();
        this.tracks.push(await this.ctx.decodeAudioData(raw));
      } catch (e) {
        console.warn("Music load failed:", name, e);
        this.tracks.push(null);
      }
    }
    console.log("MUSIC loaded:", JSON.stringify(this.tracks.map((t) => (t ? +t.duration.toFixed(1) : null))));
  }

  validTracks() {
    const out = [];
    this.tracks.forEach((t, i) => { if (t) out.push(i); });
    return out;
  }

  /** Start/crossfade to remix index i. fade = seconds. Plays out fully, then auto-advances. */
  playTrack(i, fade = 1.5) {
    if (!this.ctx || !this.tracks[i]) return;
    const t = this.ctx.currentTime;
    const valid = this.validTracks();

    if (this.current) {
      const old = this.current;
      old.dead = true; // suppress its onended auto-advance
      const fadeOut = Math.max(fade, 0.4) / 3;
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setTargetAtTime(0, t, fadeOut);
      setTimeout(() => { try { old.src.stop(); } catch { /* already stopped */ } },
        (fade + 1) * 1000);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.tracks[i];
    src.loop = valid.length < 2; // only loop if there's nothing to advance to
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(this.musicBus);

    const entry = { index: i, src, gain, dead: false };
    src.onended = () => {
      if (entry.dead) return; // stopped manually (N key / restart)
      if (valid.length < 2) return;
      this.playTrack(valid.find((v) => v !== i), 1.0); // let it play out, then switch
    };
    src.start();
    gain.gain.setTargetAtTime(1, t, Math.max(fade, 0.2) / 3);
    this.current = entry;
  }

  /** Pick a remix at random for the start of the drive. */
  playTrackRandom(fade = 1.5) {
    const valid = this.validTracks();
    if (!valid.length) return -1;
    const i = valid[(Math.random() * valid.length) | 0];
    this.playTrack(i, fade);
    return i;
  }

  toggleTrack() {
    const valid = this.validTracks();
    if (valid.length < 2) return -1;
    const cur = this.current ? this.current.index : valid[0];
    const pos = valid.indexOf(cur);
    const next = valid[(pos + 1) % valid.length];
    this.playTrack(next, 1.2);
    return next;
  }

  /* ================= engine ================= */

  _initEngine() {
    const ctx = this.ctx;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = "lowpass";
    this.engFilter.frequency.value = 400;
    this.engFilter.Q.value = 2.5;

    this.engOsc1 = ctx.createOscillator();
    this.engOsc1.type = "sawtooth";
    this.engOsc1.frequency.value = 50;
    this.engOsc2 = ctx.createOscillator();
    this.engOsc2.type = "square";
    this.engOsc2.frequency.value = 25;

    this.engOsc1.connect(this.engFilter);
    this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engGain);
    this.engGain.connect(this.sfxBus);

    this.engLfo = ctx.createOscillator();
    this.engLfo.frequency.value = 7;
    this.engLfoGain = ctx.createGain();
    this.engLfoGain.gain.value = 3;
    this.engLfo.connect(this.engLfoGain);
    this.engLfoGain.connect(this.engOsc1.frequency);

    this.engOsc1.start();
    this.engOsc2.start();
    this.engLfo.start();
  }

  updateEngine(speed, throttle, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 46 + speed * 2.05 + throttle * 14;
    this.engOsc1.frequency.setTargetAtTime(f, t, 0.09);
    this.engOsc2.frequency.setTargetAtTime(f * 0.503, t, 0.09);
    this.engFilter.frequency.setTargetAtTime(280 + speed * 24 + throttle * 350, t, 0.1);
    const g = active ? 0.045 + throttle * 0.055 + Math.min(speed, 55) * 0.0013 : 0;
    this.engGain.gain.setTargetAtTime(g, t, 0.13);
  }

  /* ================= SFX ================= */

  _env(freqStart, freqEnd, type, vol, dur, dest) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freqStart, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), t + dur * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  pickup(kind) {
    if (!this.ctx) return;
    if (kind === "gas") {
      this._env(280, 520, "square", 0.22, 0.25);
      this._env(560, 1040, "square", 0.1, 0.3);
    } else if (kind === "coffee") {
      this._env(520, 1040, "sine", 0.25, 0.22);
      this._env(780, 1560, "sine", 0.12, 0.3);
    } else if (kind === "burger") {
      this._env(440, 880, "sine", 0.24, 0.2);
      this._env(660, 1320, "triangle", 0.1, 0.26);
    } else {
      this._env(660, 1320, "sine", 0.24, 0.18);
      this._env(990, 1980, "sine", 0.09, 0.24);
    }
  }

  crash() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(180, t + 0.45);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.75, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    n.connect(f); f.connect(g); g.connect(this.sfxBus);
    n.start(t, Math.random()); n.stop(t + 0.55);
    this._env(110, 32, "sine", 0.6, 0.45); // thud
  }

  horn() {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this._lastHorn < 2500) return;
    this._lastHorn = now;
    this._env(466, 466, "sawtooth", 0.08, 0.4);
    this._env(587, 587, "sawtooth", 0.08, 0.4);
  }

  chime() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    [660, 880, 1320].forEach((f, i) => {
      const t = t0 + i * 0.09;
      const o = ctx.createOscillator();
      o.type = "triangle"; o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      o.connect(g); g.connect(this.sfxBus);
      o.start(t); o.stop(t + 0.45);
    });
  }

  lowFuelBeep() {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this._lastBeep < 900) return;
    this._lastBeep = now;
    this._env(940, 940, "square", 0.1, 0.09);
  }

  boostSfx() {
    if (!this.ctx) return;
    this._env(240, 960, "sawtooth", 0.14, 0.5);
    this._env(480, 1920, "sine", 0.08, 0.5);
  }

  suspend() { if (this.ctx && this.ctx.state === "running") this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }
}