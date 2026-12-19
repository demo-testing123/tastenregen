// Prüfungen für Tastenregen. Läuft im Browser (test.html).
import { leseNote, notenName, leseNotation } from './notation.js';
import { leseMidi, midiZuLied } from './midi.js';
import { EINGEBAUT, bereiteVor, ladeEingebaut } from './lieder.js';
import { Hoerer, FFT, RFFT } from './hoeren.js';
import { Spiel, VORLAUF } from './spiel.js';
import { schreibeWav, leseWav } from './aufnahme.js';
import { UEBUNGEN } from './uebungen.js';
import { Combo, bewerte } from './combo.js';
import { klavier, klavierNote, zufall, hoereAb, vergleiche, Pegelregelung, mitPegelregelung, uebersteuert, stimme, summen, geraeusche, mische } from './testklang.js';

const ergebnisse = [];
const ausgabe = document.getElementById('ausgabe');
const zusammenfassung = document.getElementById('zusammenfassung');

function zeige(name, ok, detail = '') {
  ergebnisse.push({ name, ok, detail });
  const tr = document.createElement('tr');
  tr.className = ok ? 'ok' : 'fehler';
  tr.innerHTML = `<td>${ok ? '✔' : '✘'}</td><td>${name}</td><td>${detail}</td>`;
  ausgabe.appendChild(tr);
}
const pause = () => new Promise((r) => setTimeout(r, 0));
const runde = (x, n = 2) => (Number.isFinite(x) ? x.toFixed(n) : String(x));
const namen = (liste) => liste.map((m) => notenName(m, { mitOktave: true })).join(' ');

const FILTER = new URLSearchParams(location.search).get('nur');

async function pruefe(name, fn) {
  if (FILTER && !name.toLowerCase().includes(FILTER.toLowerCase()) && !/einlesen/.test(name)) return;
  await pause();
  try {
    const r = await fn();
    if (r === true || r === undefined) zeige(name, true);
    else if (r && typeof r === 'object') zeige(name, !!r.ok, r.detail || '');
    else zeige(name, false, String(r));
  } catch (e) {
    zeige(name, false, 'Fehler: ' + e.message);
    console.error(e);
  }
}

// ---------- Hilfen für die Simulation mit Mikrofon ----------
const SR = 48000;

function hoerTest(noten, { sr = SR, seed = 3, rauschen = 0.0005, empf = 5, raum = true, pegel = 0.2, bearbeite = null, nachlauf = 1.2 } = {}) {
  const gesamt = Math.max(...noten.map((n) => n.t + n.d)) + nachlauf;
  let audio = klavier(sr, noten, gesamt, { seed, rauschen, raum, pegel });
  if (bearbeite) audio = bearbeite(audio, sr);
  const h = new Hoerer(sr);
  h.setzeEmpfindlichkeit(empf);
  const ev = hoereAb(h, audio, sr);
  return vergleiche(noten, ev);
}

function folge(midis, { abstand = 0.5, dauer = 0.45, start = 1.0, vel = 90 } = {}) {
  return midis.map((m, i) => ({ midi: m, t: start + i * abstand, d: dauer, vel }));
}

function bericht(r) {
  return `Treffer ${r.treffer}, verpasst ${r.verpasst.length}${r.verpasst.length ? ' (' + namen(r.verpasst.map((n) => n.midi)) + ')' : ''}, ` +
    `Fehlalarm deutlich ${r.extraEcht.length}${r.extraEcht.length ? ' (' + namen(r.extraEcht.slice(0, 12).map((e) => e.midi)) + (r.extraEcht.length > 12 ? ' …' : '') + ')' : ''}, ` +
    `davon im Spiel als Fehler: ${r.unerklaert.length}${r.unerklaert.length ? ' (' + namen(r.unerklaert.slice(0, 8).map((e) => e.midi)) + ')' : ''}, ` +
    `leise ${r.extraLeise.length}, Oberton ${r.extra.length - r.extraEcht.length - r.extraLeise.length}, ` +
    `falsche Wiederholung ${r.doppelt.length}, Verzögerung Ø ${runde(r.latenzMittel * 1000, 0)} ms / max ${runde(r.latenzMax * 1000, 0)} ms`;
}

/**
 * Ein Spieler spielt das Lied fehlerfrei im Takt, das Spiel hört über das
 * „Mikrofon“ zu und wartet. Prüft, dass kein Schritt zu früh weitergeht
 * und keiner hängen bleibt.
 */
// Wie main.js: Ereignis ans Spiel geben; aus Treffern lernt der Hörer, wie laut das Klavier ist.
function gibWeiter(h, spiel, e, t) {
  const r = spiel.eingabe(e.midi, t, { quelle: 'mikro', oberton: e.oberton, eltern: e.eltern, deutlich: e.deutlich, beginn: e.t });
  if ((r.art === 'weiter' || r.art === 'teil') && h.lerneKlavier) h.lerneKlavier(e.wert);
  return r;
}

function simuliere(lied, modi, { tempo = 1, spielerSpuren = null, bisZeit = Infinity, ersetze = null, seed = 5, empf = 5, sr = SR, echt = false } = {}) {
  const spiel = new Spiel(lied, modi);
  spiel.tempo = tempo;
  const s0 = spiel.schritte[0].t;
  const start = VORLAUF / tempo;
  const spuren = spielerSpuren ?? modi.map((m, i) => (m !== 'aus' ? i : -1)).filter((i) => i >= 0);
  let gespielt = lied.noten
    .filter((n) => spuren.includes(n.spur) && n.t < bisZeit)
    .map((n) => ({ midi: n.midi, t: start + (n.t - s0) / tempo, d: Math.min(n.d, 4) / tempo, vel: n.vel ?? 90, schritt: n.schritt }));
  if (ersetze) gespielt = gespielt.map((n) => (n.schritt === ersetze.schritt ? { ...n, midi: ersetze.midi } : n));
  // Wie ein Mensch: Vor dem erneuten Anschlag derselben Taste wird sie kurz losgelassen.
  for (const n of gespielt) {
    const naechste = gespielt.find((x) => x !== n && x.midi === n.midi && x.t > n.t);
    if (naechste && naechste.t < n.t + n.d + 0.08) n.d = Math.max(0.05, naechste.t - n.t - 0.08);
  }
  const letzterSchritt = spiel.indexAb(bisZeit) - 1;
  const gesamt = Math.max(...gespielt.map((n) => n.t + n.d)) + 1.5;
  const audio = klavier(sr, gespielt, gesamt, { seed, echt });
  const h = new Hoerer(sr);
  h.setzeEmpfindlichkeit(empf);
  const N = h.fenster;
  const buf = new Float32Array(N);
  const hop = 0.025;
  const vorrueck = [];
  const spruenge = [];
  let fehlerEreignisse = 0;
  for (let t = hop; t * sr <= audio.length; t += hop) {
    const ende = Math.round(t * sr);
    const anfang = ende - N;
    if (anfang >= 0) buf.set(audio.subarray(anfang, ende));
    else { buf.fill(0, 0, -anfang); buf.set(audio.subarray(0, ende), -anfang); }
    h.erwartet = spiel.erwarteteToene();
    h.ziel = spiel.zielToene();
    for (const e of h.verarbeite(buf, t)) {
      const vor = spiel.schritt;
      const r = gibWeiter(h, spiel, e, t);
      if (r.art === 'falsch') fehlerEreignisse++;
      if (r.sprung) spruenge.push({ t, nach: r.sprung.schritt, von: vor });
      else for (let k = vor; k < spiel.schritt; k++) vorrueck[k] = t;
    }
    const vor = spiel.schritt;
    spiel.tick(hop * tempo, 'warten', t);
    for (let k = vor; k < spiel.schritt; k++) vorrueck[k] = t;
  }
  const spielzeit = (k) => start + (spiel.schritte[k].t - s0) / tempo;
  const zuFrueh = [];
  const spaet = [];
  const nie = [];
  for (let k = 0; k <= letzterSchritt; k++) {
    if (vorrueck[k] === undefined) { nie.push(k); continue; }
    const d = vorrueck[k] - spielzeit(k);
    if (d < -0.02) zuFrueh.push(k);
    else if (d > 0.6) spaet.push(k);
  }
  return { spiel, schritte: letzterSchritt + 1, zuFrueh, spaet, nie, spruenge, fehlerEreignisse, vorrueck, spielzeit };
}

/**
 * Mitspieler wie ein Mensch im Wartemodus: spielt jede Note, wenn sie auf dem
 * Bildschirm die Linie erreicht (mit Reaktionszeit), beide Hände. Wartet das
 * Spiel nach einem Versuch weiter auf denselben Schritt, spielt er ihn nochmal.
 * Gemessen wird, ob das Lied zu Ende kommt und wie oft nachgespielt werden musste.
 */
function simuliereMitspieler(lied, modi, { tempo = 1, sr = SR, seed = 9, reaktion = 0.15, nochmalNach = 1.0, maxSek = 400, handy = false, rauschen = 0.0005, echt = false, stoerung = null, hammer = 1, anschlagMs = 3, empf = 5 } = {}) {
  const spiel = new Spiel(lied, modi);
  spiel.tempo = tempo;
  const h = new Hoerer(sr);
  h.setzeEmpfindlichkeit(empf);
  const rnd = zufall(seed);
  const audio = new Float32Array(Math.ceil(maxSek * sr));
  for (let i = 0; i < audio.length; i++) audio[i] = rauschen * (rnd() * 2 - 1);
  // Geräusche im Raum, während gespielt wird
  if (stoerung) for (let i = 0; i < Math.min(audio.length, stoerung.length); i++) audio[i] += stoerung[i];
  // Handy: was der Hörer bekommt, läuft vorher durch die Pegelregelung
  const agc = handy ? new Pegelregelung(sr) : null;
  const aufnahme = handy ? new Float32Array(audio.length) : audio;
  let geregeltBis = 0;
  const noten = lied.noten.filter((n) => modi[n.spur] !== 'aus');
  // gleiche Taste: vor dem nächsten Anschlag loslassen
  const naechste = noten.map((n, i) => { for (let j = i + 1; j < noten.length; j++) if (noten[j].midi === n.midi) return noten[j].t; return Infinity; });
  const spiele = (n, i, jetzt, faktor = 1) => {
    const d = Math.min(Math.min(n.d, 4), naechste[i] - n.t - 0.08 * tempo) / tempo;
    klavierNote(audio, sr, { midi: n.midi, t: jetzt + reaktion, d: Math.max(0.08, d * faktor), vel: n.vel ?? 90 }, rnd, 0.2, { echt, hammer, anschlagMs });
  };
  const N = h.fenster;
  const buf = new Float32Array(N);
  const hop = 0.025;
  let gespieltBis = spiel.zeit;
  let idx = 0;
  let wartSchritt = -1, versuchT = 0, nochmal = 0;
  let t = hop;
  for (; t < maxSek - 2; t += hop) {
    // Noten anschlagen, die jetzt die Linie erreichen
    while (idx < noten.length && noten[idx].t <= spiel.zeit + 1e-6) {
      if (noten[idx].t > gespieltBis - 1e-6) spiele(noten[idx], idx, t);
      idx++;
    }
    gespieltBis = Math.max(gespieltBis, spiel.zeit);
    // Steht das Spiel länger am selben Schritt? Den Akkord nochmal spielen.
    if (spiel.wartet && spiel.aktuell) {
      if (spiel.schritt !== wartSchritt) { wartSchritt = spiel.schritt; versuchT = t; }
      else if (t - versuchT > nochmalNach) {
        for (const n of spiel.aktuell.noten) spiele(n, noten.indexOf(n), t, 0.5);
        versuchT = t;
        nochmal++;
      }
    }
    const ende = Math.round(t * sr);
    if (agc) { agc.verarbeite(audio, aufnahme, geregeltBis, ende); geregeltBis = ende; }
    buf.set(aufnahme.subarray(ende - N, ende));
    h.erwartet = spiel.erwarteteToene();
    h.ziel = spiel.zielToene();
    for (const e of h.verarbeite(buf, t)) gibWeiter(h, spiel, e, t);
    spiel.tick(hop * tempo, 'warten', t);
    if (spiel.fertig) break;
  }
  const letzte = spiel.schritte[spiel.schritte.length - 1]?.t ?? 0;
  const ideal = (letzte - (spiel.schritte[0]?.t ?? 0) + VORLAUF) / tempo;
  return { spiel, fertig: spiel.fertig, nochmal, sek: t, ideal };
}

function simBericht(r) {
  const liste = (a) => (a.length ? a.slice(0, 8).join(',') + (a.length > 8 ? '…' : '') : '–');
  return `${r.schritte} Schritte · zu früh: ${r.zuFrueh.length} [${liste(r.zuFrueh)}] · spät: ${r.spaet.length} [${liste(r.spaet)}] · ` +
    `nie erkannt: ${r.nie.length} [${liste(r.nie)}] · als Fehler gezählt: ${r.spiel.fehler}`;
}

// ---------- Prüfungen ----------
async function alle() {
  const t0 = performance.now();

  await pruefe('Notennamen lesen (deutsch und international)', () => {
    const f = [['C4', 60], ['H4', 71], ['B4', 70], ['Es4', 63], ['As3', 56], ['Fis5', 78], ['F#4', 66], ['Eb4', 63], ['Des4', 61], ['Cis4', 61], ['A0', 21], ['C8', 108]];
    const falsch = f.filter(([t, m]) => leseNote(t)?.midi !== m);
    return { ok: !falsch.length, detail: falsch.length ? 'falsch: ' + falsch.map((x) => x[0]).join(', ') : `${f.length} Namen richtig` };
  });

  await pruefe('Notennamen anzeigen (Kreuz/b, deutsch/international)', () => {
    const f = [[61, { be: true }, 'Des'], [61, {}, 'Cis'], [70, { be: true }, 'B'], [70, {}, 'Ais'], [71, {}, 'H'], [71, { stil: 'int' }, 'B'], [63, { stil: 'int', be: true }, 'E♭'], [60, { mitOktave: true }, 'C4']];
    const falsch = f.filter(([m, o, w]) => notenName(m, o) !== w);
    return { ok: !falsch.length, detail: falsch.map(([m, o, w]) => `${m}→${notenName(m, o)} statt ${w}`).join('; ') || 'alle richtig' };
  });

  await pruefe('Eingebaute Lieder haben die richtige Taktzahl', async () => {
    const soll = { entchen: 10, freude: 8, 'menuett-g': 16, greensleeves: 33, 'canon-in-d': 29, 'fuer-elise': 17, 'praeludium-c': 20 };
    const ist = {};
    for (const id of Object.keys(soll)) ist[id] = (await ladeEingebaut(EINGEBAUT.find((e) => e.id === id))).takte.length;
    return { ok: Object.keys(soll).every((k) => soll[k] === ist[k]), detail: Object.keys(soll).map((k) => `${k}: ${ist[k]} (soll ${soll[k]})`).join(', ') };
  });

  await pruefe('Textnoten: Entchen, Akkorde, Pausen, Oktave merken', () => {
    const { lied, fehler } = leseNotation('Tempo: 60\nR: C4 D E:2 | C4+E4+G4:1 -:1 G\nL: C3:4');
    const r = lied.noten.filter((n) => n.spur === 0).map((n) => `${n.midi}@${n.t}`).join(' ');
    const soll = '60@0 62@1 64@2 60@4 64@4 67@4 67@6';
    return { ok: r === soll && !fehler.length && lied.spuren.length === 2 && lied.takte.length === 2, detail: r };
  });

  let clair;
  await pruefe('Clair de Lune (MIDI) einlesen', async () => {
    const e = EINGEBAUT.find((x) => x.id === 'clair-de-lune');
    clair = await ladeEingebaut(e);
    const proSpur = clair.spuren.map((s, i) => `${s.name}/${s.hand}: ${clair.noten.filter((n) => n.spur === i).length}`).join(', ');
    const taktLaenge = clair.takte[1] - clair.takte[0];
    const wechsel = clair.tonarten.map((t) => `${runde(t.t, 0)}s ${t.be ? '♭' : '♯'}`).join(' ');
    const ok = clair.noten.length === 1468 && clair.takte.length === 72 && Math.abs(taktLaenge - 4.5) < 1e-6 &&
      clair.spuren[0].hand === 'rechts' && clair.spuren[1].hand === 'links' && clair.tonarten.length === 3 && !clair.tonarten[1].be;
    return { ok, detail: `${clair.noten.length} Noten (${proSpur}), ${clair.takte.length} Takte à ${taktLaenge} s, Dauer ${runde(clair.dauer, 1)} s, Tonarten: ${wechsel}, Bereich ${namen(clair.bereich)}` };
  });

  await pruefe('MIDI Format 0 mit einer Spur wird bei C4 in zwei Hände geteilt', () => {
    // kleine Datei bauen: C3 und E4 gleichzeitig, dann G4
    // 480 Ticks = 0x83 0x60, eine Viertel bei 120/min = 0,5 s
    const ereig = [0x00, 0x90, 48, 80, 0x00, 0x90, 64, 80, 0x83, 0x60, 0x80, 48, 0, 0x00, 0x80, 64, 0, 0x00, 0x90, 67, 80, 0x83, 0x60, 0x80, 67, 0, 0x00, 0xff, 0x2f, 0x00];
    const kopf = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
    const spur = [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, ereig.length, ...ereig];
    const lied = bereiteVor(midiZuLied(leseMidi(new Uint8Array([...kopf, ...spur]).buffer)));
    const r = lied.spuren.map((s) => s.hand).join('/');
    return { ok: lied.spuren.length === 2 && r === 'rechts/links' && lied.noten.length === 3 && Math.abs(lied.noten[2].t - 0.5) < 1e-6, detail: `${r}, ${lied.noten.map((n) => n.midi + '@' + n.t).join(' ')}` };
  });

  await pruefe('MIDI: fortgesetzter Status nach einem Meta-Ereignis', () => {
    // Note an C4, Text-Meta, dann E4 ohne Statusbyte (gilt weiter als „Note an“), dann beide aus
    const ereig = [0x00, 0x90, 60, 80, 0x00, 0xff, 0x01, 0x01, 0x41, 0x00, 64, 80, 0x83, 0x60, 0x80, 60, 0, 0x00, 0x80, 64, 0, 0x00, 0xff, 0x2f, 0x00];
    const kopf = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
    const spur = [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, ereig.length, ...ereig];
    const m = leseMidi(new Uint8Array([...kopf, ...spur]).buffer);
    const noten = m.spuren[0].noten.map((n) => n.midi).sort().join(',');
    return { ok: noten === '60,64', detail: `gelesene Noten: ${noten || 'keine'}` };
  });

  await pruefe('Spektrum: schnelle Rechnung (reelle FFT) liefert dasselbe wie die volle', () => {
    const N = 4096, L = 2048;
    const x = new Float32Array(L), w = new Float32Array(L).fill(1);
    for (let i = 0; i < L; i++) x[i] = Math.sin(i * 0.07) + 0.4 * Math.cos(i * 0.9 + 0.3) + 0.05 * Math.sin(i * 2.1);
    const f = new FFT(N);
    for (let i = 0; i < N; i++) { f.re[i] = i < L ? x[i] : 0; f.im[i] = 0; }
    f.transformiere();
    const r = new RFFT(N), neu = new Float32Array(N / 2);
    r.betrag(x, L, w, neu);
    let maxAbw = 0, maxWert = 0;
    for (let k = 0; k < N / 2; k++) {
      const alt = (Math.hypot(f.re[k], f.im[k]) * 4) / L;
      maxAbw = Math.max(maxAbw, Math.abs(alt - neu[k]));
      maxWert = Math.max(maxWert, alt);
    }
    return { ok: maxAbw / maxWert < 1e-5, detail: `größte Abweichung ${(maxAbw / maxWert).toExponential(1)} (relativ)` };
  });

  await pruefe('Spektrum: Radix-4-FFT stimmt mit direkt gerechneter DFT überein (gerade und ungerade Bitzahl, aufgefüllt)', () => {
    let maxKomplex = 0, maxBetrag = 0;
    for (const N of [256, 512, 1024]) {
      const x = new Float32Array(N);
      for (let i = 0; i < N; i++) x[i] = Math.sin(i * 0.31) + 0.3 * Math.cos(i * 1.7 + 0.2) + ((i * 7) % 11) / 30;
      // komplex, voll besetzt
      const f = new FFT(N);
      for (let i = 0; i < N; i++) { f.re[i] = x[i]; f.im[i] = x[(i * 5) % N] * 0.5; }
      f.transformiere();
      // reell, zweite Hälfte aufgefüllt (so rechnet die Erkennung)
      const r = new RFFT(N), mag = new Float32Array(N / 2), w = new Float32Array(N / 2).fill(1);
      r.betrag(x.subarray(0, N / 2), N / 2, w, mag);
      for (let k = 0; k < N; k++) {
        let re = 0, im = 0, rr = 0, ri = 0;
        for (let j = 0; j < N; j++) {
          const a = (-2 * Math.PI * ((j * k) % N)) / N, c = Math.cos(a), s = Math.sin(a), xi = x[(j * 5) % N] * 0.5;
          re += x[j] * c - xi * s; im += x[j] * s + xi * c;
          if (j < N / 2) { rr += x[j] * c; ri += x[j] * s; }
        }
        maxKomplex = Math.max(maxKomplex, Math.hypot(re - f.re[k], im - f.im[k]) / N);
        if (k < N / 2) maxBetrag = Math.max(maxBetrag, Math.abs((Math.hypot(rr, ri) * 4) / (N / 2) - mag[k]));
      }
    }
    return { ok: maxKomplex < 1e-9 && maxBetrag < 1e-5, detail: `N = 256, 512, 1024: komplex ${maxKomplex.toExponential(1)}, Betrag ${maxBetrag.toExponential(1)}` };
  });

  await pruefe('Rechenzeit der Tonerkennung pro Messung (40 Messungen/s)', () => {
    const audio = klavier(SR, [{ midi: 60, t: 0.5, d: 3 }, { midi: 64, t: 0.5, d: 3 }, { midi: 67, t: 0.5, d: 3 }], 5, { seed: 1 });
    const h = new Hoerer(SR);
    const buf = new Float32Array(h.fenster);
    let n = 0;
    const t0 = performance.now();
    for (let t = 0.2; t < 4.5; t += 0.025) { buf.set(audio.subarray(Math.round(t * SR) - h.fenster, Math.round(t * SR))); h.verarbeite(buf, t); n++; }
    const ms = (performance.now() - t0) / n;
    return { ok: ms < 5, detail: `${runde(ms)} ms je Messung = ${runde((ms / 25) * 100, 0)} % Rechenzeit auf diesem Gerät (Handys etwa 3–5× langsamer)` };
  });

  const entchen = await ladeEingebaut(EINGEBAUT.find((x) => x.id === 'entchen'));
  const freude = await ladeEingebaut(EINGEBAUT.find((x) => x.id === 'freude'));

  await pruefe('Wartemodus: Zeit bleibt an der nächsten Note stehen', () => {
    const s = new Spiel(entchen, ['ueben']);
    for (let i = 0; i < 400; i++) s.tick(0.025, 'warten', i * 0.025);
    const steht = s.wartet && Math.abs(s.zeit - s.schritte[0].t) < 1e-9 && s.schritt === 0;
    s.eingabe(60, 10, { quelle: 'midi' });
    for (let i = 0; i < 400; i++) s.tick(0.025, 'warten', 10 + i * 0.025);
    return { ok: steht && s.schritt === 1 && s.wartet && Math.abs(s.zeit - s.schritte[1].t) < 1e-9, detail: `steht bei ${runde(s.zeit)} s (Schritt ${s.schritt + 1}, Note ${namen([...s.aktuell.midis])})` };
  });

  await pruefe('Falsche Taste: Spiel geht nicht weiter, Fehler wird gezählt', () => {
    const s = new Spiel(entchen, ['ueben']);
    const r = s.eingabe(62, 1, { quelle: 'midi' });
    return { ok: r.art === 'falsch' && s.schritt === 0 && s.fehler === 1, detail: `Antwort ${r.art}, Schritt ${s.schritt}, Fehler ${s.fehler}` };
  });

  await pruefe('Ganzes Entchen per MIDI-Tastatur durchspielen (wartet jedes Mal)', () => {
    const s = new Spiel(entchen, ['ueben']);
    let t = 0, wartete = 0;
    for (const n of entchen.noten) {
      let i = 0;
      while (!s.wartet && i++ < 400) s.tick(0.05, 'warten', (t += 0.05));
      if (s.wartet) wartete++;
      s.eingabe(n.midi, t, { quelle: 'midi' });
    }
    return { ok: s.fertig && s.fehler === 0 && wartete === entchen.noten.length, detail: `${s.schritte.length} Schritte, ${wartete}× an der Linie gewartet, fertig: ${s.fertig}` };
  });

  await pruefe('Zu früh gespielt (Note noch weit oben) zählt nicht', () => {
    const s = new Spiel(entchen, ['ueben']);
    const r1 = s.eingabe(60, 0, { quelle: 'midi' });
    s.tick(VORLAUF - 0.3, 'warten', 1.7);
    const r2 = s.eingabe(60, 1.7, { quelle: 'midi' });
    return { ok: r1.art === 'zufrueh' && r2.art === 'weiter' && s.fehler === 0, detail: `2 s vorher: ${r1.art}, 0,3 s vorher: ${r2.art}` };
  });

  await pruefe('Akkord: erst wenn alle Töne gedrückt sind, geht es weiter', () => {
    const { lied } = leseNotation('R: C4+E4+G4 D4');
    const s = new Spiel(bereiteVor(lied), ['ueben']);
    s.tick(VORLAUF, 'warten', 0);
    s.eingabe(60, 1, { quelle: 'midi' });
    s.eingabe(64, 1.01, { quelle: 'midi' });
    const vorher = s.schritt;
    s.eingabe(67, 1.02, { quelle: 'midi' });
    return { ok: vorher === 0 && s.schritt === 1, detail: `nach 2 Tönen Schritt ${vorher + 1}, nach 3 Tönen Schritt ${s.schritt + 1}` };
  });

  await pruefe('Hand wählen: linke Hand nur anzeigen, ihre Töne sind kein Fehler', () => {
    const s = new Spiel(freude, ['ueben', 'zeigen']);
    s.tick(VORLAUF, 'warten', 0);
    const r = s.eingabe(48, 1, { quelle: 'midi' }); // C3 der linken Hand
    const nurRechts = s.schritte.every((st) => st.noten.every((n) => n.spur === 0));
    return { ok: r.art === 'begleitung' && s.fehler === 0 && nurRechts, detail: `Antwort ${r.art}, ${s.schritte.length} Schritte nur rechte Hand` };
  });

  await pruefe('Stelle finden: woanders weiterspielen springt dorthin', () => {
    const s = new Spiel(entchen, ['ueben']);
    // Spieler fängt bei „G | F F F F“ (Schritt 16) an statt am Anfang
    const ab = 15;
    let t = 0, sprung = null;
    for (let k = ab; k < ab + 5; k++) {
      const r = s.eingabe([...s.schritte[k].midis][0], (t += 0.5), { quelle: 'midi' });
      if (r.sprung) sprung = r.sprung;
    }
    // nach vier passenden Tönen springt es, der fünfte zählt schon richtig
    return { ok: sprung && sprung.schritt === ab + 4 && s.schritt === ab + 5 && s.fehler === 0, detail: sprung ? `gesprungen zu Schritt ${sprung.schritt + 1} (Takt ${sprung.takt}), Fehler danach ${s.fehler}` : `kein Sprung, Schritt ${s.schritt + 1}` };
  });

  await pruefe('Stand merken: Sprung zu Takt und Liedzeit', () => {
    const s = new Spiel(clair, ['ueben', 'ueben']);
    s.springeZuTakt(23);
    const takt = s.takt;
    const t = s.aktuell.t;
    const s2 = new Spiel(clair, ['ueben', 'zeigen']);
    s2.springeZuZeit(t);
    return { ok: takt === 23 && s2.takt === 23 && s2.aktuell.t >= t - 1e-6, detail: `Takt ${takt} → anderes Handsetup weiter bei Takt ${s2.takt}` };
  });

  // ---------- Tonerkennung ----------
  await pruefe('Mikrofon: Stille mit Rauschen ergibt keine Töne', () => {
    const audio = klavier(SR, [], 10, { rauschen: 0.003, brumm: 0.002 });
    const h = new Hoerer(SR);
    const ev = hoereAb(h, audio, SR);
    return { ok: ev.length === 0, detail: `${ev.length} Anschläge in 10 s Rauschen + Netzbrummen` };
  });

  await pruefe('Mikrofon: C-Dur-Tonleiter C4–C5', () => {
    const r = hoerTest(folge([60, 62, 64, 65, 67, 69, 71, 72]));
    return { ok: r.verpasst.length === 0 && r.doppelt.length === 0, detail: bericht(r) };
  });

  await pruefe('Mikrofon: alle Halbtöne C3–C6 nacheinander', () => {
    const midis = [];
    for (let m = 48; m <= 84; m++) midis.push(m);
    const r = hoerTest(folge(midis, { abstand: 0.45, dauer: 0.4 }));
    return { ok: r.verpasst.length <= 1 && r.doppelt.length === 0 && r.unerklaert.length <= 2, detail: bericht(r) };
  });

  await pruefe('Mikrofon: tiefe Töne C1–B2 (Bass ist am Mikrofon am schwierigsten)', () => {
    const midis = [];
    for (let m = 24; m < 48; m++) midis.push(m);
    const r = hoerTest(folge(midis, { abstand: 0.55, dauer: 0.5 }));
    return { ok: r.verpasst.length <= 4 && r.unerklaert.length <= 6, detail: bericht(r) };
  });

  await pruefe('Mikrofon: hohe Töne C6–C8', () => {
    const midis = [];
    for (let m = 84; m <= 108; m += 1) midis.push(m);
    const r = hoerTest(folge(midis, { abstand: 0.4, dauer: 0.35 }));
    return { ok: r.verpasst.length <= 2 && r.doppelt.length === 0, detail: bericht(r) };
  });

  await pruefe('Mikrofon: gleicher Ton 8× hintereinander (alle 0,35 s, kurz abgesetzt)', () => {
    const r = hoerTest(folge(Array(8).fill(64), { abstand: 0.35, dauer: 0.25 }));
    return { ok: r.verpasst.length === 0 && r.treffer === 8, detail: bericht(r) };
  });

  await pruefe('Mikrofon: gleicher Ton 8×, fast ohne Absetzen (10 ms) – bekannte Grenze, mindestens 3', () => {
    const r = hoerTest(folge(Array(8).fill(64), { abstand: 0.35, dauer: 0.34 }));
    return { ok: r.treffer >= 3, detail: bericht(r) };
  });

  await pruefe('Mikrofon: gleicher Ton mit Pedal (klingt weiter) 4× alle 0,6 s', () => {
    const noten = [0, 1, 2, 3].map((i) => ({ midi: 67, t: 1 + i * 0.6, d: 3, vel: 90 }));
    const r = hoerTest(noten);
    return { ok: r.treffer >= 3, detail: bericht(r) };
  });

  await pruefe('Mikrofon: lang gehaltener Ton wird nur einmal erkannt', () => {
    const r = hoerTest([{ midi: 57, t: 1, d: 6, vel: 100 }, { midi: 69, t: 1.5, d: 5, vel: 70 }]);
    const a = r.extraEcht.filter((e) => e.midi === 57 || e.midi === 69).length;
    return { ok: r.verpasst.length === 0 && a === 0, detail: bericht(r) };
  });

  await pruefe('Mikrofon: leise Töne (pp)', () => {
    const r = hoerTest(folge([60, 64, 67, 72, 67, 64, 60], { vel: 30 }), { rauschen: 0.0008 });
    return { ok: r.verpasst.length <= 1, detail: bericht(r) };
  });

  await pruefe('Mikrofon: Akkorde (Dreiklänge)', () => {
    const akk = [[60, 64, 67], [65, 69, 72], [55, 59, 62, 67], [57, 60, 64]];
    const noten = [];
    akk.forEach((a, i) => a.forEach((m, j) => noten.push({ midi: m, t: 1 + i * 1.0 + j * 0.01, d: 0.9, vel: 85 })));
    const r = hoerTest(noten);
    return { ok: r.verpasst.length <= 2, detail: bericht(r) };
  });

  await pruefe('Mikrofon: 44,1 kHz statt 48 kHz', () => {
    const r = hoerTest(folge([60, 62, 64, 65, 67, 67, 69, 69]), { sr: 44100 });
    return { ok: r.verpasst.length === 0 && r.doppelt.length === 0, detail: bericht(r) };
  });

  // ---------- Spiel mit Mikrofon ----------
  await pruefe('Spiel + Mikrofon: Entchen fehlerfrei vorgespielt', () => {
    const r = simuliere(entchen, ['ueben']);
    return { ok: !r.zuFrueh.length && !r.nie.length && r.spiel.fertig, detail: simBericht(r) };
  });

  await pruefe('Spiel + Mikrofon: Ode an die Freude, beide Hände gespielt, nur rechte geübt', () => {
    const r = simuliere(freude, ['ueben', 'zeigen'], { spielerSpuren: [0, 1] });
    return { ok: !r.zuFrueh.length && !r.nie.length, detail: simBericht(r) };
  });

  await pruefe('Spiel + Mikrofon: Ode an die Freude, beide Hände geübt', () => {
    const r = simuliere(freude, ['ueben', 'ueben']);
    return { ok: !r.zuFrueh.length && r.nie.length <= 1, detail: simBericht(r) };
  });

  await pruefe('Spiel + Mikrofon: falscher Ton, danach weitergespielt → Stelle wird gefunden', () => {
    const r = simuliere(entchen, ['ueben'], { ersetze: { schritt: 4, midi: 69 } });
    const s = r.spruenge[0];
    return { ok: r.spruenge.length >= 1 && r.spiel.fertig, detail: `${s ? `Sprung bei ${runde(s.t)} s von Schritt ${s.von + 1} nach ${s.nach + 1}` : 'kein Sprung'} · fertig: ${r.spiel.fertig}` };
  });

  await pruefe('Spiel + Mikrofon: Clair de Lune Takt 1–8, rechte Hand geübt, beide gespielt (60 % Tempo)', () => {
    const r = simuliere(clair, ['ueben', 'zeigen'], { tempo: 0.6, spielerSpuren: [0, 1], bisZeit: clair.takte[8] });
    return { ok: !r.zuFrueh.length && r.nie.length <= 2, detail: simBericht(r) };
  });

  await pruefe('Spiel + Mikrofon: Clair de Lune Takt 1–8, beide Hände geübt (60 % Tempo)', () => {
    const r = simuliere(clair, ['ueben', 'ueben'], { tempo: 0.6, bisZeit: clair.takte[8] });
    return { ok: !r.zuFrueh.length && r.nie.length <= 4, detail: simBericht(r) };
  });

  const ausschnitt = (von, bis) => {
    const t0 = clair.takte[von - 1];
    return bereiteVor({
      ...clair, dauer: clair.takte[bis] - t0,
      noten: clair.noten.filter((n) => n.t >= t0 && n.t < clair.takte[bis]).map((n) => ({ ...n, t: n.t - t0 })),
      takte: clair.takte.slice(von - 1, bis).map((t) => t - t0),
    });
  };

  await pruefe('Spiel + Mikrofon, stur nach Noten gespielt: Clair de Lune Takt 15–22 (gleiche Akkorde mit Pedal) – bekannte Grenze', () => {
    const r = simuliere(ausschnitt(15, 22), ['ueben', 'zeigen'], { tempo: 0.6, spielerSpuren: [0, 1] });
    return { ok: !r.zuFrueh.length && r.nie.length <= 12, detail: simBericht(r) };
  });

  const mitspieler = (titel, lied, modi, tempo, maxNochmal, opt = {}) => pruefe(titel, () => {
    const r = simuliereMitspieler(lied, modi, { tempo, ...opt });
    const anteil = r.nochmal / r.spiel.schritte.length;
    return {
      ok: r.fertig && anteil <= maxNochmal,
      detail: `${r.fertig ? 'bis zum Ende gekommen' : `hängt bei Schritt ${r.spiel.schritt + 1}/${r.spiel.schritte.length}`} · ${r.nochmal}× nachgespielt (${Math.round(anteil * 100)} % der Schritte) · ` +
        `${runde(r.sek, 0)} s statt ${runde(r.ideal, 0)} s · Fehler gezählt: ${r.spiel.fehler}`,
    };
  });
  // ---------- Handy: Pegelregelung, Übersteuern, Stimmen im Raum ----------
  const agc = (a, sr) => mitPegelregelung(a, sr);
  await pruefe('Handy (Pegelregelung): C-Dur-Tonleiter', () => {
    const r = hoerTest(folge([60, 62, 64, 65, 67, 69, 71, 72]), { bearbeite: agc });
    return { ok: r.verpasst.length === 0 && r.doppelt.length === 0 && r.unerklaert.length <= 1, detail: bericht(r) };
  });

  await pruefe('Handy (Pegelregelung): Akkord ausklingen lassen, danach 6 s Stille', () => {
    const r = hoerTest([{ midi: 60, t: 1, d: 3, vel: 100 }, { midi: 64, t: 1, d: 3, vel: 100 }, { midi: 67, t: 1, d: 3, vel: 100 }], { bearbeite: agc, nachlauf: 6 });
    return { ok: r.verpasst.length === 0 && r.doppelt.length === 0 && r.unerklaert.length === 0, detail: bericht(r) };
  });

  await pruefe('Handy (Pegelregelung): leise Töne mit lautem Raumrauschen', () => {
    const r = hoerTest(folge([60, 64, 67, 72, 67, 64, 60], { vel: 45 }), { bearbeite: agc, rauschen: 0.004 });
    return { ok: r.verpasst.length <= 1 && r.unerklaert.length <= 1 && r.doppelt.length === 0, detail: bericht(r) };
  });

  await pruefe('Handy zu nah am Klavier (übersteuert): Tonleiter', () => {
    const r = hoerTest(folge([60, 62, 64, 65, 67, 69, 71, 72], { vel: 110 }), { bearbeite: (a) => uebersteuert(a, 12) });
    return { ok: r.verpasst.length === 0 && r.doppelt.length === 0 && r.unerklaert.length <= 1, detail: bericht(r) };
  });

  /**
   * Ein Spiel (Entchen) wartet an der ersten Note und hört zu – wie im Browser:
   * Es sagt dem Hörer, welche Töne dran sind, und lernt aus Treffern den Klavierpegel.
   * gezeigt: was unter „Gehört“ erscheinen würde (ab `ab` Sekunden).
   */
  const wartendHoeren = (audio, { ab = 0 } = {}) => {
    const s = new Spiel(entchen, ['ueben']);
    s.tempo = 1;
    s.tick(VORLAUF, 'warten', 0);
    const h = new Hoerer(SR);
    const gezeigt = [];
    let schrittAb = 0;
    hoereAb(h, audio, SR, {
      vorher: (t) => { s.tick(0.025, 'warten', t); h.erwartet = s.erwarteteToene(); h.ziel = s.zielToene(); if (t <= ab) schrittAb = s.schritt; },
      danach: (e, t) => { if (!e.oberton && e.deutlich && t > ab) gezeigt.push(e.midi); gibWeiter(h, s, e, t); },
    });
    return { gezeigt, schritt: s.schritt, weiter: s.schritt - schrittAb, fehler: s.fehler, h };
  };
  const wartBericht = (r, was) => `${r.gezeigt.length} Töne unter „Gehört“${r.gezeigt.length ? ' (' + namen(r.gezeigt.slice(0, 10)) + (r.gezeigt.length > 10 ? ' …' : '') + ')' : ''} bei ${was} · wartendes Spiel ging ${r.weiter}× weiter · ${r.fehler} Fehler gezählt`;

  const sprechTest = (titel, opt) => pruefe(titel, () => {
    let a = stimme(SR, 12, opt);
    if (opt.handy) a = mitPegelregelung(a, SR);
    const r = wartendHoeren(a);
    return { ok: r.schritt <= 1 && r.gezeigt.length <= (opt.grenze ?? 3), detail: wartBericht(r, '12 s Sprechen') };
  });
  await sprechTest('Handy: jemand spricht im Raum (kein Klavier)', { handy: false });
  await sprechTest('Handy: jemand spricht, mit Pegelregelung', { handy: true, pegel: 0.05 });

  await pruefe('Handy: Spiel wartet 20 s, nur Raumgeräusch mit Pegelregelung – darf nicht weitergehen', () => {
    const a = mitPegelregelung(klavier(SR, [], 20, { rauschen: 0.002, brumm: 0.001 }), SR);
    const s = new Spiel(entchen, ['ueben']);
    s.tick(VORLAUF, 'warten', 0);
    const h = new Hoerer(SR);
    let n = 0;
    for (const e of hoereAb(h, a, SR)) { n++; s.eingabe(e.midi, e.t + 0.05, { quelle: 'mikro', oberton: e.oberton, eltern: e.eltern, deutlich: e.deutlich, beginn: e.t }); }
    return { ok: s.schritt === 0 && s.fehler <= 1, detail: `${n} Anschläge erkannt · Schritt ${s.schritt} · ${s.fehler} Fehler` };
  });

  // ---------- Fingerübungen ----------
  await pruefe('Fingerübungen und Blues: lesbar, jeder Takt voll, Fingersatz an jeder Note', () => {
    const probleme = [];
    for (const u of UEBUNGEN) {
      const { lied, fehler } = leseNotation(u.text, { titel: u.titel, id: u.id });
      if (fehler.length) probleme.push(`${u.id}: ${fehler[0]}`);
      const ohne = lied.noten.filter((n) => !(n.finger >= 1 && n.finger <= 5));
      if (ohne.length) probleme.push(`${u.id}: ${ohne.length} Noten ohne Fingersatz`);
      // Jeder Abschnitt zwischen „|“ (oder Zeilenende) ist ein voller Takt oder mehrere
      const takt = /Takt:\s*(\d+)\/(\d+)/.exec(u.text);
      const schlaege = takt ? (Number(takt[1]) * 4) / Number(takt[2]) : 4;
      const laenge = { R: 0, L: 0 };
      for (const zeile of u.text.split(/\r?\n/).filter((z) => /^[RL]:/.test(z))) {
        for (const abschnitt of zeile.slice(2).split('|')) {
          const summe = abschnitt.trim().split(/\s+/).filter(Boolean).reduce((s, tok) => {
            const d = tok.split(':')[1];
            if (!d) return s + 1;
            const [a, b] = d.split('/').map(Number);
            return s + (b ? a / b : a);
          }, 0);
          const takte = summe / schlaege;
          laenge[zeile[0]] += summe;
          if (Math.abs(takte - Math.round(takte)) > 1e-6 || takte < 0.5) probleme.push(`${u.id}: Abschnitt mit ${summe.toFixed(2)} Schlägen „${abschnitt.trim().slice(0, 30)}…“`);
        }
      }
      // beide Hände gleich lang (Pausen mitgezählt)
      if (laenge.R && laenge.L && Math.abs(laenge.R - laenge.L) > 1e-6) probleme.push(`${u.id}: Hände unterschiedlich lang (${laenge.R} / ${laenge.L} Schläge)`);
    }
    const finger = UEBUNGEN.filter((u) => u.gruppe === 'finger'), blues = UEBUNGEN.filter((u) => u.gruppe === 'blues'), links = UEBUNGEN.filter((u) => u.gruppe === 'links');
    if (links.some((u) => /^R:/m.test(u.text))) probleme.push('Linke-Hand-Übung mit rechter Hand');
    if (new Set(UEBUNGEN.map((u) => u.id)).size !== UEBUNGEN.length) probleme.push('doppelte id');
    const stufen = (l) => l.map((u) => u.stufe[0]).join('');
    return { ok: finger.length === 7 && links.length === 8 && blues.length === 10 && !probleme.length, detail: probleme.length ? probleme.slice(0, 4).join(' · ') : `${finger.length} Fingerübungen (${stufen(finger)}), ${links.length} linke Hand (${stufen(links)}), ${blues.length} Blues (${stufen(blues)}), alle Takte voll, jede Note mit Finger 1–5` };
  });
  await pruefe('Textnoten: Ton wird so angezeigt, wie er geschrieben ist (Es, B, Des / Fis, Cis)', () => {
    const lied = bereiteVor(leseNotation('R: Es4 B4 Des5 Fis4 Cis5 E4').lied);
    const namen = lied.noten.map((n) => notenName(n.midi, { be: n.be })).join(' ');
    return { ok: namen === 'Es B Des Fis Cis E', detail: namen };
  });
  await pruefe('Combo: Bewertung, Multiplikator, Abbruch bei Fehler, Sterne', () => {
    const b = [bewerte(0), bewerte(-0.15), bewerte(0.2), bewerte(-0.3), bewerte(0.8)].join(' ');
    const c = new Combo();
    for (let i = 0; i < 16; i++) c.schritt(0.02, i);
    const nach16 = `Combo ${c.combo} ×${c.faktor} ${c.punkte} P`;
    c.falsch(17, 60);
    const nachFehler = c.combo;
    for (let i = 0; i < 3; i++) c.schritt(0.5, 18 + i);
    c.schritt(2.0, 22); // langes Zögern: Combo beginnt neu
    const nachZoegern = c.combo;
    const s = c.sterne();
    // 16 perfekte Treffer: 7× ×1 + 8× ×2 + 1× ×3 = 2600 Punkte
    const ok = b === 'perfekt perfekt gut gut ok' && nach16 === 'Combo 16 ×3 2600 P' && nachFehler === 0 && nachZoegern === 1 && c.maxCombo === 16 && s === 2;
    return { ok, detail: `${b} · ${nach16} · nach Fehler ${nachFehler} · nach Zögern ${nachZoegern} · beste ${c.maxCombo} · ${s} Sterne` };
  });
  await pruefe('Combo: Spiel meldet, wie genau getroffen wurde (MIDI, im Takt / zu spät)', () => {
    const s = new Spiel(entchen, ['ueben']);
    s.tempo = 1;
    const m = [];
    s.melde = (x) => m.push(x);
    let t = 0;
    const tick = (bis) => { while (t < bis - 1e-9) { s.tick(0.01, 'warten', t); t += 0.01; } };
    const s0 = s.schritte[0].t - s.zeit; // Sekunden bis zur ersten Note
    tick(s0);
    s.eingabe(60, t, { quelle: 'midi' });             // genau an der Linie
    tick(t + (s.schritte[1].t - s.schritte[0].t) + 1.0);
    s.eingabe(62, t, { quelle: 'midi' });             // 1 s zu spät (Spiel hat gewartet)
    s.eingabe(63, t + 0.02, { quelle: 'midi' });      // falsch
    const ab = m.filter((x) => x.art === 'schritt').map((x) => x.abweichung);
    const fehler = m.filter((x) => x.art === 'fehler').length;
    const ok = ab.length === 2 && Math.abs(ab[0]) < 0.03 && Math.abs(ab[1] - 1.0) < 0.05 && fehler === 1;
    return { ok, detail: `Abweichungen ${ab.map((x) => runde(x)).join(' / ')} s · Fehler gemeldet: ${fehler}` };
  });
  await pruefe('Fingersatz in der Notenschreibweise: „C4/1+E4/3:2“', () => {
    const { lied, fehler } = leseNotation('R: C4/1+E4/3:2 G4/5 F4');
    const f = lied.noten.map((n) => `${n.midi}/${n.finger ?? '–'}`).join(' ');
    const falsch = leseNotation('R: C4/7').fehler.length;
    return { ok: !fehler.length && f === '60/1 64/3 67/5 65/–' && falsch === 1, detail: `${f} · „C4/7“ abgelehnt: ${falsch === 1}` };
  });

  // ---------- Ganzer Tonumfang mit echtem Klavierklang (Handy-Mikrofon) ----------
  // Wie im Spiel: erst Töne aus der Mitte (daran lernt der Hörer den Klavierpegel),
  // dann Bass und Diskant – die kommen am Handy viel leiser an.
  const umfangTest = (titel, midis, opt = {}) => pruefe(titel, () => {
    const mitte = [60, 62, 64, 65, 67, 69, 71, 72];
    const noten = mitte.concat(midis).map((m, i) => ({ midi: m, t: 1 + i * 0.9, d: opt.d ?? 0.8, vel: opt.vel ?? 80 }));
    const audio = klavier(SR, noten, noten[noten.length - 1].t + 1.5, { echt: true, seed: 5, rauschen: 0.001, ...opt.klang });
    const h = new Hoerer(SR);
    const ev = hoereAb(h, audio, SR, {
      vorher: (t) => { h.erwartet = new Set(noten.filter((n) => n.t > t - 0.6 && n.t < t + 0.9).map((n) => n.midi)); h.ziel = new Set(noten.filter((n) => n.t > t - 0.4 && n.t < t + 0.5).map((n) => n.midi)); },
      danach: (e) => { if (!e.oberton && mitte.includes(e.midi)) h.lerneKlavier(e.wert); },
    });
    const r = vergleiche(noten.filter((n) => !mitte.includes(n.midi)), ev.filter((e) => !mitte.includes(e.midi)));
    return { ok: r.verpasst.length <= (opt.grenze ?? 1), detail: `Klavierpegel gelernt: ${h.klavier != null ? runde(h.klavier, 0) + ' dB' : 'nein'} · ` + bericht(r) };
  });
  await umfangTest('Echter Klavierklang: tiefe Töne E1–H2 nach Tönen aus der Mitte', [28, 31, 33, 35, 36, 38, 40, 41, 43, 45, 47]);
  await umfangTest('Echter Klavierklang: tiefe Töne ohne Hammergeräusch', [31, 33, 35, 36, 38, 40, 41, 43, 45, 47], { klang: { hammer: 0, anschlagMs: 10 }, grenze: 2 });
  await umfangTest('Echter Klavierklang: hohe Töne C6–A7 nach Tönen aus der Mitte', [84, 86, 88, 89, 91, 93, 95, 96, 98, 100, 101, 103, 105]);
  await umfangTest('Echter Klavierklang: hohe Töne kurz und mit lautem Hammerklopfen', [84, 86, 88, 89, 91, 93, 95, 96, 98, 100], { d: 0.2, klang: { hammer: 4 } });

  await pruefe('Hintergrund-Erkennung: Worker liefert dieselben Anschläge wie der Hörer im Hauptthread', async () => {
    const noten = folge([60, 64, 67, 72, 67, 64, 60, 62, 62, 65], { abstand: 0.45, dauer: 0.4 });
    const audio = klavier(SR, noten, noten[noten.length - 1].t + 1, { seed: 8 });
    const direkt = hoereAb(new Hoerer(SR), audio, SR).map((e) => `${e.midi}@${e.t.toFixed(3)}${e.oberton ? 'o' : ''}`);
    const worker = new Worker(new URL('./hoerer-worker.js', import.meta.url), { type: 'module' });
    const ev = [];
    let antworten = 0;
    const fertig = new Promise((ok, fehler) => {
      worker.onerror = (e) => fehler(new Error('Worker: ' + e.message));
      worker.onmessage = (e) => {
        if (e.data.art === 'bereit') {
          const hop = Math.round(SR * 0.025);
          for (let i = 0; i + hop <= audio.length; i += hop) worker.postMessage({ art: 'stueck', daten: audio.slice(i, i + hop), zeit: (i + hop) / SR });
        } else if (e.data.art === 'ergebnis') {
          ev.push(...e.data.ev);
          if (++antworten === Math.floor(audio.length / Math.round(SR * 0.025))) ok();
        }
      };
    });
    worker.postMessage({ art: 'neu', sr: SR, empf: 5, nurKlavier: true, pegelArt: 'absolut', klavierListe: [], aufholen: false });
    await Promise.race([fertig, new Promise((_, f) => setTimeout(() => f(new Error('Zeitüberschreitung')), 20000))]);
    worker.terminate();
    const imWorker = ev.map((e) => `${e.midi}@${e.t.toFixed(3)}${e.oberton ? 'o' : ''}`);
    const gleich = imWorker.join(' ') === direkt.join(' ');
    return { ok: gleich && direkt.length >= noten.length, detail: `${imWorker.length} Anschläge im Worker, ${direkt.length} im Hauptthread, ${gleich ? 'identisch' : 'verschieden: ' + imWorker.slice(0, 6).join(' ') + ' / ' + direkt.slice(0, 6).join(' ')}` };
  });

  await pruefe('Hintergrund-Erkennung: AudioWorklet teilt den Ton lückenlos in 25-ms-Stücke', async () => {
    const sr = 48000, sek = 1;
    const ctx = new OfflineAudioContext(1, sr * sek, sr);
    await ctx.audioWorklet.addModule(new URL('./mikro-worklet.js', import.meta.url));
    const signal = ctx.createBuffer(1, sr * sek, sr);
    const d = signal.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin(i * 0.01) * 0.5 + (i % 997) / 9970;
    const quelle = ctx.createBufferSource();
    quelle.buffer = signal;
    const hop = Math.round(sr * 0.025);
    const knoten = new AudioWorkletNode(ctx, 'tastenregen-mikro', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { hop } });
    const kanal = new MessageChannel();
    const stuecke = [];
    kanal.port2.onmessage = (e) => stuecke.push(e.data);
    knoten.port.postMessage({ port: kanal.port1 }, [kanal.port1]);
    quelle.connect(knoten);
    knoten.connect(ctx.destination);
    quelle.start();
    await ctx.startRendering();
    await new Promise((r) => setTimeout(r, 300));
    const zusammen = new Float32Array(stuecke.length * hop);
    stuecke.forEach((s, i) => zusammen.set(s.daten, i * hop));
    let abw = 0;
    for (let i = 0; i < zusammen.length; i++) abw = Math.max(abw, Math.abs(zusammen[i] - d[i]));
    const abstand = stuecke.length > 1 ? stuecke[1].zeit - stuecke[0].zeit : 0;
    const ok = stuecke.length === Math.floor((sr * sek) / hop) && abw < 1e-6 && Math.abs(abstand - 0.025) < 1e-6;
    return { ok, detail: `${stuecke.length} Stücke à ${hop} Werte, Abstand ${(abstand * 1000).toFixed(1)} ms, größte Abweichung ${abw.toExponential(1)}` };
  });

  await pruefe('Verkleinerte Dateien (min/) sind aktuell – nach Änderungen: python werkzeuge/verkleinern.py', async () => {
    const quellen = await (await fetch('min/quellen.json', { cache: 'no-store' })).json();
    const veraltet = [];
    for (const [pfad, soll] of Object.entries(quellen)) {
      const text = (await (await fetch(pfad, { cache: 'no-store' })).text()).replace(/\r\n/g, '\n');
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      const ist = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
      if (ist !== soll) veraltet.push(pfad);
    }
    return { ok: !veraltet.length && Object.keys(quellen).length >= 15, detail: veraltet.length ? 'veraltet: ' + veraltet.join(', ') : `${Object.keys(quellen).length} Dateien passen zu ihren Quellen` };
  });

  await pruefe('Verkleinerte Dateien (min/) rechnen genau wie die Quellen', async () => {
    const v = '?m=' + Date.now();
    const kH = await import('../min/hoeren.js' + v);
    const kN = await import('../min/notation.js' + v);
    const kU = await import('../min/uebungen.js' + v);
    const kS = await import('../min/spiel.js' + v);
    const kC = await import('../min/combo.js' + v);
    await import('../min/lieder.js' + v); await import('../min/midi.js' + v); await import('../min/zeichnen.js' + v);
    await import('../min/aufnahme.js' + v); await import('../min/klang.js' + v); await import('../min/erkennung.js' + v);
    // Tonerkennung
    const noten = folge([60, 64, 67, 72, 48, 55, 62, 62, 65], { abstand: 0.45, dauer: 0.4 });
    const audio = klavier(SR, noten, noten[noten.length - 1].t + 1, { seed: 8, echt: true });
    const text = (ev) => ev.map((e) => `${e.midi}@${e.t.toFixed(3)}${e.oberton ? 'o' : ''}`).join(' ');
    const a = text(hoereAb(new Hoerer(SR), audio, SR)), b = text(hoereAb(new kH.Hoerer(SR), audio, SR));
    // Notenleser und Übungen
    const n1 = UEBUNGEN.map((u) => JSON.stringify(leseNotation(u.text).lied.noten)).join('');
    const n2 = kU.UEBUNGEN.map((u) => JSON.stringify(kN.leseNotation(u.text).lied.noten)).join('');
    // Spiel und Combo: Entchen per MIDI genau im Takt
    const spiele = (SpielK, ComboK) => {
      const s = new SpielK(entchen, ['ueben']); s.tempo = 1;
      const c = new ComboK(); s.melde = (m) => (m.art === 'schritt' ? c.schritt(m.abweichung, 0, m.midis) : c.falsch(0, m.midi));
      let t = 0;
      while (!s.fertig && t < 60) { s.tick(0.01, 'warten', t); if (s.wartet) for (const m of s.aktuell.midis) s.eingabe(m, t, { quelle: 'midi' }); t += 0.01; }
      return `${s.schritt}/${c.punkte}/${c.maxCombo}`;
    };
    const s1 = spiele(Spiel, Combo), s2 = spiele(kS.Spiel, kC.Combo);
    const ok = a === b && a.length > 0 && n1 === n2 && s1 === s2;
    return { ok, detail: `Erkennung ${a === b ? 'gleich' : 'VERSCHIEDEN'} (${a.split(' ').length} Anschläge), Übungen ${n1 === n2 ? 'gleich' : 'VERSCHIEDEN'}, Spiel+Combo ${s1} / ${s2}` };
  });

  await pruefe('Aufnahme für Fehlersuche: WAV mit Protokoll schreiben und wieder lesen', () => {
    const a = new Float32Array(4800);
    for (let i = 0; i < a.length; i++) a[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / 48000);
    const p = schreibeWav(a, 48000, JSON.stringify({ meta: { lied: 'Test' }, log: [{ a: 'ton', m: 69 }] }));
    const w = leseWav(p);
    const fehler = Math.max(...w.samples.map((x, i) => Math.abs(x - a[i])));
    return { ok: w.sr === 48000 && w.samples.length === a.length && fehler < 1e-4 && w.daten?.log?.[0]?.m === 69, detail: `${w.samples.length} Werte, ${w.sr} Hz, größte Abweichung ${fehler.toExponential(1)}, Protokoll ${JSON.stringify(w.daten?.log)}` };
  });

  // ---------- Digitalpiano per Kabel ----------
  await pruefe('Kabel: Digitalpiano verstummt beim Loslassen sofort, mit Netzbrummen – Kabel-Modus zählt kurze Töne', () => {
    // Kurz angetippte Töne (0,12 s), danach sofort Stille wie beim Digitalpiano über die Leitung,
    // dazu Brummen (50 Hz und ungerade Vielfache) wie bei einer Erdschleife mit Laptop-Netzteil.
    const midis = [60, 62, 64, 65, 67, 69, 71, 72, 69, 67, 65, 64];
    const noten = folge(midis, { abstand: 0.6, dauer: 0.12, start: 1.5 });
    const gesamt = noten.at(-1).t + 1.5;
    const audio = klavier(SR, noten, gesamt, { raum: false, rauschen: 0.00005, seed: 21 });
    const tor = new Float32Array(audio.length);
    const rampe = Math.round(0.004 * SR);
    for (const n of noten) {
      const a = Math.round(n.t * SR), b = Math.round((n.t + n.d) * SR);
      for (let i = a; i < b + rampe && i < tor.length; i++) tor[i] = Math.max(tor[i], i < b ? 1 : 1 - (i - b) / rampe);
    }
    for (let i = 0; i < audio.length; i++) {
      const t = i / SR;
      audio[i] = audio[i] * tor[i] + 0.03 * Math.sin(2 * Math.PI * 50 * t) + 0.006 * Math.sin(2 * Math.PI * 150 * t) +
        0.002 * Math.sin(2 * Math.PI * 250 * t) + 0.001 * Math.sin(2 * Math.PI * 350 * t);
    }
    const lauf = (kabel) => {
      const h = new Hoerer(SR);
      h.kabel = kabel;
      // wie im Spiel: der jeweils nächste Ton ist dran
      let i = 0;
      const ev = hoereAb(h, audio, SR, {
        vorher: (t) => { while (i < noten.length - 1 && t > noten[i].t + 0.35) i++; h.erwartet = new Set([noten[i].midi]); h.ziel = h.erwartet; },
      });
      return vergleiche(noten, ev.filter((e) => !e.oberton));
    };
    const ohne = lauf(false), mit = lauf(true);
    return {
      ok: mit.treffer === noten.length && mit.unerklaert.length === 0 && mit.treffer >= ohne.treffer,
      detail: `mit Kabel-Modus: ${bericht(mit)} · ohne: Treffer ${ohne.treffer}/${noten.length}`,
    };
  });

  // ---------- Nur Klavier: Nebengeräusche ignorieren ----------
  await pruefe('Nur Klavier: Tippen, Klopfen, Geschirr, Schritte, Rascheln (20 s), Spiel wartet', () => {
    const r = wartendHoeren(geraeusche(SR, 20));
    return { ok: r.weiter === 0 && r.gezeigt.length <= 2 && r.fehler === 0, detail: wartBericht(r, 'Geräuschen') };
  });
  await pruefe('Nur Klavier: Summen und Pfeifen (20 s), Spiel wartet', () => {
    const r = wartendHoeren(summen(SR, 20));
    return { ok: r.weiter === 0 && r.gezeigt.length <= 2 && r.fehler === 0, detail: wartBericht(r, 'Summen/Pfeifen') };
  });
  await pruefe('Nur Klavier: Sprechen mit fast gerader Tonhöhe und harten Konsonanten (20 s)', () => {
    const r = wartendHoeren(stimme(SR, 20, { flach: true, seed: 17 }));
    return { ok: r.weiter <= 1 && r.gezeigt.length <= 3 && r.fehler === 0, detail: wartBericht(r, 'Sprechen') };
  });
  await pruefe('Nur Klavier: erst 4 Töne Klavier, danach Gespräch und Geräusche aus dem Raum (leiser)', () => {
    const noten = entchen.noten.slice(0, 4).map((n, i) => ({ midi: n.midi, t: 2.3 + i * 0.6, d: 0.5, vel: 80 }));
    const klav = klavier(SR, noten, 22, { seed: 4 });
    const raum = mische(stimme(SR, 22, { flach: true, seed: 5, pegel: 0.02 }), geraeusche(SR, 22, { seed: 6, pegel: 0.025 }), summen(SR, 22, { seed: 8, pegel: 0.015 }));
    for (let i = 0; i < Math.round(5 * SR); i++) raum[i] = 0.0005 * Math.sin(i);
    const r = wartendHoeren(mische(klav, raum), { ab: 5 });
    return { ok: r.schritt === 4 && r.weiter === 0 && r.gezeigt.length <= 1, detail: `Klavier: ${r.schritt - r.weiter} von 4 erkannt, Pegel gelernt: ${r.h.klavier != null ? runde(r.h.klavier, 0) + ' dB' : 'nein'} · danach ` + wartBericht(r, 'Gespräch/Geräuschen') };
  });
  await pruefe('Echter Klavierklang (kräftige Obertöne, Handy-Mikrofon): ein Ton ergibt einen Ton', () => {
    const midis = [];
    for (let m = 36; m <= 84; m += 2) midis.push(m);
    const noten = folge(midis, { abstand: 0.9, dauer: 0.8 });
    const audio = klavier(SR, noten, noten[noten.length - 1].t + 2, { echt: true, seed: 12 });
    const h = new Hoerer(SR);
    // wie ein wartendes Spiel: erwartet wird nur die Note, die gerade dran ist
    const ev = hoereAb(h, audio, SR, { vorher: (t) => { h.erwartet = new Set(noten.filter((n) => n.t > t - 0.6 && n.t < t + 0.5).map((n) => n.midi)); } });
    const r = vergleiche(noten, ev);
    return { ok: r.verpasst.length <= 2 && r.extraEcht.length <= 3, detail: bericht(r) };
  });

  await mitspieler('Handy (Pegelregelung): Mitspieler Entchen', entchen, ['ueben'], 1, 0.05, { handy: true });
  await mitspieler('Handy (Pegelregelung): Mitspieler Clair de Lune Takt 1–14, rechte Hand (60 %)', ausschnitt(1, 14), ['ueben', 'zeigen'], 0.6, 0.15, { handy: true });

  await mitspieler('Nur Klavier: Mitspieler mit echtem Klavierklang, Clair de Lune Takt 1–14 (60 %)', ausschnitt(1, 14), ['ueben', 'zeigen'], 0.6, 0.15, { echt: true });
  // Manches Klavier (oder Digitalpiano) und manches Handy liefern kaum Hammergeräusch
  await mitspieler('Nur Klavier: Klavier ohne Hammergeräusch, weicher Einsatz, Raumrauschen – Mitspieler Entchen', entchen, ['ueben'], 1, 0.05, { echt: true, hammer: 0, anschlagMs: 15, rauschen: 0.002, maxSek: 60 });
  await mitspieler('Nur Klavier: Klavier ohne Hammergeräusch – Mitspieler Clair de Lune Takt 1–14 (60 %)', ausschnitt(1, 14), ['ueben', 'zeigen'], 0.6, 0.15, { echt: true, hammer: 0, anschlagMs: 15, rauschen: 0.002 });
  await pruefe('Nur Klavier: sehr leise ohne Hammergeräusch, Empfindlichkeit 10 – Töne, die dran sind', () => {
    const noten = folge([60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60], { vel: 22, abstand: 0.6, dauer: 0.5 });
    const audio = klavier(SR, noten, noten[noten.length - 1].t + 1.5, { echt: true, hammer: 0, anschlagMs: 15, rauschen: 0.002, seed: 21 });
    const h = new Hoerer(SR);
    h.setzeEmpfindlichkeit(10);
    const ev = hoereAb(h, audio, SR, { vorher: (t) => { h.erwartet = new Set(noten.filter((n) => n.t > t - 0.6 && n.t < t + 0.5).map((n) => n.midi)); } });
    // Leise im Rauschen kann der Anschlag ein Messfenster früher auffallen – für das Spiel egal
    const r = vergleiche(noten, ev, { frueh: 0.05 });
    return { ok: r.verpasst.length <= 1, detail: bericht(r) };
  });
  // Das Gespräch überdeckt einzelne Töne – das passiert auch ohne Klavier-Filter (dann nachspielen)
  await mitspieler('Nur Klavier: Mitspieler Entchen, nebenbei Gespräch und Geräusche', entchen, ['ueben'], 1, 0.15, {
    stoerung: mische(stimme(SR, 60, { flach: true, seed: 31, pegel: 0.03 }), geraeusche(SR, 60, { seed: 32, pegel: 0.04 })), maxSek: 60,
  });

  const uebung = (id) => ladeEingebaut(UEBUNGEN.find((u) => u.id === id));
  await mitspieler('Fingerübung per Mikrofon: Spiegel – beide Hände gleichzeitig', await uebung('ueb-spiegel'), ['ueben', 'ueben'], 1, 0.15);
  await mitspieler('Fingerübung per Mikrofon: Hanon Nr. 1, beide Hände in Oktaven', await uebung('ueb-hanon'), ['ueben', 'ueben'], 1, 0.15);
  await mitspieler('Fingerübung per Mikrofon: Blues-Tonleiter im Swing (rechts geübt)', await uebung('ueb-blues-tonleiter'), ['ueben', 'zeigen'], 1, 0.1);
  await mitspieler('Blues per Mikrofon: Die zwölf Takte (links, gleiche Töne wiederholt)', await uebung('blues-form'), ['ueben'], 1, 0.1);
  await mitspieler('Linke Hand per Mikrofon: Walzer-Bass (3/4, Griffe)', await uebung('links-walzer'), ['ueben'], 1, 0.15);
  await mitspieler('Linke Hand per Mikrofon: Alberti-Bass in Achteln', await uebung('links-alberti'), ['ueben'], 1, 0.15);
  await mitspieler('Blues per Mikrofon: Septakkord-Griffe (rechts)', await uebung('blues-septakkorde'), ['ueben'], 1, 0.15);
  await mitspieler('Blues per Mikrofon: Riff-Blues, rechts geübt, links Shuffle dazu', await uebung('blues-riff'), ['ueben', 'zeigen'], 1, 0.15);
  await mitspieler('Blues per Mikrofon: Blue Notes mit kurzem Rutscher', await uebung('blues-blue-notes'), ['ueben', 'zeigen'], 1, 0.2);

  await mitspieler('Mitspieler folgt dem Bildschirm: Entchen', entchen, ['ueben'], 1, 0.05);
  await mitspieler('Mitspieler folgt dem Bildschirm: Clair de Lune Takt 1–14, rechte Hand (60 %)', ausschnitt(1, 14), ['ueben', 'zeigen'], 0.6, 0.15);
  await mitspieler('Mitspieler folgt dem Bildschirm: Clair de Lune Takt 15–26, rechte Hand (60 %)', ausschnitt(15, 26), ['ueben', 'zeigen'], 0.6, 0.25);

  const ok = ergebnisse.filter((e) => e.ok).length;
  zusammenfassung.textContent = `${ok} / ${ergebnisse.length} bestanden · ${runde((performance.now() - t0) / 1000, 1)} s`;
  zusammenfassung.className = ok === ergebnisse.length ? 'ok' : 'fehler';
  window.testErgebnis = { ok, gesamt: ergebnisse.length, ergebnisse };
}

alle();
