// Künstlicher Klavierklang für die Prüfseite: Obertöne mit Streckung,
// Schwebung zweier Saiten, Abklingen, Hammergeräusch, etwas Raum und Rauschen.

export function zufall(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Obertöne eines echten Klaviers: Der 2. bis 4. Teilton ist fast so laut wie
 * der Grundton (bei tiefen Tönen sogar lauter). Das Handymikrofon schneidet
 * unter etwa 150 Hz ab. Damit entstehen viel leichter „Geistertöne“.
 */
function echtAmplitude(h, f, midi, rnd) {
  const profil = [1, 0.95, 0.7, 0.5, 0.4, 0.3, 0.25, 0.2];
  let a = h <= profil.length ? profil[h - 1] : 0.2 * Math.pow(profil.length / h, 1.2);
  if (h === 1 && midi < 48) a *= 0.5;
  const hp = (f / 150) ** 2;
  a *= hp / Math.sqrt(1 + hp * hp); // Hochpass 2. Ordnung (Handymikrofon)
  return a * Math.pow(10, (rnd() * 8 - 4) / 20);
}

/** Einen Klavierton in `out` hineinmischen (ab no.t Sekunden). */
// hammer: Stärke des Anschlagsgeräuschs (0 = keins, wie bei manchem Digitalpiano), anschlagMs: Einschwingzeit
export function klavierNote(out, sr, no, rnd, pegel = 0.2, { echt = false, hammer = 1, anschlagMs = 3 } = {}) {
  const n = out.length;
  const f0 = 440 * Math.pow(2, (no.midi - 69) / 12);
  const B = 1.5e-4 * Math.pow(2, ((no.midi - 60) / 12) * 0.7);
  const vel = (no.vel ?? 90) / 127;
  const start = Math.round(no.t * sr);
  if (start >= n || start < 0) return;
  const grund = no.midi < 45 ? 0.3 : no.midi < 57 ? 0.65 : 1;
  const H = Math.min(echt ? 20 : 14, Math.floor(7000 / f0));
  const dSamples = Math.round(no.d * sr);
  for (let h = 1; h <= H; h++) {
    const fh = h * f0 * Math.sqrt(1 + B * h * h);
    if (fh > sr / 2 - 500) break;
    const a = echt
      ? vel * pegel * echtAmplitude(h, fh, no.midi, rnd)
      : (vel * pegel * (h === 1 ? grund : 1) / Math.pow(h, 1.15)) * (0.7 + 0.6 * rnd());
    // Abklingen: Echte Diskantsaiten verklingen viel schneller (C7 ≈ 40 dB/s, C8 ≈ 75 dB/s)
    const k = echt ? (0.6 + 0.2 * h) * Math.pow(2, (no.midi - 60) / 14) : (0.7 + 0.22 * h) * Math.pow(2, (no.midi - 60) / 24);
    const delta = 0.12 * h * (0.5 + rnd());
    const ph1 = rnd() * 2 * Math.PI;
    const ph2 = rnd() * 2 * Math.PI;
    const w1 = (2 * Math.PI * fh) / sr;
    const w2 = (2 * Math.PI * (fh + delta)) / sr;
    const abkl = Math.exp(-k / sr);
    const loslass = Math.exp(-1 / (0.07 * sr));
    const anschlag = Math.max(1, Math.round((anschlagMs / 1000) * sr));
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
  if (hammer > 0) for (let i = 0; i < hl && start + i < n; i++) out[start + i] += hammer * vel * pegel * 0.12 * (rnd() * 2 - 1) * Math.exp(-i / (0.002 * sr));
}

export function klavier(sr, noten, gesamt, { rauschen = 0.0005, raum = true, seed = 7, pegel = 0.2, brumm = 0, echt = false, hammer = 1, anschlagMs = 3 } = {}) {
  const n = Math.ceil(gesamt * sr);
  const out = new Float32Array(n);
  const rnd = zufall(seed);
  for (const no of noten) klavierNote(out, sr, no, rnd, pegel, { echt, hammer, anschlagMs });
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

/**
 * Automatische Pegelregelung wie in vielen Handys: wird es leise, dreht sie
 * bis zu +30 dB auf, bei lauten Stellen schnell zurück. Dadurch „pumpen“
 * ausklingende Töne und Raumrauschen. Hochregeln geht mit höchstens 10 dB/s
 * (Chromes Regelung: 3 dB/s) – schneller würde jede Aufnahme hörbar pumpen.
 */
export class Pegelregelung {
  constructor(sr, { ziel = 0.1, maxDb = 30, minDb = -26, runterDbProS = 200, hochDbProS = 10 } = {}) {
    this.sr = sr;
    this.ziel = ziel;
    this.maxDb = maxDb;
    this.minDb = minDb;
    this.runter = runterDbProS;
    this.hoch = hochDbProS;
    this.block = Math.round(sr * 0.01);
    this.db = 0;
    this.verst = 1;
  }
  /** ein[von..bis) → aus[von..bis), blockweise, ursächlich (nur Vergangenheit). */
  verarbeite(ein, aus, von, bis) {
    const B = this.block;
    for (let a = von; a < bis; a += B) {
      const e = Math.min(bis, a + B);
      let q = 0;
      for (let i = a; i < e; i++) q += ein[i] * ein[i];
      const rms = Math.sqrt(q / Math.max(1, e - a));
      const sollDb = Math.max(this.minDb, Math.min(this.maxDb, 20 * Math.log10(this.ziel / (rms + 1e-6))));
      const schritt = (e - a) / this.sr;
      this.db = sollDb < this.db ? Math.max(sollDb, this.db - this.runter * schritt) : Math.min(sollDb, this.db + this.hoch * schritt);
      const neu = Math.pow(10, this.db / 20);
      for (let i = a; i < e; i++) {
        const g = this.verst + ((neu - this.verst) * (i - a)) / (e - a);
        aus[i] = Math.max(-1, Math.min(1, ein[i] * g));
      }
      this.verst = neu;
    }
  }
}

export function mitPegelregelung(audio, sr, opt) {
  const aus = new Float32Array(audio.length);
  new Pegelregelung(sr, opt).verarbeite(audio, aus, 0, audio.length);
  return aus;
}

/** Zu nah am Klavier: Das Handymikrofon übersteuert und schneidet ab. */
export function uebersteuert(audio, faktor = 10) {
  const aus = new Float32Array(audio.length);
  for (let i = 0; i < audio.length; i++) aus[i] = Math.max(-1, Math.min(1, audio[i] * faktor));
  return aus;
}

/**
 * Sprechstimme: Silben mit gleitender Tonhöhe und Vokal-Formanten.
 * flach: Tonhöhe fast gerade (betonte Vokale), harte Konsonanten (p, t, k)
 * davor und ein schneller Einsatz – das ist für die Erkennung am schwersten.
 */
export function stimme(sr, gesamt, { seed = 11, pegel = 0.15, f0 = 140, flach = false, protokoll = null } = {}) {
  const n = Math.ceil(gesamt * sr);
  const out = new Float32Array(n);
  const rnd = zufall(seed);
  let t = 0.3;
  while (t < gesamt - 0.5) {
    const dauer = 0.15 + rnd() * 0.3;
    const start = Math.round(t * sr), laenge = Math.round(dauer * sr);
    const fA = f0 * (0.8 + rnd() * 0.5), fE = fA * (flach ? 0.985 + rnd() * 0.03 : 0.85 + rnd() * 0.35);
    const F1 = 400 + rnd() * 500, F2 = 1000 + rnd() * 1300;
    if (protokoll) protokoll.push({ t, dauer, fA, fE });
    if (flach && rnd() < 0.6) {
      // Verschlusslaut: kurzer Knall aus Rauschen direkt vor dem Vokal
      const a = pegel * (0.3 + 0.4 * rnd());
      for (let i = 0; i < sr * 0.015 && start + i < n; i++) out[start + i] += a * (rnd() * 2 - 1) * Math.exp(-i / (0.004 * sr));
    }
    let phase = 0;
    for (let i = 0; i < laenge && start + i < n; i++) {
      const p = i / laenge;
      const f = fA + (fE - fA) * p + (flach ? fA * 0.004 * Math.sin(2 * Math.PI * 4 * i / sr) : 0);
      phase += (2 * Math.PI * f) / sr;
      const huelle = flach ? Math.min(1, p * dauer / 0.015) * Math.min(1, (1 - p) * dauer / 0.04) : Math.sin(Math.PI * p) ** 0.6;
      let s = 0;
      for (let h = 1; h * f < 4000; h++) {
        const fh = h * f;
        const form = Math.exp(-(((fh - F1) / 150) ** 2)) + 0.6 * Math.exp(-(((fh - F2) / 250) ** 2)) + 0.08 / h;
        s += form * Math.sin(h * phase);
      }
      out[start + i] += pegel * huelle * s * 0.3;
    }
    t += dauer + 0.05 + rnd() * 0.25;
  }
  for (let i = 0; i < n; i++) out[i] += 0.0005 * (rnd() * 2 - 1);
  return out;
}

/** Summen und Pfeifen: gehaltene Töne mit weichem Einsatz, leichtem Vibrato und Abdriften. */
export function summen(sr, gesamt, { seed = 13, pegel = 0.12 } = {}) {
  const n = Math.ceil(gesamt * sr);
  const out = new Float32Array(n);
  const rnd = zufall(seed);
  let t = 0.4;
  while (t < gesamt - 1.2) {
    const pfeifen = rnd() < 0.4;
    const dauer = 0.4 + rnd() * 0.8;
    const f0 = pfeifen ? 900 + rnd() * 1200 : 110 + rnd() * 180;
    const drift = (rnd() - 0.5) * 0.02; // bis ±1 % über den Ton
    const vib = 0.002 + rnd() * 0.004, vibF = 4.5 + rnd() * 2;
    const ein = 0.06 + rnd() * 0.1;
    const start = Math.round(t * sr), laenge = Math.round(dauer * sr);
    let phase = 0;
    for (let i = 0; i < laenge && start + i < n; i++) {
      const s = i / sr;
      const f = f0 * (1 + drift * (s / dauer) + vib * Math.sin(2 * Math.PI * vibF * s));
      phase += (2 * Math.PI * f) / sr;
      const huelle = Math.min(1, s / ein) * Math.min(1, (dauer - s) / 0.08);
      let x = Math.sin(phase);
      if (!pfeifen) x += 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase) + 0.1 * Math.sin(4 * phase);
      out[start + i] += pegel * huelle * x * (pfeifen ? 0.6 : 0.4);
    }
    t += dauer + 0.2 + rnd() * 0.6;
  }
  for (let i = 0; i < n; i++) out[i] += 0.0005 * (rnd() * 2 - 1);
  return out;
}

/**
 * Geräusche im Raum: Tippen aufs Handy, Klopfen, Geschirr und Glas,
 * Schritte, Rascheln. Geschirr klingt kurz mit unharmonischen Teiltönen nach.
 */
export function geraeusche(sr, gesamt, { seed = 21, pegel = 0.2, protokoll = null } = {}) {
  const n = Math.ceil(gesamt * sr);
  const out = new Float32Array(n);
  const rnd = zufall(seed);
  const mode = (start, f, tau, a) => {
    const w = (2 * Math.PI * f) / sr, ph = rnd() * 6.28;
    for (let i = 0; i < tau * 7 * sr && start + i < n; i++) out[start + i] += a * Math.exp(-i / (tau * sr)) * Math.sin(w * i + ph);
  };
  const knall = (start, a, tau) => {
    for (let i = 0; i < tau * 6 * sr && start + i < n; i++) out[start + i] += a * (rnd() * 2 - 1) * Math.exp(-i / (tau * sr));
  };
  let t = 0.4;
  while (t < gesamt - 0.6) {
    const art = rnd();
    const start = Math.round(t * sr);
    const a = pegel * (0.4 + 0.8 * rnd());
    if (protokoll) protokoll.push({ t, art: art < 0.25 ? 'klopfen' : art < 0.5 ? 'geschirr' : art < 0.75 ? 'schritte' : 'rascheln' });
    if (art < 0.25) {
      // Tippen aufs Handy oder Klopfen auf Tisch/Notenpult: dumpfer Schlag
      knall(start, a * 0.6, 0.0015);
      mode(start, 90 + rnd() * 250, 0.006 + rnd() * 0.02, a);
      mode(start, 400 + rnd() * 600, 0.004 + rnd() * 0.01, a * 0.5);
    } else if (art < 0.5) {
      // Geschirr, Löffel an Tasse, Glas: unharmonische Teiltöne, klingen nach
      const f = 700 + rnd() * 2200;
      knall(start, a * 0.4, 0.001);
      const tau = 0.04 + rnd() * 0.2;
      for (const [r, g] of [[1, 1], [2.3 + rnd() * 0.4, 0.6], [4.1 + rnd() * 0.8, 0.4], [6.3 + rnd(), 0.25]]) {
        if (f * r < sr / 2 - 500) mode(start, f * r, tau / Math.sqrt(r), a * 0.5 * g);
      }
    } else if (art < 0.75) {
      // Schritte, Stuhl rücken: tiefes Rumpeln mit Rauschen
      let y = 0;
      for (let i = 0; i < 0.08 * sr && start + i < n; i++) {
        y += 0.08 * ((rnd() * 2 - 1) - y);
        out[start + i] += a * 2 * y * Math.exp(-i / (0.02 * sr));
      }
      mode(start, 60 + rnd() * 80, 0.03, a * 0.7);
    } else {
      // Rascheln, Notenblatt umblättern
      const lang = 0.1 + rnd() * 0.3;
      for (let i = 0; i < lang * sr && start + i < n; i++) out[start + i] += a * 0.25 * (rnd() * 2 - 1) * Math.sin(Math.PI * i / (lang * sr));
    }
    t += 0.35 + rnd() * 0.9;
  }
  for (let i = 0; i < n; i++) out[i] += 0.0005 * (rnd() * 2 - 1);
  return out;
}

/** Mischt mehrere Aufnahmen (gleich lang oder kürzer) zusammen. */
export function mische(...teile) {
  const n = Math.max(...teile.map((a) => a.length));
  const out = new Float32Array(n);
  for (const a of teile) for (let i = 0; i < a.length; i++) out[i] += a[i];
  return out;
}

/**
 * Lässt den Hörer wie im Browser alle `hop` Sekunden auf die letzten Abtastwerte schauen.
 * vorher(t): wird vor jeder Messung aufgerufen (z. B. um dem Hörer zu sagen, was erwartet wird).
 */
export function hoereAb(hoerer, audio, sr, { hop = 0.025, vorher = null, danach = null } = {}) {
  const N = hoerer.fenster;
  const buf = new Float32Array(N);
  const ereignisse = [];
  for (let t = hop; t * sr <= audio.length; t += hop) {
    const ende = Math.round(t * sr);
    const anfang = ende - N;
    if (anfang >= 0) buf.set(audio.subarray(anfang, ende));
    else { buf.fill(0, 0, -anfang); buf.set(audio.subarray(0, ende), -anfang); }
    if (vorher) vorher(t);
    for (const e of hoerer.verarbeite(buf, t)) { ereignisse.push(e); if (danach) danach(e, t); }
  }
  return ereignisse;
}

/** Vergleicht gespielte Noten mit erkannten Anschlägen. */
export function vergleiche(noten, ereignisse, { maxLatenz = 0.3, frueh = 0.01 } = {}) {
  const frei = ereignisse.map((e) => ({ ...e, benutzt: false }));
  const verpasst = [];
  const latenzen = [];
  for (const n of [...noten].sort((a, b) => a.t - b.t)) {
    const e = frei.find((x) => !x.benutzt && x.midi === n.midi && x.t >= n.t - frueh && x.t <= n.t + maxLatenz);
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
