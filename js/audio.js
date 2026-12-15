// Geçici sesler: hepsi WebAudio ile koddan üretiliyor (gerçek sesler gelince değiştirilecek)
// ses kanalları: her sesi bir kanala bağla, kanalların seviyesi ayarlardan gelir
const CATS = {
  ambient: ['splash'],
  ship: ['step', 'creak', 'knock', 'scoop', 'throwWater', 'sail', 'tick', 'chain', 'crash', 'pickup', 'drop', 'fixDone', 'bell', 'dig', 'heavy'],
  combat: ['cannon', 'woodHit', 'swoosh', 'charge', 'draw', 'hitBone', 'hitFlesh', 'gunshot', 'reloadClick', 'dryClick', 'clang', 'parry', 'hurt', 'enemyDie', 'growl', 'dodge', 'glint', 'taunt', 'slam', 'poof', 'thud', 'rise'],
  ui: ['horn', 'sinkJingle', 'coin', 'eat', 'sell', 'mako', 'gulp', 'hic', 'cardFlip', 'chips'],
};
export class Sfx {
  constructor() {
    this.ctx = null; this.enabled = true; this.out = null;
    this.vol = { master: 0.8, ambient: 1, ship: 1, combat: 1, ui: 1, voice: 1 };
    for (const [cat, names] of Object.entries(CATS)) for (const n of names) {
      const f = this[n]; if (!f) continue;
      this[n] = (...a) => { const prev = this.out; this.out = cat; try { return f.apply(this, a); } finally { this.out = prev; } };
    }
  }
  bus(cat) { return this.buses?.[cat || this.out || 'ship'] || this.master; }
  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(0.875 * this.vol.master, t, 0.05);
    for (const [k, g] of Object.entries(this.buses)) g.gain.setTargetAtTime(this.vol[k] ?? 1, t, 0.05);
  }
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.875 * this.vol.master; this.master.connect(ctx.destination);
    this.buses = {};
    for (const k of ['ambient', 'ship', 'combat', 'ui', 'voice']) { const g = ctx.createGain(); g.gain.value = this.vol[k]; g.connect(this.master); this.buses[k] = g; }
    // gürültü tamponları
    const len = ctx.sampleRate * 3;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5;
    }
    // ortam döngüleri
    this.ocean = this.loop(this.brown, 'lowpass', 520, 0.55);
    this.wind = this.loop(this.white, 'bandpass', 900, 0.0, 0.7);
    this.rush = this.loop(this.brown, 'lowpass', 260, 0.0);
    this.leak = this.loop(this.white, 'bandpass', 2600, 0.0, 1.2);
    // dalga LFO
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
    const lg = ctx.createGain(); lg.gain.value = 0.22;
    lfo.connect(lg); lg.connect(this.ocean.gain.gain); lfo.start();
    this.creakT = 0;
  }
  loop(buf, type, freq, gain, q = 0.8) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(this.buses.ambient); src.start();
    return { src, filter: f, gain: g };
  }
  set(node, v, k = 0.15) { if (this.ctx) node.gain.gain.setTargetAtTime(v, this.ctx.currentTime, k); }

  // tek seferlik gürültü patlaması
  burst({ dur = 0.2, type = 'bandpass', f0 = 800, f1 = null, q = 1, gain = 0.4, buf = 'white', attack = 0.005, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = buf === 'white' ? this.white : this.brown;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.bus());
    s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  tone({ freq = 220, f1 = null, dur = 0.2, type = 'sine', gain = 0.3, delay = 0, attack = 0.005 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.bus()); o.start(t); o.stop(t + dur + 0.05);
  }

  step(surface) {
    if (surface === 'wood') { this.tone({ freq: 110 + Math.random() * 30, f1: 70, dur: 0.09, gain: 0.25 }); this.burst({ dur: 0.05, f0: 1800, q: 2, gain: 0.08 }); }
    else if (surface === 'sand') this.burst({ dur: 0.12, f0: 2500, q: 0.6, gain: 0.07 });
    else if (surface === 'wade') this.burst({ dur: 0.22, type: 'lowpass', f0: 1600, f1: 400, gain: 0.18 });
    else this.burst({ dur: 0.4, type: 'lowpass', f0: 900, f1: 250, gain: 0.12, buf: 'brown' });
  }
  splash(size = 1) { this.burst({ dur: 0.5 + size * 0.3, type: 'lowpass', f0: 3000, f1: 300, gain: 0.25 + size * 0.15, attack: 0.01 }); }
  creak() {
    if (!this.ctx) return;
    const f = 70 + Math.random() * 60;
    this.tone({ freq: f, f1: f * (0.7 + Math.random() * 0.6), dur: 0.5 + Math.random() * 0.6, type: 'sawtooth', gain: 0.03, attack: 0.15 });
  }
  knock() { this.tone({ freq: 190, f1: 120, dur: 0.12, gain: 0.35 }); this.burst({ dur: 0.04, f0: 3000, q: 1, gain: 0.15 }); }
  scoop() { for (let i = 0; i < 4; i++) this.tone({ freq: 300 + Math.random() * 300, f1: 600 + Math.random() * 400, dur: 0.07, gain: 0.08, delay: i * 0.07 }); this.burst({ dur: 0.35, type: 'lowpass', f0: 1200, f1: 300, gain: 0.15 }); }
  throwWater() { this.burst({ dur: 0.7, type: 'bandpass', f0: 600, f1: 2500, q: 0.6, gain: 0.25, attack: 0.05 }); }
  sail() { this.burst({ dur: 0.5, type: 'highpass', f0: 600, gain: 0.08, attack: 0.08 }); }
  tick() { this.burst({ dur: 0.025, f0: 2200, q: 4, gain: 0.08 }); }
  chain() { for (let i = 0; i < 6; i++) this.burst({ dur: 0.04, f0: 3500 + Math.random() * 1500, q: 8, gain: 0.07, delay: i * 0.05 }); }
  crash(p = 1) {
    this.tone({ freq: 70, f1: 35, dur: 0.8, gain: 0.6 });
    this.burst({ dur: 0.6, type: 'lowpass', f0: 2500, f1: 200, gain: 0.5 * Math.min(1.5, p / 3) + 0.2, buf: 'brown' });
    for (let i = 0; i < 5; i++) this.burst({ dur: 0.08, f0: 900 + Math.random() * 1200, q: 3, gain: 0.15, delay: 0.05 + i * 0.06 });
  }
  pickup() { this.tone({ freq: 520, dur: 0.08, gain: 0.12 }); this.tone({ freq: 780, dur: 0.1, gain: 0.1, delay: 0.06 }); }
  drop() { this.tone({ freq: 330, f1: 200, dur: 0.12, gain: 0.12 }); }
  fixDone() { [523, 659, 784].forEach((f, i) => this.tone({ freq: f, dur: 0.18, gain: 0.12, delay: i * 0.08, type: 'triangle' })); }
  bell() { [880, 880 * 1.5].forEach((f, i) => this.tone({ freq: f, dur: 1.5, gain: 0.1, delay: i * 0.02, type: 'sine' })); }
  sinkJingle() { [392, 349, 311, 262].forEach((f, i) => this.tone({ freq: f, dur: 0.45, gain: 0.14, delay: i * 0.3, type: 'triangle' })); }

  // --- dövüş ---
  swoosh(p = 1) { this.burst({ dur: 0.22 * p, type: 'bandpass', f0: 500, f1: 2600, q: 1.2, gain: 0.22 * p, attack: 0.04 }); }
  charge() { this.tone({ freq: 180, f1: 360, dur: 0.35, type: 'triangle', gain: 0.06, attack: 0.1 }); }
  draw() { this.burst({ dur: 0.25, type: 'bandpass', f0: 3000, f1: 6000, q: 6, gain: 0.07, attack: 0.03 }); }
  hitBone(h) { for (let i = 0; i < (h ? 6 : 4); i++) this.burst({ dur: 0.04, f0: 1600 + Math.random() * 2000, q: 6, gain: 0.25, delay: i * 0.025 }); this.tone({ freq: 140, f1: 80, dur: 0.12, gain: h ? 0.45 : 0.3 }); }
  hitFlesh(h) { this.tone({ freq: 110, f1: 55, dur: 0.18, gain: h ? 0.6 : 0.4 }); this.burst({ dur: 0.15, type: 'lowpass', f0: 1800, f1: 300, gain: 0.3 }); }
  gunshot(v = 1) { this.tone({ freq: 90, f1: 30, dur: 0.5, gain: 0.7 * v }); this.burst({ dur: 0.35, type: 'lowpass', f0: 6000, f1: 400, gain: 0.8 * v, attack: 0.002 }); this.burst({ dur: 1.2, type: 'lowpass', f0: 700, f1: 150, gain: 0.2 * v, buf: 'brown', delay: 0.05 }); }
  reloadClick() { this.burst({ dur: 0.03, f0: 3500, q: 8, gain: 0.15 }); this.burst({ dur: 0.04, f0: 2200, q: 8, gain: 0.15, delay: 0.12 }); }
  dryClick() { this.burst({ dur: 0.03, f0: 2800, q: 10, gain: 0.12 }); }
  clang() { [880, 1320, 1975].forEach((f, i) => this.tone({ freq: f * (0.98 + Math.random() * 0.04), dur: 0.5, type: 'triangle', gain: 0.12 / (i + 1) })); this.burst({ dur: 0.08, f0: 4000, q: 2, gain: 0.2 }); }
  parry() { this.clang(); [1568, 2093].forEach((f, i) => this.tone({ freq: f, dur: 0.7, type: 'sine', gain: 0.1, delay: 0.05 + i * 0.06 })); }
  hurt() { this.tone({ freq: 160, f1: 70, dur: 0.25, type: 'sawtooth', gain: 0.12 }); this.tone({ freq: 70, f1: 40, dur: 0.3, gain: 0.5 }); }
  enemyDie(fx) { if (fx === 'bone') for (let i = 0; i < 10; i++) this.burst({ dur: 0.05, f0: 1200 + Math.random() * 2500, q: 5, gain: 0.18, delay: i * 0.04 + Math.random() * 0.02 }); else this.tone({ freq: 200, f1: 60, dur: 0.6, type: 'sawtooth', gain: 0.1 }); }
  coin() { [1318, 1760].forEach((f, i) => this.tone({ freq: f, dur: 0.15, gain: 0.12, delay: i * 0.07, type: 'triangle' })); }
  eat() { for (let i = 0; i < 3; i++) this.burst({ dur: 0.08, f0: 900, q: 1, gain: 0.2, delay: i * 0.12 }); }
  growl(fx) { if (fx === 'bone') this.burst({ dur: 0.25, f0: 2500, q: 4, gain: 0.05 }); else this.tone({ freq: 90, f1: 70, dur: 0.3, type: 'sawtooth', gain: 0.06, attack: 0.05 }); }
  dodge() { this.burst({ dur: 0.25, type: 'bandpass', f0: 1800, f1: 600, q: 0.8, gain: 0.18, attack: 0.02 }); this.step('sand'); }
  glint(red) { this.tone({ freq: red ? 520 : 1760, f1: red ? 380 : 2400, dur: 0.18, type: red ? 'sawtooth' : 'triangle', gain: red ? 0.12 : 0.08 }); }
  taunt(fx) { if (fx === 'bone') for (let i = 0; i < 8; i++) this.burst({ dur: 0.03, f0: 2500 + Math.random() * 1500, q: 6, gain: 0.08, delay: i * 0.06 }); else this.tone({ freq: 140, f1: 220, dur: 0.4, type: 'sawtooth', gain: 0.07 }); }
  slam() { this.tone({ freq: 60, f1: 25, dur: 0.9, gain: 0.8 }); this.burst({ dur: 0.7, type: 'lowpass', f0: 1500, f1: 120, gain: 0.6, buf: 'brown' }); }
  poof() { this.burst({ dur: 0.35, type: 'lowpass', f0: 2500, f1: 300, gain: 0.25 }); }
  thud() { this.tone({ freq: 90, f1: 45, dur: 0.25, gain: 0.45 }); }
  dig() { this.burst({ dur: 0.18, type: 'bandpass', f0: 1400, f1: 500, q: 0.7, gain: 0.2 }); this.burst({ dur: 0.08, type: 'lowpass', f0: 600, gain: 0.15, buf: 'brown', delay: 0.05 }); }
  heavy() { this.tone({ freq: 95, f1: 70, dur: 0.25, gain: 0.3 }); }
  sell() { for (let i = 0; i < 7; i++) this.tone({ freq: 1200 + Math.random() * 900, dur: 0.12, gain: 0.08, delay: i * 0.06, type: 'triangle' }); }
  mako() { this.tone({ freq: 110, f1: 80, dur: 0.35, type: 'sawtooth', gain: 0.08, attack: 0.04 }); this.tone({ freq: 160, f1: 120, dur: 0.25, type: 'sawtooth', gain: 0.06, delay: 0.25 }); }
  // deniz savaşı
  cannon(v = 1) {
    this.tone({ freq: 70, f1: 32, dur: 0.9, type: 'sine', gain: 0.7 * v });
    this.burst({ dur: 1.4, type: 'lowpass', f0: 1400, f1: 120, gain: 0.75 * v, buf: 'brown', attack: 0.003 });
    this.burst({ dur: 0.18, f0: 2500, q: 0.6, gain: 0.35 * v });
  }
  woodHit(v = 1) {
    this.tone({ freq: 130, f1: 55, dur: 0.35, type: 'triangle', gain: 0.45 * v });
    this.burst({ dur: 0.5, f0: 900, f1: 300, q: 1.2, gain: 0.5 * v });
    for (let i = 0; i < 4; i++) this.burst({ dur: 0.06, f0: 2200 + Math.random() * 1500, q: 3, gain: 0.15 * v, delay: 0.05 + i * 0.07 });
  }
  horn() {
    this.tone({ freq: 196, dur: 0.9, type: 'sawtooth', gain: 0.12, attack: 0.08 });
    this.tone({ freq: 147, dur: 1.3, type: 'sawtooth', gain: 0.12, attack: 0.08, delay: 0.75 });
  }
  gulp() { for (let i = 0; i < 3; i++) this.burst({ dur: 0.14, type: 'lowpass', f0: 700, f1: 250, gain: 0.3, delay: i * 0.22, buf: 'brown' }); }
  hic() { this.tone({ freq: 520, f1: 900, dur: 0.12, type: 'triangle', gain: 0.25 }); }
  cardFlip() { this.burst({ dur: 0.07, f0: 3000, q: 1.5, gain: 0.18 }); }
  chips() { for (let i = 0; i < 4; i++) this.tone({ freq: 1800 + Math.random() * 900, dur: 0.05, type: 'triangle', gain: 0.08, delay: i * 0.04 }); }
  rise() { this.burst({ dur: 0.8, type: 'lowpass', f0: 900, f1: 200, gain: 0.25, buf: 'brown', attack: 0.1 }); }

  update(dt, s) {
    if (!this.ctx) return;
    this.set(this.wind, 0.05 + s.wind * 0.18 + s.height * 0.004, 0.4);
    this.set(this.rush, Math.min(0.55, Math.abs(s.speed) * 0.06), 0.3);
    this.set(this.leak, s.leak, 0.2);
    this.ocean.filter.frequency.setTargetAtTime(s.underwater ? 220 : 520, this.ctx.currentTime, 0.1);
    this.creakT -= dt * (0.6 + Math.abs(s.roll) * 8);
    if (this.creakT < 0 && s.onShip) { this.creakT = 1.5 + Math.random() * 3; this.creak(); }
  }
}
