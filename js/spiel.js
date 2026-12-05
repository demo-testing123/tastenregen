// Spielzustand: wo im Lied man ist, was als Nächstes gespielt werden muss,
// Warten an der Trefferlinie und das Wiederfinden der Stelle.

export const VORLAUF = 2.0; // Sekunden Liedzeit, bevor die erste Note ankommt
export const FRUEH = 0.6;   // so viele echte Sekunden vor der Linie zählt ein Ton schon
const AKTIV_SEK = 4;        // Mikrofon: so lange nach dem letzten Treffer gelten falsche Töne als Fehler
// Halbtonabstände, in denen Obertöne eines Tons andere Tasten „anregen“
const VERWANDT = new Set([0, 7, 12, 16, 19, 22, 24, 26, 28, 31, 34, 36, -12, -19, -24, -28, -31]);

export class Spiel {
  /**
   * lied: { noten, takte, spuren, ... }
   * modi: je Spur 'ueben' | 'zeigen' | 'aus'
   */
  constructor(lied, modi, { stelleFinden = true, nachsichtig = true } = {}) {
    this.lied = lied;
    this.modi = modi;
    this.stelleFinden = stelleFinden;
    this.nachsichtig = nachsichtig;
    this.fehler = 0;
    this.fehlerSerie = 0;
    this.getroffen = new Set();
    this.ersterTreffer = null;
    this.letzterTreffer = -Infinity;
    this.sperre = { bis: -Infinity, midis: new Set() };
    this.verlauf = [];
    this.wartet = false;
    this.wartetSeit = null;
    this.tempo = 1; // vom Spiel gesetzt: Liedsekunden je echter Sekunde
    // Für Combos (Übungen): melde({ art: 'schritt', abweichung, midis }) bzw. ({ art: 'fehler', midi })
    // abweichung = Sekunden zwischen Anschlag und dem Moment, in dem die Note die Linie erreicht (– = zu früh)
    this.melde = null;
    this.gesprungen = false;
    this.baueSchritte();
    this.zeit = (this.schritte[0]?.t ?? 0) - VORLAUF;
    this.schritt = 0;
  }

  baueSchritte() {
    const schritte = [];
    let akt = null;
    for (const n of this.lied.noten) {
      n.schritt = -1;
      if (this.modi[n.spur] !== 'ueben') continue;
      if (akt && n.t - akt.t < 0.035) {
        akt.noten.push(n);
      } else {
        akt = { t: n.t, noten: [n] };
        schritte.push(akt);
      }
    }
    schritte.forEach((s, i) => {
      s.midis = new Set(s.noten.map((n) => n.midi));
      for (const n of s.noten) n.schritt = i;
    });
    this.schritte = schritte;
  }

  /** Spuren neu zuordnen (z. B. andere Hand), Position bleibt erhalten. */
  setzeModi(modi) {
    this.modi = modi;
    const t = this.schritte[this.schritt]?.t ?? this.zeit;
    this.baueSchritte();
    this.schritt = this.indexAb(Math.min(t, this.zeit + 1e-6) - 1e-6);
    this.getroffen.clear();
    this.ersterTreffer = null;
  }

  get aktuell() { return this.schritte[this.schritt] || null; }
  get fertig() { return this.schritt >= this.schritte.length; }

  indexAb(t) {
    let lo = 0, hi = this.schritte.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.schritte[mid].t < t) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  taktVon(t) {
    const takte = this.lied.takte;
    let lo = 0, hi = takte.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (takte[mid] <= t + 1e-6) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  }

  get takt() {
    const s = this.aktuell;
    return this.taktVon(s ? Math.max(s.t, this.zeit) : this.zeit);
  }

  /** Zeit läuft weiter. modus: 'warten' oder 'anhoeren'. jetzt: Uhrzeit in s. */
  tick(dt, modus, jetzt = 0) {
    if (modus === 'anhoeren') {
      this.zeit += dt;
      this.wartet = false;
      while (this.aktuell && this.aktuell.t <= this.zeit) this.schritt++;
      return;
    }
    const s = this.aktuell;
    const z = this.zeit + dt;
    if (s && z >= s.t) {
      if (!this.wartet || this.wartetSeit === null) {
        // Zeitpunkt, an dem die Note die Linie erreicht hat (genauer als der Takt der Bildwiederholung)
        const rest = this.tempo > 0 ? (s.t - this.zeit) / this.tempo : 0;
        this.wartetSeit = jetzt - Math.max(0, dt / Math.max(1e-6, this.tempo) - rest);
      }
      this.zeit = Math.max(this.zeit, s.t);
      this.wartet = true;
    } else {
      this.zeit = z;
      this.wartet = false;
      this.wartetSeit = null;
    }
    // Mikrofon: Bei Akkorden reicht nach kurzer Zeit die Hälfte der Töne.
    if (s && this.nachsichtig && this.ersterTreffer !== null && s.midis.size > 1 && jetzt - this.ersterTreffer > 0.45) {
      const { getroffen, gesamt } = this.klassen(s);
      if (getroffen >= Math.ceil(gesamt / 2)) this.weiter(jetzt, true);
    }
  }

  /** Tonnamen (Oktaven zusammengefasst) eines Schritts: wie viele getroffen? */
  klassen(s) {
    const k = new Map();
    for (const m of s.midis) k.set(m % 12, k.get(m % 12) || this.getroffen.has(m));
    let getroffen = 0;
    for (const v of k.values()) if (v) getroffen++;
    return { getroffen, gesamt: k.size };
  }

  komplett(s) {
    if ([...s.midis].every((m) => this.getroffen.has(m))) return true;
    // Mikrofon: Oktaven sind kaum zu unterscheiden – je Tonname reicht ein Treffer.
    if (!this.nachsichtig) return false;
    const { getroffen, gesamt } = this.klassen(s);
    return getroffen === gesamt;
  }

  /**
   * Eine gespielte Taste. quelle: 'mikro' | 'midi' | 'tastatur'.
   * oberton: vom Mikrofon als möglicher Oberton eines anderen Tons markiert –
   * zählt weder als Treffer noch als Fehler.
   * Rückgabe { art: 'weiter'|'teil'|'falsch'|'begleitung'|'zufrueh'|'ignoriert'|'ende', sprung? }
   */
  eingabe(midi, jetzt, { quelle = 'tastatur', oberton = false, eltern = null, deutlich = true, beginn = jetzt } = {}) {
    const s = this.aktuell;
    if (!s) return { art: 'ende' };
    const mikro = quelle === 'mikro';
    // Nachklang des gerade gespielten Akkords darf nicht gleich wieder zählen
    if (mikro && beginn < this.sperre.bis && this.sperre.midis.has(midi)) return { art: 'ignoriert' };
    if (oberton) {
      // Möglicher Oberton eines anderen Tons. Er zählt nur, wenn er gerade an
      // der Linie gebraucht wird und der andere Ton auch gespielt werden soll
      // (z. B. Oktave zwischen beiden Händen) – sonst wäre es ein Zufallstreffer.
      const anDerLinie = s.t - this.zeit <= 0.15 * this.tempo;
      const elternPasst = eltern !== null && (s.midis.has(eltern) || this.getroffen.has(eltern) || this.gehoertZurBegleitung(eltern, 0.5));
      if (!(s.midis.has(midi) && anDerLinie && elternPasst)) return { art: 'ignoriert' };
    }
    if (s.midis.has(midi)) {
      this.merke(midi, jetzt);
      // Noch weit über der Linie? Dann war es (z. B.) die andere Hand oder zu früh.
      if (s.t - this.zeit > FRUEH * this.tempo) return { art: 'zufrueh' };
      this.getroffen.add(midi);
      if (this.ersterTreffer === null) this.ersterTreffer = jetzt;
      this.letzterTreffer = jetzt;
      this.fehlerSerie = 0;
      if (this.komplett(s)) {
        this.weiter(jetzt, mikro, beginn);
        return { art: 'weiter' };
      }
      return { art: 'teil' };
    }
    // Leise Nebentöne vom Mikrofon sind meist Obertöne oder Nachklang – kein Fehler.
    if (mikro && !deutlich) return { art: 'ignoriert' };
    this.merke(midi, jetzt);
    if (this.gehoertZurBegleitung(midi)) return { art: 'begleitung' };
    // Durch Obertöne erklärbar? Dann kein Fehler und kein Anlass, die Stelle zu suchen.
    // (Der Ton bleibt im Verlauf, damit eine Suche ihn mit vergleichen kann.)
    if (mikro && this.erklaerbar(midi)) return { art: 'ignoriert' };
    // Mikrofon: Als Fehler zählt nur, was beim Spielen passiert. Wartet das Spiel
    // schon länger ohne Treffer, sind es eher Stimmen oder Geräusche im Raum.
    // (Für das Wiederfinden der Stelle zählt der Ton trotzdem.)
    const zaehlt = !mikro || jetzt - this.letzterTreffer < AKTIV_SEK;
    if (zaehlt) this.fehler++;
    if (zaehlt && this.melde) this.melde({ art: 'fehler', midi });
    this.fehlerSerie++;
    const sprung = this.stelleFinden ? this.sucheStelle() : null;
    return { art: zaehlt || sprung ? 'falsch' : 'ignoriert', sprung };
  }

  weiter(jetzt, mikro, beginn = jetzt) {
    // Das Mikrofon braucht etwas, bis ein Ton sicher erkannt ist. Hat das Spiel
    // in dieser Zeit an der Linie gewartet, holt es die Zeit wieder auf, damit
    // man im Takt weiterspielen kann.
    const fertigerSchritt = this.aktuell;
    // Wann hat (oder hätte) die Note die Linie erreicht? Für die Bewertung „Perfekt / Gut / Ok“
    if (this.melde && fertigerSchritt) {
      const ankunft = this.wartet && this.wartetSeit !== null
        ? this.wartetSeit
        : jetzt + Math.max(0, fertigerSchritt.t - this.zeit) / Math.max(1e-6, this.tempo);
      this.melde({ art: 'schritt', abweichung: beginn - ankunft, midis: [...fertigerSchritt.midis], index: this.schritt });
    }
    if (this.wartet && this.wartetSeit !== null) {
      const verloren = jetzt - Math.max(beginn, this.wartetSeit);
      // höchstens bis zur nächsten Note – sonst stünde sie beim Warten unter der Linie
      const naechste = this.schritte[this.schritt + 1];
      if (verloren > 0) this.zeit = Math.min(this.zeit + Math.min(0.4, verloren) * this.tempo, naechste ? naechste.t : Infinity);
    }
    this.schritt++;
    this.getroffen.clear();
    this.ersterTreffer = null;
    this.fehlerSerie = 0;
    this.wartet = false;
    this.wartetSeit = null;
    // Nachklang des eben gespielten Akkords darf nicht gleich den nächsten Schritt auslösen.
    this.sperre = mikro && fertigerSchritt ? { bis: beginn + 0.1, midis: fertigerSchritt.midis } : { bis: -Infinity, midis: new Set() };
  }

  /** Index der ersten Note, die zur Zeit t noch klingen kann (Noten sind nach Zeit sortiert). */
  notenAb(t) {
    const noten = this.lied.noten;
    const ab = t - (this.lied.maxDauer ?? 8);
    let lo = 0, hi = noten.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (noten[mid].t < ab) lo = mid + 1; else hi = mid; }
    return lo;
  }

  /**
   * Mikrofon: Welche Töne darf man jetzt spielen? Der aktuelle Schritt und die
   * Noten kurz davor und danach (beide Hände). Alles andere prüft die
   * Tonerkennung strenger – so lösen Geräusche und Obertöne kaum etwas aus.
   */
  erwarteteToene(vorSek = 1.2, nachSek = 0.6) {
    const set = new Set(this.aktuell ? this.aktuell.midis : []);
    const noten = this.lied.noten;
    const tempo = Math.max(0.2, this.tempo);
    const von = this.zeit - nachSek * tempo;
    const bis = Math.max(this.zeit, this.aktuell ? this.aktuell.t : -Infinity) + vorSek * tempo;
    for (let i = this.notenAb(von); i < noten.length; i++) {
      const n = noten[i];
      if (n.t > bis) break;
      // auch gehaltene Töne (Bass mit Pedal): Ihre Obertöne sind kein Geräusch
      if ((n.t >= von || n.t + Math.min(n.d, 3) >= this.zeit) && this.modi[n.spur] !== 'aus') set.add(n.midi);
    }
    return set;
  }

  /** Mikrofon: aktueller und nächster Schritt – nach diesen Tönen hört die Erkennung gezielt. */
  zielToene() {
    const set = new Set(this.aktuell ? this.aktuell.midis : []);
    const naechster = this.schritte[this.schritt + 1];
    if (naechster) for (const m of naechster.midis) set.add(m);
    return set;
  }

  /** Andere Hand (nur angezeigt) gerade dran? Dann ist das kein Fehler. */
  gehoertZurBegleitung(midi, fenster = 1.2) {
    const noten = this.lied.noten;
    for (let i = this.notenAb(this.zeit - fenster); i < noten.length; i++) {
      const n = noten[i];
      if (n.t > this.zeit + fenster) break;
      if (n.midi === midi && this.modi[n.spur] !== 'ueben' && n.t + Math.min(n.d, 2) > this.zeit - fenster) return true;
    }
    return false;
  }

  /**
   * Mikrofon: Ist ein „falscher“ Ton durch Obertöne von Noten erklärbar, die
   * gerade gespielt werden sollen oder noch klingen? Dann zählt er nicht als Fehler.
   */
  erklaerbar(midi) {
    const noten = this.lied.noten;
    for (let i = this.notenAb(this.zeit - 0.4); i < noten.length; i++) {
      const n = noten[i];
      if (n.t > this.zeit + 0.6) break;
      if (this.modi[n.spur] === 'aus' || n.t + Math.min(n.d, 3) < this.zeit - 0.4) continue;
      if (VERWANDT.has(midi - n.midi)) return true;
      // im Bass verschwimmen Nachbartasten
      if (n.midi < 55 && Math.abs(midi - n.midi) <= 2) return true;
    }
    return false;
  }

  merke(midi, jetzt) {
    const letzte = this.verlauf[this.verlauf.length - 1];
    if (letzte && jetzt - letzte.t < 0.08) letzte.noten.add(midi);
    else this.verlauf.push({ t: jetzt, noten: new Set([midi]) });
    if (this.verlauf.length > 16) this.verlauf.shift();
  }

  /**
   * Spielt man woanders im Lied weiter, passen die letzten vier gespielten
   * Töne zu vier aufeinanderfolgenden Schritten. Dann springt das Spiel dorthin.
   */
  sucheStelle() {
    const K = 4;
    if (this.fehlerSerie < 3 || this.verlauf.length < K) return null;
    const g = this.verlauf.slice(-K);
    if (g[K - 1].t - g[0].t > 12) return null;
    let bestes = null;
    for (let p = 0; p + K <= this.schritte.length; p++) {
      let passt = true;
      for (let k = 0; k < K && passt; k++) {
        const s = this.schritte[p + k];
        passt = [...g[k].noten].some((m) => s.midis.has(m));
      }
      if (!passt) continue;
      const ziel = p + K;
      if (bestes === null || Math.abs(ziel - this.schritt) < Math.abs(bestes - this.schritt)) bestes = ziel;
    }
    if (bestes === null || bestes === this.schritt) return null;
    const korrektur = Math.min(this.fehler, this.fehlerSerie);
    this.fehler -= korrektur;
    this.springeZu(bestes, 0.4 * FRUEH * this.tempo);
    return { schritt: bestes, takt: this.takt };
  }

  springeZu(index, vorlauf = VORLAUF) {
    this.gesprungen = true;
    this.schritt = Math.max(0, Math.min(this.schritte.length, index));
    const s = this.aktuell;
    const vorher = this.schritte[this.schritt - 1];
    if (s) this.zeit = Math.max(vorher ? vorher.t : -Infinity, s.t - vorlauf);
    else this.zeit = this.lied.dauer;
    this.getroffen.clear();
    this.ersterTreffer = null;
    this.fehlerSerie = 0;
    this.wartet = false;
    this.wartetSeit = null;
  }

  /** An den Anfang eines Taktes (1-basiert). */
  springeZuTakt(nr) {
    this.gesprungen = true;
    const takte = this.lied.takte;
    const k = Math.max(1, Math.min(takte.length, nr));
    const tb = takte[k - 1];
    this.schritt = this.indexAb(tb - 1e-6);
    this.zeit = tb - (k === 1 ? VORLAUF : 1.0);
    if (k === 1 && this.schritte[0]) this.zeit = Math.min(this.zeit, this.schritte[0].t - VORLAUF);
    this.getroffen.clear();
    this.ersterTreffer = null;
    this.fehlerSerie = 0;
    this.wartet = false;
    this.wartetSeit = null;
  }

  /** Zu einer Liedzeit springen (Fortschrittsbalken, gespeicherter Stand). */
  springeZuZeit(t, vorlauf = 1.0) {
    this.gesprungen = true;
    this.schritt = this.indexAb(t - 1e-6);
    const s = this.aktuell;
    this.zeit = s ? s.t - vorlauf : t;
    const vorher = this.schritte[this.schritt - 1];
    if (vorher && this.zeit < vorher.t) this.zeit = vorher.t;
    this.getroffen.clear();
    this.ersterTreffer = null;
    this.fehlerSerie = 0;
    this.wartet = false;
    this.wartetSeit = null;
  }
}
