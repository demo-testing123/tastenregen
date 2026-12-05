// Aufnahme für die Fehlersuche: das rohe Mikrofonsignal und dazu, was die
// Erkennung daraus gemacht hat (erkannt, verworfen und warum, welcher Ton dran war).
// Alles bleibt auf dem Gerät, bis man die Datei selbst speichert oder teilt.
// Format: WAV (16 Bit, mono) mit einem zusätzlichen Abschnitt „tsrg“ (JSON) –
// jeder Player spielt sie ab, Tastenregen kann sie wieder einlesen.

export const MAX_SEK = 60;

export class Aufnahme {
  constructor(ctx, quelle, startZeit, { maxSek = MAX_SEK, voll = null } = {}) {
    this.sr = ctx.sampleRate;
    this.max = Math.round(maxSek * this.sr);
    this.teile = [];
    this.laenge = 0;
    this.log = [];
    this.startZeit = startZeit;
    this.voll = voll;
    // ScriptProcessor ist alt, läuft aber überall (auch ohne eigene Worklet-Datei)
    this.proc = ctx.createScriptProcessor(4096, 1, 1);
    this.proc.onaudioprocess = (ev) => {
      if (this.laenge >= this.max) return;
      const d = ev.inputBuffer.getChannelData(0);
      const rest = this.max - this.laenge;
      this.teile.push(d.length > rest ? d.slice(0, rest) : new Float32Array(d));
      this.laenge += Math.min(d.length, rest);
      if (this.laenge >= this.max && this.voll) { const f = this.voll; this.voll = null; f(); }
    };
    // Ohne Weg zum Ausgang läuft der Prozessor in Chrome nicht – also stumm anschließen
    this.stumm = ctx.createGain();
    this.stumm.gain.value = 0;
    quelle.connect(this.proc);
    this.proc.connect(this.stumm);
    this.stumm.connect(ctx.destination);
    this.quelle = quelle;
  }

  get sekunden() { return this.laenge / this.sr; }

  notiere(eintrag) {
    if (this.log.length < 30000) this.log.push(eintrag);
  }

  stoppe() {
    try { this.quelle.disconnect(this.proc); } catch { /* schon getrennt */ }
    this.proc.disconnect();
    this.stumm.disconnect();
    this.proc.onaudioprocess = null;
  }

  /** WAV-Datei als Blob, mit Protokoll und Angaben (meta). */
  blob(meta) {
    const samples = new Float32Array(this.laenge);
    let o = 0;
    for (const t of this.teile) { samples.set(t, o); o += t.length; }
    return new Blob([schreibeWav(samples, this.sr, JSON.stringify({ meta: { ...meta, startZeit: this.startZeit }, log: this.log }))], { type: 'audio/wav' });
  }
}

export function schreibeWav(samples, sr, json) {
  const n = samples.length;
  const j = new TextEncoder().encode(json);
  const jPad = j.length + (j.length % 2);
  const groesse = 44 + n * 2 + 8 + jPad;
  const puffer = new ArrayBuffer(groesse);
  const v = new DataView(puffer);
  const text = (pos, s) => { for (let i = 0; i < s.length; i++) v.setUint8(pos + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, groesse - 8, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), true);
  const p = 44 + n * 2;
  text(p, 'tsrg'); v.setUint32(p + 4, j.length, true);
  new Uint8Array(puffer, p + 8, j.length).set(j);
  return puffer;
}

/** Liest eine Tastenregen-Aufnahme (oder ein beliebiges 16-Bit-WAV): { samples, sr, daten }. */
export function leseWav(puffer) {
  const v = new DataView(puffer);
  const text = (pos, l) => String.fromCharCode(...new Uint8Array(puffer, pos, l));
  if (text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE') throw new Error('Keine WAV-Datei');
  let pos = 12, sr = 48000, kanaele = 1, bits = 16, samples = null, daten = null;
  while (pos + 8 <= puffer.byteLength) {
    const id = text(pos, 4), l = v.getUint32(pos + 4, true), d = pos + 8;
    if (id === 'fmt ') { kanaele = v.getUint16(d + 2, true); sr = v.getUint32(d + 4, true); bits = v.getUint16(d + 14, true); }
    else if (id === 'data' && bits === 16) {
      const n = Math.floor(l / 2 / kanaele);
      samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = v.getInt16(d + i * 2 * kanaele, true) / 32768;
    } else if (id === 'tsrg') daten = JSON.parse(new TextDecoder().decode(new Uint8Array(puffer, d, l)));
    pos = d + l + (l % 2);
  }
  return { samples, sr, daten };
}
