import { bgm } from "./bgm.js";
import { setSetting, settings } from "./settings.js";

const NOISE_POOL_SIZE = 4;
const HIT_DETUNE = [0.95, 1.03, 0.98, 1.06, 0.92, 1.01];

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.out = null;
    this._postFilter = null;
    this._slowFilter = null;
    this._slowMo = false;
    this._noisePool = null;
    this._noiseIdx = 0;
    this._hitIdx = 0;
    this.muted = false;
  }
  get volume() { return settings.sfxVol; }
  setVolume(v) { setSetting("sfxVol", v); }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        if (typeof this.ctx.createDynamicsCompressor === "function") {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -14;
          comp.knee.value = 18;
          comp.ratio.value = 6;
          comp.attack.value = 0.004;
          comp.release.value = 0.14;
          comp.connect(this.ctx.destination);
          this._postFilter = comp;
        } else {
          this._postFilter = this.ctx.destination;
        }
        // Master lowpass filter for smooth bullet-time muffle during slow-mo
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 20000;
        if (lp.Q && typeof lp.Q === "object") lp.Q.value = 0.8;
        lp.connect(this._postFilter);
        this._slowFilter = lp;
        this.out = lp;
        this._initNoisePool();
      }
    }
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      bgm.attach(this.ctx, this.out);
    }
  }
  // Pre-bake shared noise buffers once using a deterministic LCG (zero runtime GC & zero Math.random drift)
  _initNoisePool() {
    if (!this.ctx || this._noisePool) return;
    const sr = Math.max(1000, this.ctx.sampleRate || 44100);
    const len = Math.max(1, Math.floor(sr * 1.0));
    this._noisePool = [];
    let seed = 0x5a17c3d1;
    for (let k = 0; k < NOISE_POOL_SIZE; k++) {
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        d[i] = (seed / 0x7fffffff) - 1;
      }
      this._noisePool.push(buf);
    }
  }
  // Bullet-time lowpass filter sweep: muffles world SFX + BGM during slow-mo and opens crisply on release
  setSlowMo(scale = 1) {
    const active = scale < 0.85;
    if (active === this._slowMo) return;
    this._slowMo = active;
    if (!this.ctx || !this._slowFilter) return;
    const t = this.ctx.currentTime;
    const f = this._slowFilter.frequency;
    if (typeof f.cancelScheduledValues === "function") f.cancelScheduledValues(t);
    const cur = Number.isFinite(f.value) ? f.value : (active ? 20000 : 680);
    if (active) {
      f.setValueAtTime(Math.max(680, Math.min(20000, cur)), t);
      f.exponentialRampToValueAtTime(680, t + 0.06);
      if (this._slowFilter.Q && typeof this._slowFilter.Q === "object") this._slowFilter.Q.value = 2.2;
    } else {
      f.setValueAtTime(Math.max(400, Math.min(20000, cur)), t);
      f.exponentialRampToValueAtTime(20000, t + 0.18);
      if (this._slowFilter.Q && typeof this._slowFilter.Q === "object") this._slowFilter.Q.value = 0.8;
    }
  }
  _noise(dur, vol = 0.14, hp = 600, lp = 4200, delay = 0, bypassFilter = false) {
    if (this.muted || !this.ctx || settings.sfxVol <= 0.001) return;
    if (!this._noisePool) this._initNoisePool();
    const t = this.ctx.currentTime + delay;
    const v = vol * settings.sfxVol;
    const idx = this._noiseIdx++;
    const buf = this._noisePool[idx % NOISE_POOL_SIZE];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const safeDur = Math.max(0.01, Math.min(0.95, dur));
    const maxOff = Math.max(0, 1.0 - safeDur - 0.02);
    const offset = maxOff > 0 ? ((idx * 0.17) % maxOff) : 0;
    const f1 = this.ctx.createBiquadFilter(); f1.type = "highpass"; f1.frequency.value = hp;
    const f2 = this.ctx.createBiquadFilter(); f2.type = "lowpass"; f2.frequency.value = lp;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, v), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + safeDur);
    const dest = (bypassFilter ? this._postFilter : this.out) || this.ctx.destination;
    src.connect(f1); f1.connect(f2); f2.connect(g); g.connect(dest);
    src.start(t, offset, safeDur + 0.01);
  }
  _tone(type, f0, f1, dur, vol = 0.14, delay = 0, bypassFilter = false) {
    if (this.muted || !this.ctx || settings.sfxVol <= 0.001) return;
    const t = this.ctx.currentTime + delay;
    const v = vol * settings.sfxVol;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, v), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const dest = (bypassFilter ? this._postFilter : this.out) || this.ctx.destination;
    osc.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + dur + 0.01);
  }
  swing(pitch = 1) {
    this._noise(0.09, 0.11, 900 * pitch, 3400 * pitch);
    this._tone("triangle", 340 * pitch, 110 * pitch, 0.08, 0.08);
  }
  punch(pitch = 1) {
    this._noise(0.07, 0.14, 1200 * pitch, 4800);
    this._tone("sine", 240 * pitch, 70, 0.07, 0.14);
  }
  gunshot(heavy = false) {
    this._noise(heavy ? 0.14 : 0.07, heavy ? 0.22 : 0.15, heavy ? 420 : 950, 5200);
    this._tone("sawtooth", heavy ? 320 : 520, heavy ? 55 : 110, heavy ? 0.12 : 0.06, heavy ? 0.18 : 0.11);
  }
  cast(pitch = 1) {
    this._tone("sine", 540 * pitch, 1180 * pitch, 0.12, 0.11);
    this._tone("triangle", 820 * pitch, 460 * pitch, 0.10, 0.07, 0.03);
  }
  zap() {
    this._noise(0.11, 0.18, 2200, 6000);
    this._tone("sawtooth", 980, 260, 0.12, 0.14);
    this._tone("square", 1420, 480, 0.09, 0.08, 0.04);
  }
  hit(heavy = false, crit = false) {
    // Deterministic pitch cycle so rapid multi-hits sound organic without consuming gameplay RNG
    const p = HIT_DETUNE[this._hitIdx++ % HIT_DETUNE.length];
    if (crit) this._tone("square", 1500 * p, 620, 0.07, 0.06);
    if (heavy) {
      this._noise(0.16, 0.24, 140, 1800);
      this._tone("sawtooth", 155 * p, 38, 0.18, 0.22);
      this._tone("square", 260 * p, 72, 0.10, 0.12);
    } else {
      this._noise(0.08, 0.16, 400, 3200);
      this._tone("square", 240 * p, 75, 0.09, 0.13);
    }
  }
  launch() {
    this._tone("sawtooth", 210, 680, 0.14, 0.13);
    this._noise(0.10, 0.14, 800, 4800);
  }
  slam() {
    this._noise(0.28, 0.30, 80, 1100);
    this._tone("sawtooth", 120, 26, 0.32, 0.28);
    this._tone("triangle", 190, 45, 0.24, 0.18, 0.03);
  }
  // Multi-layer Boss part-break signature sound (cuts cleanly above bullet-time muffle)
  partBreak(isFrost = false) {
    // 1. Sharp bone/plate or ice-crystal shatter snap
    this._noise(0.16, 0.28, isFrost ? 2400 : 1400, isFrost ? 7400 : 5200, 0, true);
    this._tone(isFrost ? "triangle" : "square", isFrost ? 2180 : 940, isFrost ? 1240 : 320, 0.15, 0.14, 0, true);
    if (isFrost) this._tone("sine", 2960, 1860, 0.20, 0.09, 0.02, true);
    // 2. Heavy armor collapse bass boom
    this._noise(0.32, 0.26, 85, 1150, 0.025, true);
    this._tone("sawtooth", 132, 28, 0.38, 0.26, 0.02, true);
    this._tone("sine", 92, 26, 0.42, 0.22, 0.02, true);
    // 3. Triumphant fifth confirmation chime
    this._tone("triangle", 880, 910, 0.22, 0.08, 0.06, true);
    this._tone("sine", 1318.5, 1340, 0.26, 0.07, 0.09, true);
  }
  // Crisp time-dilation shimmer + sub drop for Perfect Dodge
  perfectDodge() {
    this._noise(0.15, 0.14, 1800, 6400, 0, true);
    this._tone("sine", 740, 1480, 0.14, 0.13, 0, true);
    this._tone("triangle", 1110, 2220, 0.16, 0.09, 0.03, true);
    this._tone("sine", 115, 40, 0.24, 0.16, 0, true);
  }
  awaken() {
    this._tone("sawtooth", 140, 420, 0.35, 0.16);
    this._tone("square", 220, 660, 0.28, 0.10, 0.08);
    this._noise(0.35, 0.22, 160, 2400);
  }
  jump() { this._tone("triangle", 180, 380, 0.09, 0.09); }
  hurt() {
    this._tone("sawtooth", 170, 65, 0.16, 0.18);
    this._noise(0.11, 0.16, 200, 1500);
  }
  breakProp(kind = "barrel") {
    if (kind === "chest") {
      this._noise(0.14, 0.20, 700, 4600);
      this._tone("triangle", 320, 110, 0.11, 0.14);
      this._tone("sine", 1180, 1560, 0.14, 0.09, 0.03);
      return;
    }
    this._noise(0.15, 0.21, 320, 3100);
    this._tone("square", 220, 65, 0.11, 0.14);
    this._tone("triangle", 410, 140, 0.07, 0.08, 0.02);
  }
  coin() {
    this._tone("sine", 988, 1318, 0.08, 0.11);
    this._tone("sine", 1318, 1760, 0.10, 0.09, 0.055);
  }
  potion() {
    this._tone("sine", 420, 840, 0.14, 0.12);
    this._tone("triangle", 620, 1080, 0.16, 0.09, 0.08);
  }
  epicBeam() {
    // Epic drop chime
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
      this._tone("sine", f, f * 1.01, 0.48, 0.11, i * 0.06, true);
      this._tone("triangle", f * 2, f * 2, 0.32, 0.04, i * 0.06, true);
    });
  }
  bossRoar() {
    this._tone("sawtooth", 92, 42, 0.45, 0.22);
    this._noise(0.42, 0.18, 90, 900);
  }
  portal() {
    this._tone("sine", 330, 660, 0.22, 0.12);
    this._tone("triangle", 495, 990, 0.26, 0.10, 0.07);
  }
  uiMove() {
    this._tone("triangle", 640, 480, 0.04, 0.07, 0, true);
  }
  uiConfirm() {
    this._tone("triangle", 520, 780, 0.07, 0.09, 0, true);
    this._tone("sine", 780, 1040, 0.09, 0.07, 0.04, true);
  }
  uiCancel() {
    this._tone("triangle", 460, 290, 0.07, 0.08, 0, true);
  }
  uiDeny() {
    this._tone("sawtooth", 160, 105, 0.11, 0.09, 0, true);
    this._tone("square", 125, 85, 0.09, 0.05, 0.04, true);
  }
  equip() {
    this._noise(0.05, 0.11, 1800, 5600, 0, true);
    this._tone("triangle", 420, 880, 0.07, 0.10, 0, true);
    this._tone("sine", 1180, 1460, 0.10, 0.07, 0.045, true);
  }
  levelUp() {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      this._tone("triangle", f, f * 1.005, 0.28, 0.10, i * 0.055, true);
      this._tone("sine", f * 2, f * 2, 0.20, 0.04, i * 0.055, true);
    });
  }
  forge() {
    // Metallic anvil clang + shimmering overtone
    this._noise(0.09, 0.18, 2200, 7000, 0, true);
    this._tone("square", 1120, 760, 0.18, 0.11, 0, true);
    this._tone("triangle", 1680, 1520, 0.34, 0.09, 0.02, true);
    this._tone("sine", 2240, 2100, 0.40, 0.05, 0.03, true);
  }
  cutin() {
    this._noise(0.24, 0.22, 650, 5200, 0, true);
    this._tone("sawtooth", 260, 920, 0.20, 0.14, 0, true);
    this._tone("triangle", 520, 1480, 0.26, 0.10, 0.06, true);
  }
  bossIntro() {
    this._tone("sawtooth", 110, 68, 0.65, 0.18, 0, true);
    this._tone("triangle", 165, 110, 0.58, 0.12, 0.04, true);
    this._noise(0.55, 0.16, 70, 680, 0, true);
  }
}

export const sfx = new SoundEngine();
