// Hört über das Mikrofon, welche Klaviertöne neu angeschlagen werden.
//
// Je Messung (etwa 40-mal pro Sekunde) werden zwei Spektren berechnet:
//   • ein langes Fenster (~170 ms) für die Tonhöhe: Für jede Taste A0–C8
//     werden Grundton und Obertöne gesucht und zu einer „Stärke“ addiert.
//   • ein kurzes Fenster (~85 ms) für den Anschlag: Steigen dort die
//     Obertöne einer Taste innerhalb von 80 ms gemeinsam an, ist das ein
//     Anschlagskandidat. Steigen nur die geraden Obertöne (weil eine Oktave
//     höher gespielt wurde), zählt das nicht.
// Ein Anschlag zählt, wenn kurz danach die Taste im langen Fenster deutlich
// über dem Grundrauschen liegt und ihr Grundton oder erster Oberton als
// echter Ton (schmale Spitze, kein Rauschen) zu hören ist.
//
// Fürs Handy:
//   • Alle Stärken gelten relativ zum Rauschen zwischen den Tönen – eine
//     automatische Pegelregelung verschiebt beides gleich.
//   • Nach 100 ms Haltezeit muss die Tonhöhe noch stehen (Klaviersaite: wenige
//     Cent; Sprechstimme: gleitet) – so lösen Stimmen im Raum nichts aus.
//   • Ein schon klingender Ton gilt nur mit Hammergeräusch als neu angeschlagen,
//     sonst wäre es Schwebung zusammenfallender Obertöne im Akkord.
//
// Nur Klavier (nurKlavier, Standard):
//   • Jeder Ton braucht einen Anschlag (Hammergeräusch oder in ≤ 60 ms voll da),
//     mindestens zwei klare Teiltöne und darf in der Haltezeit höchstens 12 dB
//     leiser werden (Klopfen, Tippen, Schritte sind dann vorbei, Summen schwillt
//     langsam an, Rascheln hat keine Teiltöne). Höhere Empfindlichkeit lockert das.
//   • Töne, die dran sind, hört er gezielt heraus: niedrigere Schwellen und eine
//     zweite Tonhöhenmessung, wenn die erste beim leisen Anschlag noch wackelt.
//   • Das Spiel sagt, welche Töne dran sind (erwartet). Alle anderen werden
//     200 ms statt 100 ms geprüft und gelten als Geist, wenn eine klingende
//     tiefere Taste sie als Oberton erklärt. Für erwartete Töne gilt das nur, wenn
//     diese Taste nicht im Lied ist und wie eine eigene Schallquelle aussieht
//     (Stimme, Geschirr): alle ersten Teiltöne klar, Grundton vorn.
//   • Aus Treffern wird gelernt, wie laut das Klavier ankommt (lerneKlavier).
//     Viel leisere Töne sind Geräusche aus dem Raum.

export const TIEFSTE = 21;
export const HOECHSTE = 108;
const MAXH = 6;         // Teiltöne im kurzen Fenster je Taste
const VERLAUF = 8;      // gemerkte Messungen
const RUECK = 0.085;    // Anstieg gegenüber dem Minimum der letzten 85 ms

// Halbtonabstände, in denen ein gespielter Ton „Geister“ erzeugt:
// Tasten darüber, deren Grundton oder 1. Oberton auf einem seiner Obertöne liegt …
const GEIST_OBEN = [7, 12, 16, 19, 22, 24, 26, 28, 31, 34, 36, 38, 40, 42, 43];
// … und Tasten darunter, zu deren Obertönen der gespielte Ton gehört.
const GEIST_UNTEN = [-12, -19, -24, -28, -31];
const HALTEN = 0.1; // so lange warten, bis klar ist, welcher Ton der echte ist (und ob die Tonhöhe steht)
const HALTEN_FREMD = 0.2; // Töne, die gerade nicht im Lied dran sind, länger prüfen
const GLEITEN_MAX = 8; // Cent: so wenig darf sich die Tonhöhe in der Haltezeit ändern (Klavier: unter 8, Stimme: meist mehr)

/**
 * Komplexe FFT (vorwärts) auf den eigenen Feldern re/im. Radix 4: halb so viele
 * Durchgänge über die Daten und ein Viertel weniger Multiplikationen als Radix 2.
 */
export class FFT {
  constructor(n) {
    this.n = n;
    const bits = Math.log2(n);
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
    // Bei ungerader Bitzahl zuerst ein Radix-2-Durchgang, dann Radix 4 mit
    // Blocklänge L → 4L. Drehfaktoren je Durchgang am Stück: W^k, W^2k, W^3k (W = e^(−2πi/4L)).
    this.radix2 = bits % 2 === 1;
    this.paesse = [];
    for (let L = this.radix2 ? 2 : 1; 4 * L <= n; L *= 4) {
      const w = new Float64Array(6 * L);
      for (let k = 0; k < L; k++) {
        for (let r = 1; r <= 3; r++) {
          const a = (2 * Math.PI * r * k) / (4 * L);
          w[6 * k + 2 * r - 2] = Math.cos(a);
          w[6 * k + 2 * r - 1] = Math.sin(a);
        }
      }
      this.paesse.push({ L, w });
    }
  }

  transformiere() {
    const n = this.n, re = this.re, im = this.im;
    for (let i = 0; i < n; i++) {
      const j = this.rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    this.rechne(false);
  }

  /**
   * Die Werte stehen schon in bitumgekehrter Reihenfolge. halbLeer: Die zweite
   * Hälfte der Eingabe war null (aufgefüllt) – dann sind alle ungeraden Plätze
   * null und werden gar nicht erst gelesen.
   */
  rechne(halbLeer) {
    const n = this.n, re = this.re, im = this.im;
    let p = 0;
    if (this.radix2) {
      for (let i = 0; i < n; i += 2) {
        const ar = re[i], ai = im[i];
        if (halbLeer) { re[i + 1] = ar; im[i + 1] = ai; continue; }
        const br = re[i + 1], bi = im[i + 1];
        re[i] = ar + br; im[i] = ai + bi;
        re[i + 1] = ar - br; im[i + 1] = ai - bi;
      }
    } else if (halbLeer) {
      // erster Radix-4-Durchgang (L = 1, alle Drehfaktoren 1), Plätze 1 und 3 sind null
      for (let i = 0; i < n; i += 4) {
        const ar = re[i], ai = im[i], cr = re[i + 2], ci = im[i + 2];
        re[i] = ar + cr; im[i] = ai + ci;
        re[i + 2] = ar - cr; im[i + 2] = ai - ci;
        re[i + 1] = ar + ci; im[i + 1] = ai - cr;
        re[i + 3] = ar - ci; im[i + 3] = ai + cr;
      }
      p = 1;
    }
    for (; p < this.paesse.length; p++) {
      const { L, w } = this.paesse[p];
      const L4 = 4 * L;
      for (let b = 0; b < n; b += L4) {
        for (let k = 0, o = 0; k < L; k++, o += 6) {
          // Blöcke in bitumgekehrter Ordnung: Reste 0, 2, 1, 3 der zerlegten Folge
          const i0 = b + k, i1 = i0 + L, i2 = i1 + L, i3 = i2 + L;
          const c1 = w[o], s1 = w[o + 1], c2 = w[o + 2], s2 = w[o + 3], c3 = w[o + 4], s3 = w[o + 5];
          const ar = re[i0], ai = im[i0];
          let xr = re[i1], xi = im[i1];
          const br = xr * c2 + xi * s2, bi = xi * c2 - xr * s2;
          xr = re[i2]; xi = im[i2];
          const cr = xr * c1 + xi * s1, ci = xi * c1 - xr * s1;
          xr = re[i3]; xi = im[i3];
          const dr = xr * c3 + xi * s3, di = xi * c3 - xr * s3;
          const t0r = ar + br, t0i = ai + bi, t1r = ar - br, t1i = ai - bi;
          const t2r = cr + dr, t2i = ci + di, t3r = cr - dr, t3i = ci - di;
          re[i0] = t0r + t2r; im[i0] = t0i + t2i;
          re[i2] = t0r - t2r; im[i2] = t0i - t2i;
          re[i1] = t1r + t3i; im[i1] = t1i - t3r;
          re[i3] = t1r - t3i; im[i3] = t1i + t3r;
        }
      }
    }
  }
}

/**
 * Betragsspektrum reeller Werte. Trick: Die n reellen Werte werden als n/2
 * komplexe Werte gepackt – das spart die Hälfte der Rechenzeit (wichtig fürs Handy).
 */
export class RFFT {
  constructor(n) {
    this.n = n;
    this.m = n / 2;
    this.fft = new FFT(this.m);
    this.cw = new Float64Array(this.m);
    this.sw = new Float64Array(this.m);
    for (let k = 0; k < this.m; k++) {
      this.cw[k] = Math.cos((2 * Math.PI * k) / n);
      this.sw[k] = Math.sin((2 * Math.PI * k) / n);
    }
  }

  /**
   * Betrag der letzten `laenge` Werte mit Fenster (Rest mit Nullen aufgefüllt), Bins 0 … bins-1
   * (Standard: alle bis n/2-1; die Erkennung braucht nur die bis ~6 kHz).
   */
  betrag(samples, laenge, fenster, out, bins = out.length) {
    const m = this.m, re = this.fft.re, im = this.fft.im, rev = this.fft.rev;
    const off = samples.length - laenge;
    const halb = laenge >> 1;
    // gleich an die bitumgekehrten Plätze schreiben – spart das Umsortieren
    for (let k = 0; k < halb; k++) {
      const i = 2 * k, j = rev[k];
      re[j] = samples[off + i] * fenster[i];
      im[j] = samples[off + i + 1] * fenster[i + 1];
    }
    // Ist die zweite Hälfte aufgefüllt (so bei der Erkennung), muss sie nicht genullt werden
    const halbLeer = halb <= m >> 1;
    for (let k = halb, bis = halbLeer ? m >> 1 : m; k < bis; k++) { re[rev[k]] = 0; im[rev[k]] = 0; }
    this.fft.rechne(halbLeer);
    const skal = 2 / laenge; // ein Sinus der Amplitude A ergibt etwa A (Hann: Faktor 0,5 → 4/N, halbiert durch das Entpacken)
    const n = Math.min(out.length, m, bins);
    for (let k = 0; k < n; k++) {
      const j = k === 0 ? 0 : m - k;
      const a = re[k], b = im[k], c = re[j], d = im[j];
      // gerader und ungerader Anteil, dann zusammensetzen
      const eRe = a + c, eIm = b - d;
      const oRe = b + d, oIm = c - a;
      const co = this.cw[k], si = this.sw[k];
      const xr = eRe + co * oRe + si * oIm;
      const xi = eIm + co * oIm - si * oRe;
      out[k] = Math.sqrt(xr * xr + xi * xi) * skal;
    }
  }
}

const hann = (n) => {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return w;
};
const db = (x) => 20 * Math.log10(x + 1e-9);

function spitze(mag, lo, hi) {
  let s = 0;
  for (let k = lo; k <= hi; k++) if (mag[k] > s) s = mag[k];
  return s;
}

/** Genaue Frequenz (in Bins) der stärksten Spitze in lo..hi – Parabel durch die Logarithmen. */
function feinBin(mag, lo, hi) {
  let k = lo;
  for (let i = lo + 1; i <= hi; i++) if (mag[i] > mag[k]) k = i;
  if (k < 1 || k >= mag.length - 1) return k;
  const a = Math.log(mag[k - 1] + 1e-12), b = Math.log(mag[k] + 1e-12), c = Math.log(mag[k + 1] + 1e-12);
  const nenner = a - 2 * b + c;
  const d = nenner < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / nenner)) : 0;
  return k + d;
}

/**
 * Grundpegel des Spektrums: das 20-%-Quantil der Pegel (in dB). Das ist das
 * Rauschen zwischen den Tönen – laut angeschlagene Töne verschieben es kaum,
 * eine automatische Pegelregelung verschiebt es genau so wie die Töne.
 */
const HIST = new Uint16Array(400); // 0,5-dB-Schritte von −180 bis +20 dB
function grundpegel(mag, lo, hi) {
  HIST.fill(0);
  let n = 0;
  for (let k = lo; k < hi; k += 2) {
    const d = 20 * Math.log10(mag[k] + 1e-9);
    const i = Math.max(0, Math.min(399, Math.round((d + 180) * 2)));
    HIST[i]++;
    n++;
  }
  const ziel = n * 0.2;
  let summe = 0;
  for (let i = 0; i < 400; i++) { summe += HIST[i]; if (summe >= ziel) return i / 2 - 180; }
  return 20;
}

function umgebung(mag, lo, hi) {
  // knapp außerhalb der Hauptkeule (4 Bins Abstand), je 2 Bins links und rechts.
  // Die ruhigere Seite zählt: Rauschen füllt beide Seiten, ein Nachbarton nur eine.
  let l = 0, nl = 0, r = 0, nr = 0;
  for (let k = lo - 6; k < lo - 4; k++) if (k >= 1) { l += mag[k]; nl++; }
  for (let k = hi + 5; k <= hi + 6; k++) if (k < mag.length) { r += mag[k]; nr++; }
  if (!nl && !nr) return 0;
  if (!nl) return r / nr;
  if (!nr) return l / nl;
  return Math.min(l / nl, r / nr);
}

/** dB, die tiefe und hohe Töne am Handy leiser ankommen als die Mitte (weniger Grundton bzw. Obertöne). */
function registerAusgleich(m) {
  return m < 48 ? (48 - m) * 0.6 : m > 84 ? (m - 84) * 0.6 : 0;
}

/**
 * Wie schnell erreicht der Ton im kurzen Fenster seine volle Stärke? Ein Klavier-
 * anschlag ist fast sofort da (bis etwa 75 ms, das kurze Fenster verschmiert ihn),
 * Summen, Pfeifen oder ein Ton, der langsam lauter wird, brauchen deutlich länger.
 */
function anstiegZeit(e) {
  let spitze = -Infinity;
  for (const [, v] of e.kv) if (v > spitze) spitze = v;
  const unten = Math.max(e.basis + 6, spitze - 30);
  let tStart = null;
  for (const [t, v] of e.kv) {
    if (tStart === null && v >= unten) tStart = t;
    if (v >= spitze - 3) return tStart === null ? 0 : t - tStart;
  }
  return Infinity;
}

export class Hoerer {
  constructor(sampleRate) {
    this.sr = sampleRate;
    this.fenster = Math.pow(2, Math.round(Math.log2(sampleRate * 0.17))); // 8192 bei 44,1/48 kHz
    this.kurz = this.fenster / 2;
    this.fftLang = new RFFT(this.fenster * 2);
    this.fftKurz = new RFFT(this.kurz * 2);
    this.wLang = hann(this.fenster);
    this.wKurz = hann(this.kurz);
    this.magLang = new Float32Array(this.fenster);
    this.magKurz = new Float32Array(this.kurz);
    const dfL = sampleRate / (this.fenster * 2);
    const dfK = sampleRate / (this.kurz * 2);
    const fMax = Math.min(6000, sampleRate / 2 - 200);
    // Band für den Grundpegel (80 Hz bis 5 kHz)
    this.bandL = [Math.round(80 / dfL), Math.round(5000 / dfL)];
    this.bandK = [Math.round(80 / dfK), Math.round(5000 / dfK)];

    this.tasten = [];
    for (let m = TIEFSTE; m <= HOECHSTE; m++) {
      const f0 = 440 * Math.pow(2, (m - 69) / 12);
      // langes Fenster: Grundton und Obertöne, leicht gestreckt wie bei Klaviersaiten
      const lang = [];
      const anzahl = m < 48 ? 8 : 6;
      for (let h = 1; h <= anzahl; h++) {
        const f = h * f0;
        if (f > fMax) break;
        const mitte = Math.round(f / dfL);
        const lo = Math.min(mitte - 1, Math.max(1, Math.floor((f * (1 - 0.012)) / dfL)));
        const hi = Math.max(mitte + 1, Math.ceil((f * (1 + 0.012 + 0.0012 * h)) / dfL));
        lang.push({ lo, hi, w: 1 / (1 + 0.25 * (h - 1)), f });
      }
      // Für die Tonhöhen-Prüfung: Teiltöne ab 180 Hz, darunter ist die Messung zu grob
      let fein = lang.map((t, j) => j).filter((j) => lang[j].f >= 180).slice(0, 4);
      if (!fein.length) fein = lang.map((t, j) => j).slice(-4);
      // kurzes Fenster: nur Teiltöne, die sich dort von den Nachbartasten trennen lassen
      const kurz = [];
      let hStart = Math.max(1, Math.ceil(560 / f0));
      const hMax = Math.floor(fMax / f0);
      if (hStart > hMax) hStart = Math.max(1, hMax - 3);
      for (let h = hStart; h <= hMax && kurz.length < MAXH; h++) {
        const f = h * f0 * (1 + 0.0006 * h);
        const mitte = Math.round(f / dfK);
        const breite = Math.max(1, Math.round((f * 0.006) / dfK));
        kurz.push({ lo: Math.max(1, mitte - breite), hi: mitte + breite, w: 1 / (1 + 0.15 * (h - hStart)), ungerade: h % 2 === 1 });
      }
      this.tasten.push({ m, f0, lang, kurz, fein, hStart });
    }
    // Nur die Bins ausrechnen, die gebraucht werden (bis ~6 kHz statt bis zur halben Abtastrate):
    // lang: Teiltöne samt Umgebung (+6) und Feinmessung (+1), kurz: Teiltöne, beide: Grundpegel-Band
    this.binsLang = this.bandL[1];
    this.binsKurz = this.bandK[1];
    for (const t of this.tasten) {
      for (const p of t.lang) this.binsLang = Math.max(this.binsLang, p.hi + 7);
      for (const p of t.kurz) this.binsKurz = Math.max(this.binsKurz, p.hi + 1);
    }
    // Ein Klavierton hat mehrere klare Teiltöne – Rauschen trifft zufällig höchstens einen
    this.tonNoetig = new Uint8Array(128);
    for (const t of this.tasten) this.tonNoetig[t.m] = Math.min(2, t.lang.length);

    const feld = (wert) => new Float32Array(128).fill(wert);
    this.staerke = feld(-180);   // langes Fenster, dB
    this.grund = feld(-180);     // stärkster echter Grundton / 1. Oberton, dB
    this.kurzS = feld(-180);     // kurzes Fenster, dB
    this.boden = feld(NaN);
    this.grundBoden = feld(NaN);
    this.kurzBoden = feld(NaN);
    this.ueber = new Uint8Array(128);
    this.tonal = new Uint8Array(128);
    this.tonZahl = new Uint8Array(128);  // wie viele der ersten 4 Teiltöne schmale Spitzen sind
    this.h1da = new Uint8Array(128);
    this.klang = new Uint8Array(128);
    this.wieder = new Uint8Array(128);
    this.kandidat = new Float64Array(128).fill(-1e9);
    this.kandRef = new Float32Array(128);
    this.anschlag = new Float64Array(128).fill(-1e9);
    this.teil = new Float32Array(128 * MAXH).fill(-180);
    this.verlaufT = new Float64Array(VERLAUF).fill(-1e9);
    this.verlaufK = Array.from({ length: VERLAUF }, () => new Float32Array(128).fill(-180));
    this.verlaufS = Array.from({ length: VERLAUF }, () => new Float32Array(128).fill(-180));
    this.verlaufTeil = Array.from({ length: VERLAUF }, () => new Float32Array(128 * MAXH).fill(-180));
    this.verlaufPos = 0;
    this.minTeil = new Float32Array(MAXH);
    this.halten = HALTEN;
    this.gleitenMax = GLEITEN_MAX;
    this.gpVerlauf = [];
    this.gpSek = 0.3;
    this.letztesRohK = null;
    this.hammerZeit = -1e9;
    this.hammerSprung = 2; // dB von einer Messung zur nächsten
    this.hammerZeiten = [];
    this.normieren = true;
    // Vom Spiel gesetzt: Töne, die gerade dran sind. Alles andere wird strenger
    // geprüft (länger, mit Anschlag, laut wie das Klavier). null = alle gleich.
    this.erwartet = null;
    // Vom Spiel gesetzt: aktueller und nächster Schritt – nur diese bekommen den Schwellen-Nachlass
    this.ziel = null;
    this.haltenFremd = HALTEN_FREMD;
    this.nurKlavier = true;      // Klavier-Merkmale (Anschlag, Teiltöne, Abklingen) auch für Töne, die dran sind
    // Klavier per Kabel (Klinke): Über die Leitung kommen kein Klopfen, keine Stimmen und kein
    // Geschirr – und ein Digitalpiano verstummt beim Loslassen der Taste sofort. Dann zählt das
    // Abklingen für die gesuchten Töne nicht.
    this.kabel = false;
    this.statistik = [];         // was zuletzt erkannt oder warum verworfen wurde (für den Mikrofon-Check)
    this.roh = feld(-180);       // Stärke ohne Bezug aufs Rauschen (dB, wie laut am Mikrofon)
    // Wie laut kommt das Klavier an? Aus Treffern gelernt (Median). 'absolut' =
    // Pegel am Mikrofon, 'relativ' = über dem Rauschen (wenn das Gerät selbst regelt).
    this.pegelArt = 'absolut';
    this.klavier = null;
    this.klavierListe = [];
    this.protokoll = null;       // zur Fehlersuche: [] setzen, dann steht hier, warum ein Ton verworfen wurde
    this.letzterGrund = [];
    this.letzteZeit = null;
    this.startZeit = null;
    this.pegel = -120;
    this.letzte = [];
    this.wartend = [];
    this.setzeEmpfindlichkeit(5);
  }

  /** 1 (unempfindlich) bis 10 (sehr empfindlich) */
  setzeEmpfindlichkeit(s) {
    this.empf = Math.max(1, Math.min(10, s));
    this.schwelleBoden = 20 - 1.4 * this.empf;     // dB über Grundrauschen (5 → 13 dB)
    this.schwelleGrund = this.schwelleBoden - 3;
    this.schwelleAnstieg = 6 - 0.4 * this.empf;    // Anstieg im kurzen Fenster (5 → 4 dB)
    this.abstandMax = 20;                           // höchstens so viel leiser als die lauteste Taste
    this.pegelTor = -50 - 2.5 * this.empf;          // dBFS
    this.abstandKlavier = 6 + 2 * this.empf;        // so viel leiser als das Klavier darf ein fremder Ton sein (5 → 16 dB)
    // Klavier-Merkmale werden mit der Empfindlichkeit großzügiger
    this.abfallMax = 12 + Math.max(0, this.empf - 5) * 1.6;      // dB Abklingen in der Haltezeit (5 → 12, 10 → 20)
    this.anstiegMax = this.empf >= 8 ? 0.085 : 0.06;             // s bis zur vollen Stärke (Klavier ≤ 0,05 s)
    this.zielBonus = 3 + Math.max(0, this.empf - 5) * 0.6;       // dB: Töne, die dran sind, hört er gezielter heraus
    this.zielTeile = this.empf >= 8 ? 1 : 2;                     // klare Teiltöne bei Tönen, die dran sind
    this.zielAnschlag = this.empf <= 8;                          // brauchen Töne, die dran sind, einen Anschlag?
  }

  /** Ein Treffer im Spiel: So laut kommt das Klavier am Mikrofon an. */
  lerneKlavier(wert) {
    if (!Number.isFinite(wert)) return;
    this.klavierListe.push(wert);
    if (this.klavierListe.length > 16) this.klavierListe.shift();
    const a = [...this.klavierListe].sort((x, y) => x - y);
    this.klavier = a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
  }

  /** Gelernten Klavierpegel übernehmen (z. B. aus dem letzten Besuch). */
  setzeKlavier(liste) {
    this.klavierListe = [];
    this.klavier = null;
    for (const w of liste || []) this.lerneKlavier(w);
  }

  istErwartet(m) {
    return this.erwartet === null || this.erwartet.has(m);
  }

  /** Nur Klavier: Bei der Bestätigung müssen mehrere Teiltöne schmale Spitzen sein (Rauschen trifft höchstens einen). */
  teiltoeneOk(m, zeit) {
    const erw = this.istErwartet(m);
    if (erw && !this.nurKlavier) return true;
    if (this.tonZahl[m] >= Math.min(erw ? this.zielTeile : 2, this.tonNoetig[m])) return true;
    if (this.protokoll) this.protokoll.push({ midi: m, t: this.kandidat[m], zeit, grund: 'teiltöne bei Bestätigung' });
    return false;
  }

  /** Schwellen-Nachlass für Töne, die im Lied gerade dran sind (gezielt heraushören). */
  bonus(m) {
    if (this.ziel) return this.ziel.has(m) ? this.zielBonus : 0;
    return this.erwartet !== null && this.erwartet.has(m) ? this.zielBonus : 0;
  }

  merke(zeit, grund, erw) {
    this.statistik.push({ zeit, grund, erw });
    while (this.statistik.length && zeit - this.statistik[0].zeit > 60) this.statistik.shift();
  }

  pegelWert(m) {
    return this.pegelArt === 'relativ' ? this.staerke[m] : this.roh[m];
  }

  /** Ist Taste m kräftig genug und nicht nur Übersprechen einer Nachbartaste? */
  stark(m, maxS) {
    const s = this.staerke[m];
    // Töne, die dran sind, dürfen leiser sein als die Begleitung (hohe Melodie über Akkorden)
    if (s < maxS - this.abstandMax - (this.bonus(m) > 0 ? 10 : 0)) return false;
    // Im Bass liegen Nachbartasten so dicht, dass sie ineinander verschwimmen:
    // dort muss die Taste klar die stärkste ihrer Nachbarschaft sein.
    if (m < 55) {
      return s >= this.staerke[m - 1] + 1 && s >= this.staerke[m + 1] + 1 &&
        s >= this.staerke[m - 2] - 2 && s >= this.staerke[m + 2] - 2;
    }
    return s >= this.staerke[m - 1] - 8 && s >= this.staerke[m + 1] - 8;
  }

  /**
   * samples: mindestens die letzten `fenster` Abtastwerte, zeit: Sekunden.
   * Gibt neue Anschläge zurück: [{ midi, t, staerke, oberton }].
   */
  verarbeite(samples, zeit) {
    if (samples.length < this.fenster) return [];
    const dt = this.letzteZeit === null ? 0.025 : Math.max(0.001, Math.min(0.2, zeit - this.letzteZeit));
    this.letzteZeit = zeit;
    if (this.startZeit === null) this.startZeit = zeit;
    const seit = zeit - this.startZeit;

    let q = 0;
    const n20 = Math.round(this.sr * 0.02);
    for (let i = samples.length - n20; i < samples.length; i++) q += samples[i] * samples[i];
    this.pegel = 10 * Math.log10(q / n20 + 1e-12);

    this.fftLang.betrag(samples, this.fenster, this.wLang, this.magLang, this.binsLang);
    this.fftKurz.betrag(samples, this.kurz, this.wKurz, this.magKurz, this.binsKurz);
    const mL = this.magLang, mK = this.magKurz;
    // Alle Stärken relativ zum Grundpegel des Spektrums: Dreht die automatische
    // Pegelregelung eines Handys alles lauter, ändert sich daran nichts.
    // Minimum der letzten halben Sekunde: Das Hammergeräusch eines Anschlags hebt
    // den Rauschpegel kurz an – das darf den Anstieg des Tons nicht auffressen.
    const rohK = grundpegel(mK, this.bandK[0], this.bandK[1]);
    this.gpVerlauf.push({ t: zeit, l: grundpegel(mL, this.bandL[0], this.bandL[1]), k: rohK });
    while (this.gpVerlauf.length > 1 && zeit - this.gpVerlauf[0].t > this.gpSek) this.gpVerlauf.shift();
    let gL = Infinity, gK = Infinity;
    for (const g of this.gpVerlauf) { if (g.l < gL) gL = g.l; if (g.k < gK) gK = g.k; }
    // Anschlagsgeräusch: Der Hammer hebt das Rauschen zwischen den Tönen sprunghaft
    // an (mehrere dB von einer Messung zur nächsten). Eine Schwebung zweier Saiten
    // oder eine Pegelregelung (wenige dB pro Sekunde) tut das nicht.
    const sprung = this.letztesRohK === null ? 0 : rohK - this.letztesRohK;
    if (sprung >= this.hammerSprung) {
      this.hammerZeit = zeit;
      this.hammerZeiten.push(zeit);
    }
    while (this.hammerZeiten.length && zeit - this.hammerZeiten[0] > 1) this.hammerZeiten.shift();
    this.letztesRohK = rohK;
    if (!this.normieren) { gL = 0; gK = 0; }

    let maxS = -180;
    for (const taste of this.tasten) {
      const m = taste.m;
      let summe = 0, g = 0, ton = 0, zahl = 0, p1 = 0, schmal1 = false;
      for (let h = 0; h < taste.lang.length; h++) {
        const t = taste.lang[h];
        const p = spitze(mL, t.lo, t.hi);
        summe += t.w * p;
        if (h < 4) {
          // echter Ton = schmale Spitze (kein Rauschen, kein Hammergeräusch)
          const schmal = p > 3.2 * umgebung(mL, t.lo, t.hi);
          if (schmal) zahl++;
          if (h === 0) { p1 = p; schmal1 = schmal; }
          // Im Bass schneidet das Handymikrofon den Grundton ab: dort zählen die ersten drei Teiltöne
          if (h < (m < 48 ? 3 : 2)) {
            if (p > g) g = p;
            if (schmal && p > ton) ton = p;
          }
        }
      }
      this.tonal[m] = ton > 0 && ton >= 0.5 * g ? 1 : 0;
      this.tonZahl[m] = zahl;
      // Eigener, klarer Grundton? (Stimme, Geschirr ja – eine Scheintaste unter einem Klavierton nicht)
      this.h1da[m] = schmal1 && p1 >= 0.3 * g ? 1 : 0;
      let kurz = 0;
      for (let j = 0; j < taste.kurz.length; j++) {
        const t = taste.kurz[j];
        const p = spitze(mK, t.lo, t.hi);
        kurz += t.w * p;
        this.teil[m * MAXH + j] = db(p) - gK;
      }
      const roh = db(summe);
      const s = roh - gL;
      this.roh[m] = roh;
      this.staerke[m] = s;
      this.grund[m] = db(g) - gL;
      this.kurzS[m] = db(kurz) - gK;
      if (s > maxS) maxS = s;
    }

    const einlauf = seit < 0.6;
    const aufBoden = 1 - Math.exp(-dt / (seit < 5 ? 2 : 8)); // Grundrauschen steigt langsam nach
    for (const taste of this.tasten) {
      const m = taste.m;
      const s = this.staerke[m], g = this.grund[m], k = this.kurzS[m];
      if (einlauf || Number.isNaN(this.boden[m])) {
        this.boden[m] = s; this.grundBoden[m] = g; this.kurzBoden[m] = k;
        continue;
      }
      this.boden[m] = s < this.boden[m] ? s : this.boden[m] + (s - this.boden[m]) * aufBoden;
      this.grundBoden[m] = g < this.grundBoden[m] ? g : this.grundBoden[m] + (g - this.grundBoden[m]) * aufBoden;
      this.kurzBoden[m] = k < this.kurzBoden[m] ? k : this.kurzBoden[m] + (k - this.kurzBoden[m]) * aufBoden;

      // 1. Anschlagskandidat: Anstieg im kurzen Fenster gegenüber den letzten 85 ms,
      //    getragen von mindestens einem Drittel der Teiltöne der Taste
      let minK = Infinity;
      const nK = taste.kurz.length;
      const minTeil = this.minTeil.fill(Infinity);
      for (let r = 0; r < VERLAUF; r++) {
        if (zeit - this.verlaufT[r] > RUECK || this.verlaufT[r] >= zeit) continue;
        const vk = this.verlaufK[r][m];
        if (vk < minK) minK = vk;
        const vt = this.verlaufTeil[r];
        for (let j = 0; j < nK; j++) if (vt[m * MAXH + j] < minTeil[j]) minTeil[j] = vt[m * MAXH + j];
      }
      const anstieg = Number.isFinite(minK) ? k - minK : 0;
      let breit = 0;
      if (anstieg >= this.schwelleAnstieg) {
        let stark = -180;
        for (let j = 0; j < nK; j++) stark = Math.max(stark, this.teil[m * MAXH + j]);
        let summeW = 0, steigend = 0, summeU = 0, steigendU = 0;
        for (let j = 0; j < nK; j++) {
          const v = this.teil[m * MAXH + j];
          if (v < stark - 20) continue;
          const w = taste.kurz[j].w;
          const steigt = v - minTeil[j] >= 3;
          summeW += w;
          if (steigt) steigend += w;
          if (taste.kurz[j].ungerade) { summeU += w; if (steigt) steigendU += w; }
        }
        breit = summeW ? steigend / summeW : 0;
        // Klingt die Taste schon (Nachklang oder Obertöne eines tieferen Tons)?
        // Dann müssen auch ihre ungeraden Obertöne steigen – eine Oktave darüber
        // hebt nur die geraden an.
        if (this.klang[m]) breit = Math.min(breit, summeU ? steigendU / summeU : 0);
      }
      // Klingt die Taste schon, muss ein Anschlagsgeräusch dabei sein – sonst ist
      // der „Anstieg“ nur Schwebung zusammenfallender Obertöne im Akkord.
      // Töne, die im Lied gerade dran sind, hört er gezielter heraus (niedrigere Schwellen)
      const bonus = this.bonus(m);
      // Bei einem gesuchten Ton reicht auch ein kräftiger Anstieg fast aller Obertöne:
      // Eine Schwebung hebt nie alle gleichzeitig an. (Wichtig im Bass: Dessen Tasten
      // „klingen“ oft schon mit, weil Töne aus der Mitte auf ihren Obertönen liegen.)
      const geraeuschOk = !this.klang[m] || zeit - this.hammerZeit <= 0.1 ||
        (bonus > 0 && breit >= 0.6 && anstieg >= this.schwelleAnstieg + 2);
      if (anstieg >= this.schwelleAnstieg && breit >= 0.34 && k - this.kurzBoden[m] >= this.schwelleBoden - bonus && geraeuschOk) {
        if (!this.ueber[m] && zeit - this.anschlag[m] > 0.12) {
          this.kandidat[m] = zeit;
          // Pegel vor dem Anschlag (linear) – daraus wird später der Energiezuwachs
          this.kandRef[m] = Math.pow(10, minK / 20);
          // klang die Taste schon vorher? Dann ist es ein erneuter Anschlag
          this.wieder[m] = this.klang[m];
        }
        this.ueber[m] = 1;
      } else if (anstieg < this.schwelleAnstieg * 0.5) {
        this.ueber[m] = 0;
      }

      // 2. Bestätigung im langen Fenster
      if (this.kandidat[m] > this.anschlag[m] && zeit - this.kandidat[m] <= 0.25 &&
          s - this.boden[m] >= this.schwelleBoden - bonus &&
          this.tonal[m] && g - this.grundBoden[m] >= this.schwelleGrund - bonus && g >= s - (m < 48 ? 16 : 12) &&
          this.stark(m, maxS) &&
          this.pegel > this.pegelTor &&
          this.teiltoeneOk(m, zeit)) {
        this.anschlag[m] = zeit;
        // Höchste Stärke seit dem Anschlag (nicht erst seit jetzt): Ein Klopfen ist
        // bei der Bestätigung oft schon fast verklungen.
        let kurzSpitze = k, langSpitze = s;
        const kv = [];
        for (let r = 0; r < VERLAUF; r++) {
          if (this.verlaufT[r] >= zeit) continue;
          if (this.verlaufT[r] >= this.kandidat[m] - 0.1) kv.push([this.verlaufT[r], this.verlaufK[r][m]]);
          if (this.verlaufT[r] < this.kandidat[m] - 1e-6) continue;
          if (this.verlaufK[r][m] > kurzSpitze) kurzSpitze = this.verlaufK[r][m];
          if (this.verlaufS[r][m] > langSpitze) langSpitze = this.verlaufS[r][m];
        }
        kv.sort((a, b) => a[0] - b[0]);
        kv.push([zeit, k]);
        this.wartend.push({
          midi: m, t: this.kandidat[m], bestaetigt: zeit, staerke: s, ref: this.kandRef[m], zuwachs: 0,
          oberton: false, deutlich: true, wieder: !!this.wieder[m], eltern: null,
          spitze: this.pegelWert(m), kurzSpitze, langSpitze, kv, basis: db(this.kandRef[m]),
          // Tonhöhe der ersten Teiltöne genau merken: gleitet sie bis zur Freigabe,
          // war es eine Stimme o. Ä.
          fein: taste.fein.map((j) => feinBin(mL, taste.lang[j].lo, taste.lang[j].hi)),
        });
      }
      else if (this.protokoll && this.kandidat[m] > this.anschlag[m] && zeit - this.kandidat[m] <= 0.25 &&
          (this.erwartet === null || this.erwartet.has(m))) {
        // Fehlersuche: Welche Bedingung verhindert die Bestätigung?
        const fehlt = [];
        if (s - this.boden[m] < this.schwelleBoden - bonus) fehlt.push('boden');
        if (!this.tonal[m]) fehlt.push('tonal');
        if (g - this.grundBoden[m] < this.schwelleGrund - bonus) fehlt.push('grundBoden');
        if (g < s - (m < 48 ? 16 : 12)) fehlt.push('grund<summe');
        if (!this.stark(m, maxS)) fehlt.push('stark');
        if (this.pegel <= this.pegelTor) fehlt.push('pegelTor');
        if (this.tonZahl[m] < this.tonNoetig[m]) fehlt.push('tonZahl ' + this.tonZahl[m]);
        const grund = 'bestätigung: ' + fehlt.join(',');
        // nur bei Änderung, sonst wird die Aufnahme riesig
        if (this.letzterGrund[m] !== grund + this.kandidat[m]) {
          this.letzterGrund[m] = grund + this.kandidat[m];
          this.protokoll.push({ midi: m, t: this.kandidat[m], zeit, grund });
        }
      }
      this.klang[m] = s - this.boden[m] >= this.schwelleBoden ? 1 : 0;
    }

    // Verlauf für die nächsten Messungen merken
    const p = this.verlaufPos;
    this.verlaufT[p] = zeit;
    this.verlaufK[p].set(this.kurzS);
    this.verlaufS[p].set(this.staerke);
    this.verlaufTeil[p].set(this.teil);
    this.verlaufPos = (p + 1) % VERLAUF;

    // Bestätigte Anschläge kurz halten, dann Geister (Obertöne/Untertöne eines
    // anderen, gleichzeitig angeschlagenen Tons) markieren und herausgeben.
    const neu = [];
    const bleiben = [];
    const feinJetzt = (e) => {
      const taste = this.tasten[e.midi - TIEFSTE];
      return taste.fein.map((j) => feinBin(mL, taste.lang[j].lo, taste.lang[j].hi));
    };
    for (const e of this.wartend) {
      // zur Hälfte der Haltezeit die Tonhöhe noch einmal merken (für erneute Anschläge)
      if (!e.feinMitte && zeit - e.bestaetigt >= this.halten / 2 - 1e-6) e.feinMitte = feinJetzt(e);
      const w = this.pegelWert(e.midi);
      if (w > e.spitze) e.spitze = w;
      if (this.kurzS[e.midi] > e.kurzSpitze) e.kurzSpitze = this.kurzS[e.midi];
      if (this.staerke[e.midi] > e.langSpitze) e.langSpitze = this.staerke[e.midi];
      e.kv.push([zeit, this.kurzS[e.midi]]);
      // Nicht dran im Lied? Dann muss der Ton länger stehen – eine Silbe, ein
      // Klopfen oder Geschirr ist bis dahin vorbei oder hat die Tonhöhe verändert.
      const erw = this.istErwartet(e.midi);
      if (zeit - e.bestaetigt < (erw ? this.halten : this.haltenFremd) - 1e-6) { bleiben.push(e); continue; }
      // Nach der Haltezeit muss der Ton noch da sein. Beim erneuten Anschlag eines
      // Nachbartons „verschmiert“ das Spektrum sonst kurz zu einem Scheinton.
      e.anstieg = anstiegZeit(e);
      const weg = (grund) => {
        this.merke(zeit, grund, erw);
        if (this.protokoll) this.protokoll.push({ midi: e.midi, t: e.t, zeit, grund, erw, anstieg: e.anstieg });
      };
      if (!this.stark(e.midi, maxS) || this.staerke[e.midi] - this.boden[e.midi] < this.schwelleBoden - this.bonus(e.midi)) { weg('nicht mehr stark'); continue; }
      // Klaviersaiten halten ihre Tonhöhe. Gleitet sie (Sprechstimme, Pfeifen,
      // Sirene), ist es kein Klavierton. Median über die Teiltöne: Bei einer
      // Stimme gleiten alle gleich, beim Klavier stört höchstens ein Nachbarton einen.
      const jetzt = feinJetzt(e);
      const median = (vorher) => {
        const c = vorher.map((f, i) => 1200 * Math.log2(jetzt[i] / f)).sort((a, b) => a - b);
        return c.length % 2 ? c[c.length >> 1] : (c[c.length / 2 - 1] + c[c.length / 2]) / 2;
      };
      // Beim erneuten Anschlag eines noch klingenden Tons überlagern sich anfangs
      // alter und neuer Klang – die Tonhöhe wackelt kurz. Dann zählt nur die zweite
      // Hälfte der Haltezeit (halbe Zeit, halbe Grenze). Eine Stimme gleitet weiter.
      const wieder = e.wieder && e.feinMitte;
      e.gleiten = wieder ? 2 * median(e.feinMitte) : median(e.fein);
      if (Math.abs(e.gleiten) > (wieder ? 2.1 : 1) * this.gleitenMax) {
        // Ein Ton, der dran ist, bekommt eine zweite Messung: Leise im Rauschen ist die
        // Tonhöhe direkt beim Anschlag noch ungenau. Eine Stimme gleitet weiter.
        if (erw && !e.nochmal) {
          e.nochmal = true;
          e.fein = jetzt; e.feinMitte = null; e.wieder = false; e.bestaetigt = zeit;
          bleiben.push(e);
          continue;
        }
        weg('gleitet'); continue;
      }
      // Für Töne, die nicht dran sind, gelten die Klavier-Merkmale immer, sonst je nach Einstellung.
      const streng = !erw || this.nurKlavier;
      // Eine Saite klingt nach. Klopfen, Tippen und Schritte sind nach 0,1 s fast weg.
      // (Im kurzen Fenster nur, wenn dort tiefe Teiltöne liegen – bei Basstönen sind
      // es hohe Obertöne, die nach dem Anschlag schnell verklingen.)
      const tiefeTeile = this.tasten[e.midi - TIEFSTE].hStart <= 4;
      const abklingen = !(this.kabel && erw);
      if (abklingen && tiefeTeile && this.kurzS[e.midi] < e.kurzSpitze - this.abfallMax) { weg('verklingt (kurz)'); continue; }
      if (abklingen && streng && this.staerke[e.midi] < e.langSpitze - this.abfallMax) { weg('verklingt (lang)'); continue; }
      // Mehrere klare Teiltöne müssen bleiben – Rauschen (Rascheln, Wasser) trifft nur zufällig einen.
      if (streng && this.tonZahl[e.midi] < Math.min(erw ? this.zielTeile : 2, this.tonNoetig[e.midi])) { weg('teiltöne'); continue; }
      // Anschlag: Hammergeräusch oder ein Ton, der sofort voll da ist (≤ 60 ms im kurzen
      // Fenster). Summen, Pfeifen und Nachklang schwellen langsamer an. Manche Klaviere
      // und Handymikrofone liefern kaum Hammergeräusch – darum reicht der schnelle Anstieg.
      const hammer = this.hammerZeiten.some((h) => h >= e.t - 0.1 && h <= e.t + 0.08);
      const schnell = e.anstieg <= this.anstiegMax + 1e-6;
      // (Tiefe Töne, die dran sind, brauchen keinen: Ihr Anstieg liegt in hohen Obertönen und ist unsicher.)
      if (!hammer && !schnell && (!erw || (this.nurKlavier && this.zielAnschlag && e.midi >= 48))) { weg('kein anschlag'); continue; }
      // Nur Klavier: viel leiser als die gelernten Klaviertöne → Geräusch aus dem Raum
      // Nicht für den gesuchten Ton (aktueller/nächster Schritt): Tiefe und hohe Töne kommen am
      // Handy viel leiser an als die Mitte, an der der Pegel gelernt wurde. Alle anderen Töne mit
      // Ausgleich für die Lage – sonst lösen leise Gespräche im Raum dort etwas aus.
      if (this.klavier !== null && this.bonus(e.midi) === 0 &&
          e.spitze < this.klavier - this.abstandKlavier - (erw ? 10 : 0) - registerAusgleich(e.midi)) { weg('zu leise'); continue; }
      e.erwartet = erw;
      e.wert = e.spitze;
      this.merke(zeit, 'erkannt', erw);
      neu.push(e);
    }
    this.wartend = bleiben;
    if (neu.length) {
      this.letzte = this.letzte.filter((e) => zeit - e.bestaetigt < 0.3);
      // Energiezuwachs im kurzen Fenster – für alle im selben Moment gemessen,
      // damit ein erneut angeschlagener Ton fair mit seinen Obertönen verglichen wird
      for (const e of neu) {
        e.staerke = this.staerke[e.midi];
        e.deutlich = e.staerke >= maxS - 10;
        e.zuwachs = Math.max(0, Math.pow(10, this.kurzS[e.midi] / 20) - e.ref);
      }
      for (const e of bleiben) e.zuwachs = Math.max(0, Math.pow(10, this.kurzS[e.midi] / 20) - e.ref);
      // Wer am meisten Energie dazubekommt, ist der echte Anschlag – er wird nie
      // zum Geist seiner eigenen Obertöne oder eines älteren, lauteren Basstons.
      neu.sort((a, b) => b.zuwachs - a.zuwachs);
      const sicher = this.letzte.filter((a) => !a.oberton).concat(bleiben);
      for (const e of neu) {
        const se = e.staerke;
        for (const a of sicher) {
          if (Math.abs(a.bestaetigt - e.bestaetigt) > 0.2) continue;
          const abst = e.midi - a.midi;
          const oben = GEIST_OBEN.includes(abst), unten = GEIST_UNTEN.includes(abst);
          if (!oben && !unten) continue;
          const vorsprung = this.staerke[a.midi] - se;
          // a ist lauter und bekam beim Anschlag mindestens halb so viel Energie dazu.
          // Ist e gerade nicht gesucht (erst später im Lied oder fremd), reicht schon gleich laut.
          const gesucht = this.erwartet === null || (this.ziel ? this.ziel.has(e.midi) : e.erwartet);
          let geist = ((oben && vorsprung >= (gesucht ? 6 : 0)) || (unten && vorsprung >= 2)) && a.zuwachs >= 0.5 * e.zuwachs;
          // e klang schon und steigt nur, weil a deutlich kräftiger neu dazukam
          if (!geist && e.wieder && a.zuwachs >= 1.5 * e.zuwachs) geist = true;
          if (geist) { e.oberton = true; e.eltern = a.midi; e.geistArt = 'gemeinsam'; break; }
        }
        // Erklärt eine klingende Taste den Ton als Oberton (oder Unterton), ist es
        // ihr Geist, auch ohne gemeinsamen Anschlag – wenn der Ton nicht dran ist
        // oder die Taste selbst nicht im Lied vorkommt (Stimme, Geschirr im Raum).
        if (!e.oberton && this.erwartet !== null) {
          const se2 = this.staerke[e.midi];
          // Die tiefere Taste darf etwas leiser sein: Ein Formant der Stimme hebt einzelne
          // Obertöne an. Bei einem Ton, der dran ist, muss sie aber eine eigene Schallquelle
          // sein (Stimme, Geschirr): nicht im Lied, alle ersten Teiltöne klar, der Grundton
          // vorn. Eine Scheintaste im Klavierakkord hat keinen eigenen Grundton.
          const quelle = (a) => {
            const klar = this.tonZahl[a] >= Math.min(4, this.tasten[a - TIEFSTE].lang.length);
            if (!e.erwartet) return this.staerke[a] >= se2 - 4;
            if (this.erwartet.has(a) || !klar) return false;
            // Ist die Taste selbst nur Oberton eines klingenden Liedtons (Bass G2 → G3), ist sie keine Quelle
            for (const b of this.erwartet) if (b < a && this.klang[b] && GEIST_OBEN.includes(a - b)) return false;
            return this.h1da[a] ? this.staerke[a] >= se2 - 4 : this.staerke[a] >= se2 + 3;
          };
          // Bei Tönen, die nicht dran sind, auch die Nachbartaste: Eine Stimme liegt oft zwischen zwei Tasten.
          const nachbarn = e.erwartet ? [0] : [0, -1, 1];
          suche: for (const d of GEIST_OBEN) {
            for (const n of nachbarn) {
              const a = e.midi - d + n;
              if (a >= TIEFSTE && this.klang[a] && quelle(a)) {
                e.oberton = true; e.eltern = a; e.geistArt = 'klingt';
                break suche;
              }
            }
          }
          // Unterton nur bei Tönen, die nicht dran sind: Die Oktave über einem echten
          // Klavierton klingt fast genauso laut mit – sonst würde der Ton zum Geist seiner eigenen Oktave.
          if (!e.oberton && !e.erwartet) for (const d of GEIST_UNTEN) {
            const a = e.midi - d;
            if (a <= HOECHSTE && this.klang[a] && this.staerke[a] >= se2 - 3) { e.oberton = true; e.eltern = a; e.geistArt = 'klingt'; break; }
          }
        }
        if (!e.oberton) sicher.push(e);
      }
      neu.sort((a, b) => a.midi - b.midi);
      this.letzte.push(...neu);
    }
    return neu;
  }
}
