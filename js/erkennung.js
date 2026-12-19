// Tonerkennung fürs Mikrofon – wenn möglich im Hintergrund:
//   Mikrofon → AudioWorklet (Audio-Thread, 25-ms-Stücke) → Worker (Hörer) → Seite
// So bremst das Zeichnen die Messung nicht, und es geht kein Ton verloren, wenn
// der Bildschirm kurz hakt. Ohne AudioWorklet oder Modul-Worker (ältere Browser)
// rechnet der Hörer wie bisher im Hauptthread.
//
// Nach außen sieht beides gleich aus: pegel, statistik, klavierListe, pegelArt,
// protokoll, rechenzeit, setzeErwartet(), setzeEmpfindlichkeit(), lerneKlavier(), neuEinpegeln().
import { Hoerer } from './hoeren.js';

const jetztSek = () => performance.now() / 1000;

export class Erkennung {
  /**
   * einst: { empf, nurKlavier, kabel, pegelArt, klavierListe }
   * beiErgebnis({ ev, spitze }): neue Anschläge (Zeiten in performance.now()/1000)
   */
  constructor(ctx, quelle, einst, beiErgebnis) {
    this.ctx = ctx;
    this.quelle = quelle;
    this.einst = { ...einst, klavierListe: [...(einst.klavierListe || [])] };
    this.beiErgebnis = beiErgebnis;
    this.imHintergrund = false;
    this.rechenzeit = undefined;
    this.ausgelassen = 0;
    this._pegel = -120;
    this._statistik = [];
    this._protokoll = null;
    this.erwartet = null;
    this.ziel = null;
    this.erwartetText = '';
  }

  get fenster() { return Math.pow(2, Math.round(Math.log2(this.ctx.sampleRate * 0.17))); }
  get pegelArt() { return this.einst.pegelArt; }
  get pegel() { return this.lokal ? this.lokal.pegel : this._pegel; }
  get statistik() { return this.lokal ? this.lokal.statistik : this._statistik; }
  get klavierListe() { return this.lokal ? this.lokal.klavierListe : this.einst.klavierListe; }
  get protokoll() { return this._protokoll; }
  set protokoll(wert) {
    this._protokoll = wert;
    if (this.lokal) this.lokal.protokoll = wert;
    else this.worker?.postMessage({ art: 'protokoll', an: !!wert });
  }

  async starte() {
    try {
      await this.starteHintergrund();
      this.imHintergrund = true;
    } catch {
      this.stoppeHintergrund();
      this.starteLokal();
    }
  }

  // ---------- im Hintergrund (AudioWorklet + Worker) ----------
  async starteHintergrund() {
    if (!this.ctx.audioWorklet || typeof Worker === 'undefined' || typeof AudioWorkletNode === 'undefined') throw new Error('nicht verfügbar');
    await this.ctx.audioWorklet.addModule(new URL('./mikro-worklet.js', import.meta.url));
    const worker = new Worker(new URL('./hoerer-worker.js', import.meta.url), { type: 'module' });
    this.worker = worker;
    const kanal = new MessageChannel();
    await new Promise((fertig, fehler) => {
      const zeit = setTimeout(() => fehler(new Error('Worker antwortet nicht')), 4000);
      worker.onerror = () => { clearTimeout(zeit); fehler(new Error('Worker geht nicht')); };
      worker.onmessage = (e) => { if (e.data.art === 'bereit') { clearTimeout(zeit); fertig(); } };
      worker.postMessage({ art: 'neu', sr: this.ctx.sampleRate, port: kanal.port2, ...this.einst }, [kanal.port2]);
    });
    worker.onerror = null;
    worker.onmessage = (e) => this.empfange(e.data);
    const hop = Math.round(this.ctx.sampleRate * 0.025);
    this.knoten = new AudioWorkletNode(this.ctx, 'tastenregen-mikro', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { hop } });
    this.knoten.port.postMessage({ port: kanal.port1 }, [kanal.port1]);
    // Ohne Weg zum Ausgang rechnen manche Browser den Knoten nicht – also stumm anschließen
    this.stumm = this.ctx.createGain();
    this.stumm.gain.value = 0;
    this.quelle.connect(this.knoten);
    this.knoten.connect(this.stumm);
    this.stumm.connect(this.ctx.destination);
    this.sendeZeit();
    this.zeitUhr = setInterval(() => this.sendeZeit(), 2000);
  }

  /** Audio-Uhr und Uhr der Seite abgleichen (die Anschläge kommen in Seitenzeit zurück). */
  sendeZeit() {
    let versatz;
    const ts = this.ctx.getOutputTimestamp?.();
    if (ts && ts.performanceTime) versatz = ts.performanceTime / 1000 - ts.contextTime;
    else versatz = jetztSek() - this.ctx.currentTime;
    this.worker?.postMessage({ art: 'zeit', versatz });
  }

  empfange(d) {
    if (d.art === 'ausgelassen') { this.ausgelassen++; this.beiErgebnis({ ev: [], spitze: d.spitze }); return; }
    if (d.art !== 'ergebnis') return;
    this._pegel = d.pegel;
    this.rechenzeit = this.rechenzeit === undefined ? d.ms : 0.95 * this.rechenzeit + 0.05 * d.ms;
    if (d.statistik.length) {
      this._statistik.push(...d.statistik);
      const grenze = jetztSek() - 60;
      while (this._statistik.length && this._statistik[0].zeit < grenze) this._statistik.shift();
    }
    if (this._protokoll && d.protokoll) this._protokoll.push(...d.protokoll);
    this.einst.klavierListe = d.klavierListe;
    this.beiErgebnis({ ev: d.ev, spitze: d.spitze });
  }

  stoppeHintergrund() {
    clearInterval(this.zeitUhr);
    try { if (this.knoten) this.quelle.disconnect(this.knoten); } catch { /* schon getrennt */ }
    this.knoten?.disconnect();
    this.stumm?.disconnect();
    this.worker?.terminate();
    this.knoten = this.stumm = this.worker = null;
  }

  // ---------- im Hauptthread (Rückfall) ----------
  neuerLokalerHoerer() {
    const h = new Hoerer(this.ctx.sampleRate);
    h.setzeEmpfindlichkeit(this.einst.empf);
    h.nurKlavier = this.einst.nurKlavier;
    h.kabel = !!this.einst.kabel;
    h.pegelArt = this.einst.pegelArt;
    h.setzeKlavier(this.einst.klavierListe);
    h.protokoll = this._protokoll;
    return h;
  }

  starteLokal() {
    this.lokal = this.neuerLokalerHoerer();
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = this.lokal.fenster;
    analyser.smoothingTimeConstant = 0;
    this.quelle.connect(analyser);
    this.analyser = analyser;
    const buf = new Float32Array(analyser.fftSize);
    const neu = Math.round(this.ctx.sampleRate * 0.025);
    this.uhr = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let spitze = 0;
      for (let i = buf.length - neu; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > spitze) spitze = a; }
      this.lokal.erwartet = this.erwartet;
      this.lokal.ziel = this.ziel;
      const t0 = performance.now();
      const ev = this.lokal.verarbeite(buf, jetztSek());
      const ms = performance.now() - t0;
      this.rechenzeit = this.rechenzeit === undefined ? ms : 0.95 * this.rechenzeit + 0.05 * ms;
      this.beiErgebnis({ ev, spitze });
    }, 25);
  }

  // ---------- Steuerung ----------
  /** Was im Lied gerade dran ist (Set oder null). Nur bei Änderung an den Worker. */
  setzeErwartet(erwartet, ziel) {
    this.erwartet = erwartet;
    this.ziel = ziel;
    if (!this.worker) return;
    const e = erwartet ? [...erwartet] : null, z = ziel ? [...ziel] : null;
    const text = JSON.stringify([e, z]);
    if (text === this.erwartetText) return;
    this.erwartetText = text;
    this.worker.postMessage({ art: 'erwartet', erwartet: e, ziel: z });
  }

  setzeEmpfindlichkeit(wert) {
    this.einst.empf = wert;
    if (this.lokal) this.lokal.setzeEmpfindlichkeit(wert);
    else this.worker?.postMessage({ art: 'empf', wert });
  }

  set nurKlavier(wert) {
    this.einst.nurKlavier = wert;
    if (this.lokal) this.lokal.nurKlavier = wert;
    else this.worker?.postMessage({ art: 'nurKlavier', wert });
  }

  /** Klavier per Kabel: Ein Digitalpiano darf beim Loslassen sofort verstummen. */
  get kabel() { return !!this.einst.kabel; }
  set kabel(wert) {
    this.einst.kabel = wert;
    if (this.lokal) this.lokal.kabel = wert;
    else this.worker?.postMessage({ art: 'kabel', wert });
  }

  lerneKlavier(wert) {
    if (this.lokal) { this.lokal.lerneKlavier(wert); return; }
    if (!Number.isFinite(wert)) return;
    this.einst.klavierListe = [...this.einst.klavierListe, wert].slice(-16);
    this.worker?.postMessage({ art: 'lerne', wert });
  }

  /** Neu einpegeln: frischer Hörer, gelernter Klavierpegel vergessen. */
  neuEinpegeln() {
    this.einst.klavierListe = [];
    this.erwartetText = '';
    if (this.lokal) { this.lokal = this.neuerLokalerHoerer(); return; }
    this.worker?.postMessage({ art: 'neu', sr: this.ctx.sampleRate, ...this.einst });
    this._statistik = [];
  }

  stoppe() {
    clearInterval(this.uhr);
    try { if (this.analyser) this.quelle.disconnect(this.analyser); } catch { /* schon getrennt */ }
    this.stoppeHintergrund();
    this.lokal = null;
  }
}
