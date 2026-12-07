// FENIX FIGHT 3D — audio sintetizado (sin archivos externos)
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.muted = false;
    this.started = false;
    this.step = 0;
    this.timer = null;
    this.noiseBuffers = new Map();
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.16;
    this.musicGain.connect(this.master);
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02);
  }
  noiseBuffer(dur = 0.3) {
    const n = Math.floor(this.ctx.sampleRate * dur);
    const key = `${this.ctx.sampleRate}:${n}`;
    if (this.noiseBuffers.has(key)) return this.noiseBuffers.get(key);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    this.noiseBuffers.set(key, buf);
    return buf;
  }
  env(gain, t0, a, d, peak) {
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }
  tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    this.env(g, t0, 0.005, dur, vol);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  noise(dur, vol = 0.3, filter = 1200, type = 'lowpass', delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(Math.max(0.05, dur));
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = filter;
    const g = this.ctx.createGain(); this.env(g, t0, 0.003, dur, vol);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }
  ui() { this.tone(660, 0.06, 'square', 0.10, 120); }
  move() { this.tone(420, 0.04, 'square', 0.06); }
  select() { this.tone(520, 0.09, 'square', 0.14); this.tone(780, 0.12, 'square', 0.12, 0, 0.06); }
  back() { this.tone(380, 0.09, 'square', 0.1, -120); }
  hit(power = 1) {
    this.noise(0.09 + 0.05 * power, 0.35 + 0.2 * power, 900 + 400 * power);
    this.tone(120 - power * 20, 0.12 + 0.06 * power, 'sine', 0.4, -60);
    if (power > 1.3) { this.tone(70, 0.3, 'triangle', 0.4, -30); this.noise(0.25, 0.25, 400); }
  }
  whoosh() { this.noise(0.16, 0.16, 2600, 'bandpass'); }
  block() { this.tone(880, 0.08, 'square', 0.14, -200); this.noise(0.08, 0.18, 3200, 'highpass'); }
  jump() { this.tone(320, 0.16, 'sine', 0.14, 260); }
  land() { this.noise(0.12, 0.2, 300); }
  special() { this.tone(300, 0.25, 'sawtooth', 0.16, 500); this.noise(0.3, 0.2, 1800, 'bandpass'); }
  ultimate() {
    this.tone(90, 1.2, 'sawtooth', 0.22, 300);
    this.tone(220, 0.9, 'square', 0.1, 440, 0.1);
    this.noise(1.0, 0.25, 500);
  }
  ko() { this.tone(140, 0.9, 'sine', 0.5, -100); this.noise(0.7, 0.4, 500); this.tone(60, 1.2, 'triangle', 0.4, -20, 0.05); }
  round() { this.tone(440, 0.12, 'square', 0.16); this.tone(660, 0.16, 'square', 0.16, 0, 0.14); this.tone(880, 0.22, 'square', 0.18, 0, 0.3); }
  victory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => this.tone(n, 0.22, 'square', 0.14, 0, i * 0.12));
  }
  startMusic() {
    if (!this.ctx || this.started) return;
    this.started = true;
    this.step = 0;
    const bpm = 132, spb = 60 / bpm / 2;
    const bass = [55, 55, 82.4, 55, 65.4, 65.4, 98, 82.4];
    const arp = [440, 523, 659, 523, 392, 523, 587, 659];
    // Look-ahead scheduler: audio nodes are started on the AudioContext clock,
    // not at the mercy of a delayed animation-frame or a throttled interval.
    this.musicNextTime = this.ctx.currentTime + 0.06;
    this.timer = setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      const horizon = this.ctx.currentTime + 0.12;
      while (this.musicNextTime < horizon) {
        const step = this.step++ % 8;
        const delay = Math.max(0, this.musicNextTime - this.ctx.currentTime);
        if (step % 2 === 0) this.tone(70, 0.14, 'sine', 0.5, -30, delay);
        if (step % 2 === 1) this.noise(0.05, 0.06, 7000, 'highpass', delay);
        this.tone(bass[step], spb * 0.9, 'sawtooth', 0.14, 0, delay);
        if (step % 2 === 0) this.tone(arp[step], spb * 1.4, 'square', 0.045, 0, delay);
        if (step === 0 || step === 4) this.noise(0.12, 0.12, 1800, 'bandpass', delay);
        this.musicNextTime += spb;
      }
    }, 40);
  }
  stopMusic() { if (this.timer) clearInterval(this.timer); this.timer = null; this.started = false; }
}
