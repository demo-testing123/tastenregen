// Zeichnet fallende Noten und die Klaviatur auf eine Canvas.
// Passt nicht der ganze Tonumfang auf den Bildschirm (Handy), folgt der
// sichtbare Ausschnitt der Klaviatur weich den gerade gebrauchten Tasten.
import { istWeiss, notenName } from './notation.js';

export const FARBEN = {
  rechts: ['#4cc9f0', '#8ecae6'],
  links: ['#f8961e', '#f9c74f'],
  richtig: '#57cc99',
  falsch: '#ef476f',
};

// Nummer jeder weißen Taste ab A0 (für schwarze: die der weißen links davon)
const WEISS_NR = new Float32Array(128);
{
  let n = -1;
  for (let m = 0; m < 128; m++) {
    if (istWeiss(m)) n++;
    WEISS_NR[m] = m < 21 ? 0 : n - 12; // 0 = A0
  }
}
const weissNr = (m) => WEISS_NR[m];

function rundRechteck(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function mitAlpha(hex, a) {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

export class Leinwand {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 0;
    this.H = 0;
    this.lo = 48;           // Tonumfang des Liedes
    this.hi = 84;
    this.start = weissNr(48); // sichtbarer Ausschnitt in weißen Tasten (mit Kommastellen)
    this.anzahl = 22;
    this.zielStart = this.start;
    this.zielAnzahl = this.anzahl;
    this.tasten = new Map();
    this.MIN_BREITE = 17;   // schmaler wird eine weiße Taste nicht (Finger, Lesbarkeit)
  }

  /** Tonumfang des Liedes. Passt er nicht ganz, folgt der Ausschnitt den Noten. */
  setzeBereich(lo, hi) {
    lo = Math.max(21, Math.min(lo, 108));
    hi = Math.min(108, Math.max(hi, lo));
    while (hi - lo < 24) { if (lo > 21) lo--; if (hi - lo < 24 && hi < 108) hi++; }
    while (!istWeiss(lo)) lo--;
    while (!istWeiss(hi)) hi++;
    this.lo = lo;
    this.hi = hi;
    this.zielGanz();
    this.start = this.zielStart;
    this.anzahl = this.zielAnzahl;
    this.anordnen();
  }

  get passtGanz() {
    const n = weissNr(this.hi) - weissNr(this.lo) + 1;
    return !this.W || this.W / n >= this.MIN_BREITE;
  }

  zielGanz() {
    this.zielStart = weissNr(this.lo);
    this.zielAnzahl = weissNr(this.hi) - weissNr(this.lo) + 1;
    if (!this.passtGanz) this.zielAnzahl = Math.max(15, this.W / this.MIN_BREITE);
  }

  /** Passen die Tasten lo..hi in normaler Breite auf den Bildschirm? */
  passt(lo, hi) {
    return weissNr(hi) - weissNr(lo) + 3 <= Math.max(15, Math.floor(this.W / this.MIN_BREITE));
  }

  /** Ausschnitt so legen, dass die Tasten lo..hi (gerade gebraucht) zu sehen sind. */
  folge(lo, hi) {
    if (this.passtGanz) { this.zielGanz(); return; }
    const anzahl = Math.max(15, Math.floor(this.W / this.MIN_BREITE));
    const a = weissNr(lo) - 1;
    const b = weissNr(hi) + 2;
    let start;
    if (b - a <= anzahl) {
      // nur verschieben, wenn die gebrauchten Tasten aus dem Bild laufen
      start = this.zielStart;
      if (a < start + 1) start = a - 1;
      if (b > start + anzahl - 1) start = b - anzahl + 1;
      this.zielAnzahl = anzahl;
    } else {
      start = a;
      this.zielAnzahl = b - a; // ausnahmsweise schmaler, damit alles passt
    }
    const min = weissNr(21), max = weissNr(108) + 1 - this.zielAnzahl;
    this.zielStart = Math.max(min, Math.min(max, start));
  }

  /** Weiche Bewegung zum Ziel-Ausschnitt. */
  /** Ausschnitt weiter zum Ziel schieben. true, wenn sich etwas bewegt hat. */
  bewege(dt) {
    const ds = this.zielStart - this.start, da = this.zielAnzahl - this.anzahl;
    if (ds === 0 && da === 0) return false; // nichts zu tun – Tasten nicht neu berechnen
    const k = 1 - Math.exp(-dt / 0.22);
    if (Math.abs(ds) < 0.002 && Math.abs(da) < 0.002) { this.start = this.zielStart; this.anzahl = this.zielAnzahl; }
    else { this.start += ds * k; this.anzahl += da * k; }
    this.anordnen();
    return true;
  }

  /** Farbverläufe hängen nur von der Höhe ab – einmal erzeugen statt in jedem Bild. */
  verlaeufe() {
    const schluessel = `${this.trefferY}|${this.H}|${this.bh}`;
    if (this.vSchluessel === schluessel) return;
    this.vSchluessel = schluessel;
    const { ctx } = this, Y = this.trefferY, H = this.H;
    const v = (y0, y1, stops) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      for (const [p, f] of stops) g.addColorStop(p, f);
      return g;
    };
    this.gHinter = v(0, Y, [[0, '#0a0f1f'], [1, '#151d38']]);
    this.gWeiss = v(Y, H, [[0, '#dfe2ea'], [0.12, '#f7f7fa'], [1, '#ffffff']]);
    this.gSchwarz = v(Y, Y + this.bh, [[0, '#11131a'], [1, '#2b2f3a']]);
    this.gLinie = v(Y - 10, Y, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0.22)']]);
    this.gLinieWarten = v(Y - 10, Y, [[0, 'rgba(255,214,102,0)'], [1, 'rgba(255,214,102,1)']]);
    this.gSchatten = v(Y, Y + 8, [[0, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0)']]);
  }

  groesse() {
    const r = this.c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(200, Math.round(r.width));
    const h = Math.max(150, Math.round(r.height));
    if (this.c.width !== Math.round(w * dpr) || this.c.height !== Math.round(h * dpr)) {
      this.c.width = Math.round(w * dpr);
      this.c.height = Math.round(h * dpr);
    }
    this.dpr = dpr;
    this.W = w;
    this.H = h;
    if (this.passtGanz) { this.zielGanz(); this.start = this.zielStart; this.anzahl = this.zielAnzahl; }
    this.anordnen();
  }

  anordnen() {
    if (!this.W) return;
    const ww = this.W / this.anzahl;
    this.ww = ww;
    this.kh = Math.max(64, Math.min(ww * 5.4, 190, this.H * 0.3));
    this.trefferY = this.H - this.kh;
    this.bw = ww * 0.62;
    this.bh = this.kh * 0.62;
    this.tasten.clear();
    const von = Math.max(21, this.lo - 12), bis = Math.min(108, this.hi + 12);
    for (let m = von; m <= bis; m++) {
      let x, w;
      if (istWeiss(m)) { x = (weissNr(m) - this.start) * ww; w = ww; }
      else { x = (weissNr(m) + 1 - this.start) * ww - this.bw / 2; w = this.bw; }
      if (x + w < -2 || x > this.W + 2) continue;
      this.tasten.set(m, { m, weiss: istWeiss(m), x, w });
    }
  }

  /** Welche Taste liegt an dieser Stelle (CSS-Pixel)? */
  tasteBei(x, y) {
    if (y < this.trefferY) return null;
    if (y < this.trefferY + this.bh) {
      for (const t of this.tasten.values()) if (!t.weiss && x >= t.x && x < t.x + t.w) return t.m;
    }
    for (const t of this.tasten.values()) if (t.weiss && x >= t.x && x < t.x + t.w) return t.m;
    return null;
  }

  zeichne(z) {
    const { ctx } = this;
    const W = this.W, H = this.H;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const Y = this.trefferY;
    const pps = Y / z.sichtSek;
    const zeit = z.zeit;
    this.verlaeufe();

    // Hintergrund mit Bahnen
    ctx.fillStyle = this.gHinter;
    ctx.fillRect(0, 0, W, H);
    for (const t of this.tasten.values()) {
      if (!t.weiss) {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(t.x, 0, t.w, Y);
      } else if (t.m % 12 === 0 || t.m % 12 === 5) {
        ctx.fillStyle = t.m % 12 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(Math.round(t.x), 0, 1, Y);
      }
    }

    // Taktstriche
    if (z.lied) {
      ctx.font = '11px system-ui, sans-serif';
      ctx.textBaseline = 'bottom';
      const takte = z.lied.takte;
      for (let i = 0; i < takte.length; i++) {
        const y = Y - (takte[i] - zeit) * pps;
        if (y > Y + 1) continue;
        if (y < -20) break;
        ctx.fillStyle = 'rgba(255,255,255,0.13)';
        ctx.fillRect(0, Math.round(y), W, 1);
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.fillText(String(i + 1), 6, y - 2);
      }
    }

    const spiel = z.spiel;
    const aktuell = spiel?.aktuell;
    const puls = 0.5 + 0.5 * Math.sin(z.jetzt * 6);
    const klingt = new Map(); // midi -> Farbe (Anhören / Begleitung)

    // Noten
    if (z.lied) {
      const noten = z.lied.noten;
      const ab = zeit - (z.lied.maxDauer || 8) - 0.5;
      let lo = 0, hi = noten.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (noten[mid].t < ab) lo = mid + 1; else hi = mid; }
      const bis = zeit + z.sichtSek + 0.1;
      for (let i = lo; i < noten.length; i++) {
        const n = noten[i];
        if (n.t > bis) break;
        const modus = z.modi[n.spur];
        if (modus === 'aus') continue;
        const taste = this.tasten.get(n.midi);
        if (!taste) continue;
        const farbe = z.farbe(n.spur);
        if (n.t <= zeit && zeit < n.t + n.d && (z.modus === 'anhoeren' || modus === 'zeigen')) klingt.set(n.midi, farbe);
        const unten = Math.min(Y, Y - (n.t - zeit) * pps);
        const oben = Math.max(-4, Y - (n.t + n.d - zeit) * pps);
        if (unten - oben < 1) continue;
        const x = taste.x + (taste.weiss ? 2 : 1);
        const w = taste.w - (taste.weiss ? 4 : 2);
        const r = Math.min(6, w / 3);
        let fuell, rand = null, glanz = 0;
        if (modus === 'zeigen') {
          fuell = mitAlpha(farbe, 0.22);
          rand = mitAlpha(farbe, 0.45);
        } else if (spiel && n.schritt >= 0 && n.schritt < spiel.schritt) {
          fuell = mitAlpha(FARBEN.richtig, 0.5);
        } else if (spiel && n.schritt === spiel.schritt) {
          const getroffen = spiel.getroffen.has(n.midi);
          fuell = getroffen ? FARBEN.richtig : farbe;
          rand = '#ffffff';
          glanz = spiel.wartet ? 8 + 10 * puls : 4;
        } else {
          fuell = mitAlpha(farbe, 0.92);
        }
        if (glanz) {
          // Lichtrand statt Weichzeichner-Schatten (der ist auf Handys teuer)
          ctx.globalAlpha = glanz > 4 ? 0.18 + 0.25 * puls : 0.15;
          ctx.fillStyle = fuell;
          rundRechteck(ctx, x - 3, oben - 3, w + 6, unten - oben + 6, r + 3);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = fuell;
        rundRechteck(ctx, x, oben, w, unten - oben, r);
        ctx.fill();
        if (rand) {
          ctx.lineWidth = modus === 'zeigen' ? 1 : 2;
          ctx.strokeStyle = rand;
          rundRechteck(ctx, x, oben, w, unten - oben, r);
          ctx.stroke();
        }
        // Fingersatz (Fingerübungen): Ziffer im Kreis unten auf der Note, der Name darüber
        let namenUnten = unten - 3;
        if (n.finger && w >= 10 && unten - oben >= 12 && unten > 0) {
          const rk = Math.min(8, w * 0.42, (unten - oben) / 2 - 1);
          const cy = unten - rk - 2;
          ctx.fillStyle = modus === 'ueben' ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.55)';
          ctx.beginPath();
          ctx.arc(x + w / 2, cy, rk, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = `700 ${Math.round(rk * 1.45)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#0a0f1f';
          ctx.fillText(String(n.finger), x + w / 2, cy + 0.5);
          ctx.textAlign = 'left';
          namenUnten = cy - rk - 2;
        }
        if (z.namen !== 'aus' && modus === 'ueben' && w >= 12 && namenUnten - oben >= 12 && unten > 0) {
          const name = notenName(n.midi, { stil: z.namen, be: n.be });
          const fs = Math.min(13, Math.max(8, w * 0.5 - (name.length > 2 ? 1 : 0)));
          ctx.font = `600 ${fs}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = 'rgba(10,15,31,0.85)';
          ctx.fillText(name, x + w / 2, namenUnten);
          ctx.textAlign = 'left';
        }
      }
    }

    // Trefferlinie
    if (spiel?.wartet) {
      ctx.globalAlpha = 0.35 + 0.3 * puls;
      ctx.fillStyle = this.gLinieWarten;
    } else {
      ctx.fillStyle = this.gLinie;
    }
    ctx.fillRect(0, Y - 10, W, 10);
    ctx.globalAlpha = 1;
    ctx.fillStyle = spiel?.wartet ? '#ffd166' : 'rgba(255,255,255,0.55)';
    ctx.fillRect(0, Y - 2, W, 2);

    // Klaviatur
    const erwartet = new Map();
    if (aktuell && z.modus !== 'anhoeren') for (const n of aktuell.noten) erwartet.set(n.midi, z.farbe(n.spur));
    const licht = (m) => {
      const l = z.licht.get(m);
      if (!l || l.bis < z.jetzt) return null;
      return { farbe: l.farbe, a: Math.min(1, (l.bis - z.jetzt) / 0.25) };
    };
    const tasteFarbe = (m) => {
      const l = licht(m);
      if (l) return mitAlpha(l.farbe, 0.55 + 0.45 * l.a);
      if (spiel?.getroffen.has(m) && erwartet.has(m)) return FARBEN.richtig;
      if (erwartet.has(m)) return mitAlpha(erwartet.get(m), (spiel?.wartet ? 0.55 + 0.4 * puls : 0.5));
      if (klingt.has(m)) return mitAlpha(klingt.get(m), 0.75);
      return null;
    };
    // alle weißen Tasten in einem Zug, dann nur die farbigen einzeln
    ctx.fillStyle = this.gWeiss;
    ctx.fillRect(0, Y, W, this.kh);
    for (const t of this.tasten.values()) {
      if (!t.weiss) continue;
      const f = tasteFarbe(t.m);
      if (f) { ctx.fillStyle = f; ctx.fillRect(t.x, Y, t.w, this.kh); }
      ctx.fillStyle = 'rgba(20,24,40,0.35)';
      ctx.fillRect(Math.round(t.x), Y, 1, this.kh);
      if (t.m % 12 === 0 && this.ww >= 13) {
        ctx.font = `${Math.min(11, this.ww * 0.42)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(20,24,40,0.55)';
        ctx.fillText('C' + (Math.floor(t.m / 12) - 1), t.x + t.w / 2, H - 4);
        ctx.textAlign = 'left';
      }
      if (erwartet.has(t.m) && z.namen !== 'aus' && this.ww >= 16) {
        const n = aktuell.noten.find((k) => k.midi === t.m);
        ctx.font = `700 ${Math.min(13, this.ww * 0.45)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(10,15,31,0.9)';
        ctx.fillText(notenName(t.m, { stil: z.namen, be: n?.be }), t.x + t.w / 2, H - (t.m % 12 === 0 && this.ww >= 13 ? 18 : 6));
        ctx.textAlign = 'left';
      }
    }
    for (const t of this.tasten.values()) {
      if (t.weiss) continue;
      ctx.fillStyle = this.gSchwarz;
      rundRechteck(ctx, t.x, Y - 1, t.w, this.bh, 3);
      ctx.fill();
      const f = tasteFarbe(t.m);
      if (f) {
        // auf Schwarz erst hell grundieren, sonst wirkt die Farbe trüb
        ctx.fillStyle = '#e4e8f2';
        rundRechteck(ctx, t.x + 1.5, Y, t.w - 3, this.bh - 3, 3);
        ctx.fill();
        ctx.fillStyle = f;
        ctx.fill();
      }
    }
    // Schatten unter der Trefferlinie
    ctx.fillStyle = this.gSchatten;
    ctx.fillRect(0, Y, W, 8);

    // Ausschnitt-Hinweis: Pfeile, wenn Noten außerhalb liegen
    if (!this.passtGanz && z.lied) {
      const links = weissNr(this.lo) < this.start - 0.5;
      const rechts = weissNr(this.hi) > this.start + this.anzahl - 0.5;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      if (links) { ctx.textAlign = 'left'; ctx.fillText('‹', 4, Y - 18); }
      if (rechts) { ctx.textAlign = 'right'; ctx.fillText('›', W - 4, Y - 18); }
      ctx.textAlign = 'left';
    }

    // Übungen: Punkte, Combo und Einblendungen („Perfekt!“, Meilensteine)
    if (z.combo) z.combo.zeichne(ctx, this, W, Y, z.jetzt);
  }
}
