import { BASE_FREQ, PENTATONIC, COMBO_MAX_INDEX, SFX_PER_FRAME } from './config.js';

const FLOOR = 0.001; // exponentialRamp 목표값은 0이 될 수 없다

// 콤보 인덱스(0부터) → C4 기준 메이저 5음계 주파수. 인덱스 10에서 C6(1046.52 Hz)로 클램프.
export function comboFreq(index) {
  const k = Math.max(0, Math.min(index, COMBO_MAX_INDEX));
  const semi = 12 * Math.floor(k / PENTATONIC.length) + PENTATONIC[k % PENTATONIC.length];
  return BASE_FREQ * Math.pow(2, semi / 12);
}

// Web Audio 절차적 사운드. 첫 사용자 제스처에서 unlock()으로 생성·재개한다.
export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.budget = SFX_PER_FRAME;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      comp.connect(ctx.destination);
      const master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(comp);
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.master = master;
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  beginFrame() {
    this.budget = SFX_PER_FRAME;
  }

  take() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running' || this.budget <= 0) return false;
    this.budget--;
    return true;
  }

  tone(type, f0, f1, dur, vol, delay = 0) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noiseBurst(dur, vol, cutoff) {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoff, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(FLOOR, t + dur);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  fire() {
    if (this.take()) this.tone('square', 560, 180, 0.12, 0.12);
  }

  click() {
    if (this.take()) this.tone('triangle', 1500, 900, 0.045, 0.08);
  }

  explode(comboIndex, big) {
    if (!this.take()) return;
    const f = comboFreq(comboIndex);
    this.tone('sine', f, f, 0.32, 0.22);
    this.tone('triangle', f * 0.5, f * 0.25, 0.25, 0.18);
    this.noiseBurst(big ? 0.5 : 0.28, big ? 0.45 : 0.3, big ? 2600 : 1800);
  }

  pulse() {
    if (this.take()) this.tone('sine', 110, 520, 0.7, 0.2);
  }

  full() {
    if (!this.take()) return;
    this.tone('square', comboFreq(5), comboFreq(5), 0.09, 0.08);
    this.tone('square', comboFreq(7), comboFreq(7), 0.14, 0.08, 0.08);
  }

  clear() {
    if (!this.take()) return;
    [0, 2, 4, 5].forEach((k, i) => this.tone('triangle', comboFreq(k + 3), comboFreq(k + 3), 0.25, 0.15, i * 0.09));
  }

  fail() {
    if (this.take()) this.tone('sawtooth', 220, 90, 0.5, 0.12);
  }
}
