// Einfacher Klavierklang mit Web Audio (zum Anhören und für die Computertastatur).

export class Klang {
  constructor() {
    this.ctx = null;
    this.aktiv = new Set();
  }

  bereit() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.kompressor = this.ctx.createDynamicsCompressor();
      this.kompressor.threshold.value = -18;
      this.kompressor.ratio.value = 4;
      this.haupt = this.ctx.createGain();
      this.haupt.gain.value = 0.8;
      this.haupt.connect(this.kompressor).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  spiele(midi, dauer = 0.6, vel = 90) {
    const ctx = this.bereit();
    const t0 = ctx.currentTime + 0.005;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const laut = 0.16 * Math.pow(vel / 127, 1.4) + 0.02;
    const abkling = Math.max(0.5, Math.min(4.5, 4.5 - (midi - 40) * 0.07));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(laut, t0 + 0.004);
    g.gain.setTargetAtTime(0, t0 + 0.004, abkling / 3.5);
    const ende = t0 + Math.max(0.15, dauer);
    g.gain.setTargetAtTime(0, ende, 0.09);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(9000, f * 9), t0);
    filter.frequency.setTargetAtTime(Math.min(4000, f * 3), t0, 0.4);
    filter.connect(g).connect(this.haupt);
    const teile = [[1, 1, 'triangle'], [2.002, 0.35, 'sine'], [3.006, 0.12, 'sine']];
    const stopp = ende + 0.6;
    for (const [mult, amp, typ] of teile) {
      const o = ctx.createOscillator();
      o.type = typ;
      o.frequency.value = f * mult;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og).connect(filter);
      o.start(t0);
      o.stop(stopp);
    }
  }
}
