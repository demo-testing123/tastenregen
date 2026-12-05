// Combos für die Übungen: Jeder Schritt ohne Fehler zählt weiter, wer genau im Takt
// trifft, bekommt „Perfekt!“. Alle 8 Treffer steigt der Multiplikator (bis ×4).
// Ein falscher Ton oder langes Zögern beendet die Combo. Am Ende: Punkte, Sterne, Rekord.

const PERFEKT = 0.13;   // s: so genau am Moment, in dem die Note die Linie erreicht
const GUT = 0.35;       // s
const ZOEGERN = 1.5;    // s zu spät: Die Combo reißt ab
const MEILENSTEINE = [10, 25, 50, 75, 100, 150, 200];
const PUNKTE = { perfekt: 100, gut: 70, ok: 40 };

export function bewerte(abweichung) {
  if (abweichung >= -PERFEKT - 0.05 && abweichung <= PERFEKT) return 'perfekt';
  if (Math.abs(abweichung) <= GUT) return 'gut';
  return 'ok';
}

export class Combo {
  constructor() {
    this.neu();
  }

  neu() {
    this.punkte = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.zahl = { perfekt: 0, gut: 0, ok: 0 };
    this.fehler = 0;
    this.effekte = [];
    this.funken = [];
    this.puls = 0;
  }

  get faktor() { return Math.min(4, 1 + Math.floor(this.combo / 8)); }
  get schritte() { return this.zahl.perfekt + this.zahl.gut + this.zahl.ok; }

  /** Ein Schritt geschafft. jetzt: Uhrzeit (s), midis: wo die Einblendung erscheint. */
  schritt(abweichung, jetzt, midis = []) {
    const art = bewerte(abweichung);
    this.zahl[art]++;
    if (abweichung > ZOEGERN) {
      if (this.combo >= 5) this.effekte.push({ text: 'Combo vorbei', farbe: '#9aa5c4', t: jetzt, midis, klein: true });
      this.combo = 0;
    }
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    const faktor = this.faktor;
    this.punkte += PUNKTE[art] * faktor;
    this.puls = jetzt;
    const text = { perfekt: 'Perfekt!', gut: 'Gut', ok: 'Ok' }[art];
    const farbe = { perfekt: '#ffd166', gut: '#5ee0a0', ok: '#9aa5c4' }[art];
    this.effekte.push({ text, farbe, t: jetzt, midis });
    if (MEILENSTEINE.includes(this.combo)) {
      this.effekte.push({ text: `Combo ${this.combo}! 🔥`, farbe: '#ff9f43', t: jetzt, gross: true });
      this.funkenregen(jetzt);
    } else if (this.combo > 1 && this.combo % 8 === 0) {
      this.effekte.push({ text: `×${faktor}`, farbe: '#ffd166', t: jetzt, gross: true, kurz: true });
    }
    return art;
  }

  /** Falscher Ton: Die Combo ist vorbei. */
  falsch(jetzt, midi) {
    this.fehler++;
    if (this.combo >= 3) this.effekte.push({ text: 'Combo vorbei', farbe: '#ff6b6b', t: jetzt, midis: [midi], klein: true });
    this.combo = 0;
  }

  funkenregen(jetzt) {
    for (let i = 0; i < 36; i++) {
      const w = Math.random() * Math.PI * 2, v = 120 + Math.random() * 260;
      this.funken.push({ t: jetzt, vx: Math.cos(w) * v, vy: Math.sin(w) * v - 180, farbe: ['#ffd166', '#ff9f43', '#5ee0a0', '#6cc8ff'][i % 4] });
    }
  }

  /** 1–3 Sterne: wenig Fehler und viele genaue Treffer. */
  sterne() {
    const n = this.schritte;
    if (!n) return 0;
    const fehlerQuote = this.fehler / n;
    const genau = (this.zahl.perfekt + this.zahl.gut) / n;
    if (fehlerQuote <= 0.04 && genau >= 0.6) return 3;
    if (fehlerQuote <= 0.12 && genau >= 0.3) return 2;
    return 1;
  }

  /**
   * Zeichnet Punkte, Combo und Einblendungen. lw: die Leinwand (für die Lage der Tasten),
   * Y: Höhe der Trefferlinie.
   */
  zeichne(ctx, lw, W, Y, jetzt) {
    // Anzeige oben rechts
    const pulsA = Math.max(0, 1 - (jetzt - this.puls) / 0.25);
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(this.punkte.toLocaleString('de-DE'), W - 12, 10);
    if (this.combo >= 2) {
      const gr = 14 + 4 * pulsA;
      ctx.font = `700 ${gr}px system-ui, sans-serif`;
      ctx.fillStyle = this.combo >= 25 ? '#ff9f43' : this.combo >= 10 ? '#ffd166' : '#5ee0a0';
      ctx.fillText(`${this.combo >= 10 ? '🔥 ' : ''}Combo ${this.combo}${this.faktor > 1 ? ` ×${this.faktor}` : ''}`, W - 12, 34);
    }
    // Einblendungen über der Linie, bei der Taste
    this.effekte = this.effekte.filter((e) => jetzt - e.t < (e.gross ? (e.kurz ? 0.8 : 1.4) : 0.9));
    for (const e of this.effekte) {
      const alter = jetzt - e.t;
      const a = Math.max(0, 1 - alter / (e.gross ? 1.4 : 0.9));
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      if (e.gross) {
        const s = 1 + 0.25 * Math.max(0, 1 - alter / 0.2);
        ctx.font = `800 ${Math.round(34 * s)}px system-ui, sans-serif`;
        ctx.fillStyle = e.farbe;
        ctx.fillText(e.text, W / 2, Y * 0.42 - alter * 20);
      } else {
        let x = W / 2;
        const tasten = (e.midis || []).map((m) => lw.tasten.get(m)).filter(Boolean);
        if (tasten.length) x = tasten.reduce((s, t) => s + t.x + t.w / 2, 0) / tasten.length;
        x = Math.max(50, Math.min(W - 50, x));
        ctx.font = `${e.klein ? 600 : 800} ${e.klein ? 14 : 18}px system-ui, sans-serif`;
        ctx.fillStyle = e.farbe;
        ctx.fillText(e.text, x, Y - 16 - alter * 60);
      }
    }
    // Funken bei Meilensteinen
    this.funken = this.funken.filter((f) => jetzt - f.t < 1.1);
    for (const f of this.funken) {
      const t = jetzt - f.t;
      ctx.globalAlpha = Math.max(0, 1 - t / 1.1);
      ctx.fillStyle = f.farbe;
      const x = W / 2 + f.vx * t, y = Y * 0.42 + f.vy * t + 420 * t * t;
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    ctx.restore();
  }
}

// Rekorde je Übung (im Browser)
const SCHLUESSEL = 'tastenregen.rekord.';
export function ladeRekord(id) {
  try { return JSON.parse(localStorage.getItem(SCHLUESSEL + id)); } catch { return null; }
}
export function speichereRekord(id, ergebnis) {
  const alt = ladeRekord(id);
  const neu = !alt || ergebnis.punkte > alt.punkte;
  const besser = {
    punkte: Math.max(ergebnis.punkte, alt?.punkte ?? 0),
    sterne: Math.max(ergebnis.sterne, alt?.sterne ?? 0),
    combo: Math.max(ergebnis.combo, alt?.combo ?? 0),
    datum: neu ? Date.now() : alt.datum,
  };
  try { localStorage.setItem(SCHLUESSEL + id, JSON.stringify(besser)); } catch { /* voll */ }
  return neu;
}
export const sterneText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
