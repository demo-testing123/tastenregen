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
const HALTEN = 0.05; // so lange warten, bis klar ist, welcher Ton der echte ist

/** Komplexe FFT (Radix 2, vorwärts) auf den eigenen Feldern re/im. */
export class FFT {
  constructor(n) {
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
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
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half;
          const c = this.cos[k], s = this.sin[k];
          const tre = re[l] * c + im[l] * s;
          const tim = -re[l] * s + im[l] * c;
          re[l] = re[j] - tre; im[l] = im[j] - tim;
          re[j] += tre; im[j] += tim;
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

  /** Betrag der letzten `laenge` Werte mit Fenster (Rest mit Nullen aufgefüllt), Bins 0 … n/2-1. */
  betrag(samples, laenge, fenster, out) {
    const m = this.m, re = this.fft.re, im = this.fft.im;
    const off = samples.length - laenge;
    const halb = laenge >> 1;
    for (let k = 0; k < halb; k++) {
      const i = 2 * k;
      re[k] = samples[off + i] * fenster[i];
      im[k] = samples[off + i + 1] * fenster[i + 1];
    }
    for (let k = halb; k < m; k++) { re[k] = 0; im[k] = 0; }
    this.fft.transformiere();
    const skal = 2 / laenge; // ein Sinus der Amplitude A ergibt etwa A (Hann: Faktor 0,5 → 4/N, halbiert durch das Entpacken)
    const n = Math.min(out.length, m);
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
        lang.push({ lo, hi, w: 1 / (1 + 0.25 * (h - 1)) });
      }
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
      this.tasten.push({ m, f0, lang, kurz });
    }

    const feld = (wert) => new Float32Array(128).fill(wert);
    this.staerke = feld(-180);   // langes Fenster, dB
    this.grund = feld(-180);     // stärkster echter Grundton / 1. Oberton, dB
    this.kurzS = feld(-180);     // kurzes Fenster, dB
    this.boden = feld(NaN);
    this.grundBoden = feld(NaN);
    this.kurzBoden = feld(NaN);
    this.ueber = new Uint8Array(128);
    this.tonal = new Uint8Array(128);
    this.klang = new Uint8Array(128);
    this.wieder = new Uint8Array(128);
    this.kandidat = new Float64Array(128).fill(-1e9);
    this.kandRef = new Float32Array(128);
    this.anschlag = new Float64Array(128).fill(-1e9);
    this.teil = new Float32Array(128 * MAXH).fill(-180);
    this.verlaufT = new Float64Array(VERLAUF).fill(-1e9);
    this.verlaufK = Array.from({ length: VERLAUF }, () => new Float32Array(128).fill(-180));
    this.verlaufTeil = Array.from({ length: VERLAUF }, () => new Float32Array(128 * MAXH).fill(-180));
    this.verlaufPos = 0;
    this.minTeil = new Float32Array(MAXH);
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
  }

  /** Ist Taste m kräftig genug und nicht nur Übersprechen einer Nachbartaste? */
  stark(m, maxS) {
    const s = this.staerke[m];
    if (s < maxS - this.abstandMax) return false;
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

    this.fftLang.betrag(samples, this.fenster, this.wLang, this.magLang);
    this.fftKurz.betrag(samples, this.kurz, this.wKurz, this.magKurz);
    const mL = this.magLang, mK = this.magKurz;

    let maxS = -180;
    for (const taste of this.tasten) {
      const m = taste.m;
      let summe = 0, g = 0, ton = 0;
      for (let h = 0; h < taste.lang.length; h++) {
        const t = taste.lang[h];
        const p = spitze(mL, t.lo, t.hi);
        summe += t.w * p;
        if (h < 2) {
          if (p > g) g = p;
          // echter Ton = schmale Spitze (kein Rauschen, kein Hammergeräusch)
          if (p > 3.2 * umgebung(mL, t.lo, t.hi) && p > ton) ton = p;
        }
      }
      this.tonal[m] = ton > 0 && ton >= 0.5 * g ? 1 : 0;
      let kurz = 0;
      for (let j = 0; j < taste.kurz.length; j++) {
        const t = taste.kurz[j];
        const p = spitze(mK, t.lo, t.hi);
        kurz += t.w * p;
        this.teil[m * MAXH + j] = db(p);
      }
      const s = db(summe);
      this.staerke[m] = s;
      this.grund[m] = db(g);
      this.kurzS[m] = db(kurz);
      if (s > maxS) maxS = s;
    }
    this.maxStaerke = maxS;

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
      if (anstieg >= this.schwelleAnstieg && breit >= 0.34 && k - this.kurzBoden[m] >= this.schwelleBoden) {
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
          s - this.boden[m] >= this.schwelleBoden &&
          this.tonal[m] && g - this.grundBoden[m] >= this.schwelleGrund && g >= s - 12 &&
          this.stark(m, maxS) &&
          this.pegel > this.pegelTor) {
        this.anschlag[m] = zeit;
        this.wartend.push({
          midi: m, t: this.kandidat[m], bestaetigt: zeit, staerke: s, ref: this.kandRef[m], zuwachs: 0,
          oberton: false, deutlich: true, wieder: !!this.wieder[m], eltern: null,
        });
      }
      this.klang[m] = s - this.boden[m] >= this.schwelleBoden ? 1 : 0;
    }

    // Verlauf für die nächsten Messungen merken
    const p = this.verlaufPos;
    this.verlaufT[p] = zeit;
    this.verlaufK[p].set(this.kurzS);
    this.verlaufTeil[p].set(this.teil);
    this.verlaufPos = (p + 1) % VERLAUF;

    // Bestätigte Anschläge kurz halten, dann Geister (Obertöne/Untertöne eines
    // anderen, gleichzeitig angeschlagenen Tons) markieren und herausgeben.
    const neu = [];
    const bleiben = [];
    for (const e of this.wartend) {
      if (zeit - e.bestaetigt < HALTEN - 1e-6) { bleiben.push(e); continue; }
      // Nach der Haltezeit muss der Ton noch da sein. Beim erneuten Anschlag eines
      // Nachbartons „verschmiert“ das Spektrum sonst kurz zu einem Scheinton.
      if (this.stark(e.midi, maxS) && this.staerke[e.midi] - this.boden[e.midi] >= this.schwelleBoden) neu.push(e);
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
          // a ist lauter und bekam beim Anschlag mindestens halb so viel Energie dazu
          let geist = ((oben && vorsprung >= 6) || (unten && vorsprung >= 2)) && a.zuwachs >= 0.5 * e.zuwachs;
          // e klang schon und steigt nur, weil a deutlich kräftiger neu dazukam
          if (!geist && e.wieder && a.zuwachs >= 1.5 * e.zuwachs) geist = true;
          if (geist) { e.oberton = true; e.eltern = a.midi; break; }
        }
        if (!e.oberton) sicher.push(e);
      }
      neu.sort((a, b) => a.midi - b.midi);
      this.letzte.push(...neu);
    }
    return neu;
  }
}
