// Künstlicher Klavierklang für die Prüfseite: Obertöne mit Streckung,
// Schwebung zweier Saiten, Abklingen, Hammergeräusch, etwas Raum und Rauschen.

export function zufall(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Einen Klavierton in `out` hineinmischen (ab no.t Sekunden). */
export function klavierNote(out, sr, no, rnd, pegel = 0.2) {
  const n = out.length;
  const f0 = 440 * Math.pow(2, (no.midi - 69) / 12);
  const B = 1.5e-4 * Math.pow(2, ((no.midi - 60) / 12) * 0.7);
  const vel = (no.vel ?? 90) / 127;
  const start = Math.round(no.t * sr);
  if (start >= n || start < 0) return;
  const grund = no.midi < 45 ? 0.3 : no.midi < 57 ? 0.65 : 1;
  const H = Math.min(14, Math.floor(7000 / f0));
  const dSamples = Math.round(no.d * sr);
  for (let h = 1; h <= H; h++) {
    const fh = h * f0 * Math.sqrt(1 + B * h * h);
    if (fh > sr / 2 - 500) break;
    const a = (vel * pegel * (h === 1 ? grund : 1) / Math.pow(h, 1.15)) * (0.7 + 0.6 * rnd());
    const k = (0.7 + 0.22 * h) * Math.pow(2, (no.midi - 60) / 24);
    const delta = 0.12 * h * (0.5 + rnd());
    const ph1 = rnd() * 2 * Math.PI;
    const ph2 = rnd() * 2 * Math.PI;
    const w1 = (2 * Math.PI * fh) / sr;
    const w2 = (2 * Math.PI * (fh + delta)) / sr;
    const abkl = Math.exp(-k / sr);
    const loslass = Math.exp(-1 / (0.07 * sr));
    const anschlag = Math.round(0.003 * sr);
    let env = 1;
    for (let i = 0; start + i < n; i++) {
      env *= i < dSamples ? abkl : abkl * loslass;
      if (i > dSamples && env < 1e-5) break;
      const e = i < anschlag ? env * (i / anschlag) : env;
      out[start + i] += (a * e * (Math.cos(w1 * i + ph1) + 0.6 * Math.cos(w2 * i + ph2))) / 1.6;
    }
  }
  // Hammergeräusch
  const hl = Math.round(0.012 * sr);
  for (let i = 0; i < hl && start + i < n; i++) out[start + i] += vel * pegel * 0.12 * (rnd() * 2 - 1) * Math.exp(-i / (0.002 * sr));
}

export function klavier(sr, noten, gesamt, { rauschen = 0.0005, raum = true, seed = 7, pegel = 0.2, brumm = 0 } = {}) {
  const n = Math.ceil(gesamt * sr);
  const out = new Float32Array(n);
  const rnd = zufall(seed);
  for (const no of noten) klavierNote(out, sr, no, rnd, pegel);
  if (raum) {
    // drei gedämpfte Rückkopplungen ergeben einen kurzen Nachhall
    const roh = out.slice();
    for (const [sek, g] of [[0.0297, 0.42], [0.0371, 0.38], [0.0411, 0.35]]) {
      const D = Math.round(sek * sr);
      const y = new Float32Array(n);
      for (let i = 0; i < n; i++) y[i] = roh[i] + (i >= D ? g * y[i - D] : 0);
      for (let i = 0; i < n; i++) out[i] += 0.25 * (y[i] - roh[i]);
    }
  }
  for (let i = 0; i < n; i++) {
    out[i] += rauschen * (rnd() * 2 - 1);
    if (brumm) out[i] += brumm * Math.sin((2 * Math.PI * 50 * i) / sr);
  }
  return out;
}

/** Lässt den Hörer wie im Browser alle `hop` Sekunden auf die letzten Abtastwerte schauen. */
export function hoereAb(hoerer, audio, sr, { hop = 0.025 } = {}) {
  const N = hoerer.fenster;
  const buf = new Float32Array(N);
  const ereignisse = [];
  for (let t = hop; t * sr <= audio.length; t += hop) {
    const ende = Math.round(t * sr);
    const anfang = ende - N;
    if (anfang >= 0) buf.set(audio.subarray(anfang, ende));
    else { buf.fill(0, 0, -anfang); buf.set(audio.subarray(0, ende), -anfang); }
    for (const e of hoerer.verarbeite(buf, t)) ereignisse.push(e);
  }
  return ereignisse;
}

/** Vergleicht gespielte Noten mit erkannten Anschlägen. */
export function vergleiche(noten, ereignisse, { maxLatenz = 0.3 } = {}) {
  const frei = ereignisse.map((e) => ({ ...e, benutzt: false }));
  const verpasst = [];
  const latenzen = [];
  for (const n of [...noten].sort((a, b) => a.t - b.t)) {
    const e = frei.find((x) => !x.benutzt && x.midi === n.midi && x.t >= n.t - 0.01 && x.t <= n.t + maxLatenz);
    if (e) { e.benutzt = true; latenzen.push(e.t - n.t); } else verpasst.push(n);
  }
  const extra = frei.filter((x) => !x.benutzt);
  // Extra-Anschläge auf einer Taste, die gerade erst gespielt wurde = falsche Wiederholung
  const doppelt = extra.filter((x) => !x.oberton && noten.some((n) => n.midi === x.midi && x.t > n.t && x.t < n.t + n.d + 0.3));
  // Was das Spiel trotzdem als Fehler zählen würde: nicht durch Obertöne klingender Noten erklärbar
  const VERWANDT = [0, 7, 12, 16, 19, 22, 24, 26, 28, 31, 34, 36, -12, -19, -24, -28, -31];
  const unerklaert = extra.filter((x) => !x.oberton && x.deutlich !== false && !noten.some((n) =>
    n.t <= x.t + 0.05 && n.t + Math.min(n.d, 3) >= x.t - 0.4 &&
    (VERWANDT.includes(x.midi - n.midi) || (n.midi < 55 && Math.abs(x.midi - n.midi) <= 2))));
  return {
    treffer: latenzen.length,
    verpasst,
    extra,
    // nur, was das Spiel als falschen Ton werten könnte: kein Oberton und deutlich hörbar
    extraEcht: extra.filter((x) => !x.oberton && x.deutlich !== false),
    extraLeise: extra.filter((x) => !x.oberton && x.deutlich === false),
    unerklaert,
    doppelt,
    latenzMittel: latenzen.length ? latenzen.reduce((a, b) => a + b, 0) / latenzen.length : NaN,
    latenzMax: latenzen.length ? Math.max(...latenzen) : NaN,
  };
}
