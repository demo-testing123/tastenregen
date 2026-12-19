// Tastenregen – Bedienung, Eingänge (Mikrofon, MIDI, Tastatur) und Spielschleife.
import { Leinwand, FARBEN } from './zeichnen.js';
import { Spiel } from './spiel.js';
import { Erkennung } from './erkennung.js';
import { Aufnahme, MAX_SEK } from './aufnahme.js';
import { Klang } from './klang.js';
import { notenName, leseNotation, kurzHash } from './notation.js';
import { leseMidi } from './midi.js';
import { EINGEBAUT, ladeEingebaut, eigeneLieder, speichereEigenes, loescheEigenes, ladeEigenes, zuBase64 } from './lieder.js';
import { UEBUNGEN } from './uebungen.js';
import { Combo, ladeRekord, speichereRekord, sterneText } from './combo.js';

// Lieder und Fingerübungen, die mitgeliefert werden
const VORLAGEN = [...EINGEBAUT, ...UEBUNGEN];

const $ = (id) => document.getElementById(id);
const jetztSek = () => performance.now() / 1000;

// ---------- Einstellungen ----------
const STANDARD = {
  empf: 5, namen: 'de', sicht: 4, stelleFinden: true, nachsichtig: true, nurKlavier: true,
  begleitung: false, tastenklang: true, tempo: 100, modus: 'warten', oktave: 4, midi: false,
  eingang: '', eingangName: '', // gewählter Audio-Eingang (leer = Standard des Geräts)
  kabelJe: {},                  // Eingangsname → Klavier per Kabel (true/false); fehlt = nach dem Namen raten
  mithoeren: false,             // Klavier (Kabel) über den Computer hören
};
let einst = { ...STANDARD };
try { Object.assign(einst, JSON.parse(localStorage.getItem('tastenregen.einstellungen')) || {}); } catch { /* egal */ }
const speichereEinst = () => localStorage.setItem('tastenregen.einstellungen', JSON.stringify(einst));

// ---------- Zustand ----------
const leinwand = new Leinwand($('leinwand'));
const klang = new Klang();
let lied = null;
let liedEintrag = null;
let spiel = null;
let modi = [];
let hand = 'beide';
let laeuft = false;
let spielSek = 0;
let fertigGezeigt = false;
const licht = new Map();
let mikro = null;
let combo = null; // nur bei Übungen: Punkte, Combo, Sterne
let midiZugang = null;
let gehoert = [];

const tempoFaktor = () => einst.tempo / 100;

// ---------- Hilfen ----------
let toastTimer = 0;
function toast(text, ms = 2600) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('zeigen');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('zeigen'), ms);
}

function farbe(spur) {
  const s = lied?.spuren[spur];
  if (!s) return FARBEN.rechts[0];
  const gleiche = lied.spuren.filter((x) => x.hand === s.hand);
  const k = gleiche.indexOf(s);
  const liste = FARBEN[s.hand] || FARBEN.rechts;
  return liste[k % liste.length];
}

function name(m, be) {
  return notenName(m, { stil: einst.namen === 'int' ? 'int' : 'de', be, mitOktave: true });
}

// ---------- Lieder öffnen ----------
function modiFuer(h) {
  return lied.spuren.map((s) => (h === 'beide' || s.hand === h ? 'ueben' : 'zeigen'));
}

function ladeStand(id) {
  try { return JSON.parse(localStorage.getItem('tastenregen.stand.' + id)); } catch { return null; }
}

function speichereStand() {
  // Beim Anhören wird nicht geübt – der Übungsstand bleibt, wie er war.
  if (!lied || !spiel || !lied.id || einst.modus === 'anhoeren') return;
  const s = spiel.aktuell;
  const stand = {
    zeit: s ? s.t : lied.dauer,
    takt: spiel.takt,
    takte: lied.takte.length,
    hand,
    fertig: spiel.fertig,
    datum: Date.now(),
  };
  try { localStorage.setItem('tastenregen.stand.' + lied.id, JSON.stringify(stand)); } catch { /* voll */ }
}

let ladeNr = 0; // verhindert, dass ein langsam ladendes Lied ein später gewähltes überschreibt

function oeffneLied(neu, eintrag) {
  ladeNr++;
  lied = neu;
  liedEintrag = eintrag;
  const haende = new Set(lied.spuren.map((s) => s.hand));
  const stand = ladeStand(lied.id);
  hand = stand?.hand && (stand.hand === 'beide' || haende.has(stand.hand)) ? stand.hand : 'beide';
  modi = modiFuer(hand);
  spiel = new Spiel(lied, modi, { stelleFinden: einst.stelleFinden, nachsichtig: einst.nachsichtig && !!mikro });
  spiel.tempo = tempoFaktor();
  // Übungen werden spielerisch: jeder geschaffte Schritt zählt für Combo und Punkte
  combo = UEBUNGEN.includes(eintrag) ? new Combo() : null;
  spiel.melde = combo ? meldeCombo : null;
  laeuft = false;
  spielSek = 0;
  fertigGezeigt = false;
  leinwand.setzeBereich(lied.bereich[0] - 2, lied.bereich[1] + 2);
  $('liedTitel').textContent = lied.titel;
  $('liedUnter').textContent = lied.untertitel || '';
  document.title = `${lied.titel} – Tastenregen`;
  $('willkommen').hidden = true;
  for (const b of document.querySelectorAll('#handGruppe button')) {
    const h = b.dataset.hand;
    b.disabled = h !== 'beide' && (!haende.has(h) || haende.size < 2);
    b.classList.toggle('an', h === hand);
  }
  $('handGruppe').hidden = haende.size < 2;
  localStorage.setItem('tastenregen.zuletzt', lied.id);
  history.replaceState(null, '', '#lied=' + encodeURIComponent(lied.id));
  zeigeBanner(stand);
  aktualisiereKnoepfe();
}

function meldeCombo(m) {
  if (!combo || einst.modus === 'anhoeren') return;
  if (m.art === 'schritt') combo.schritt(m.abweichung, jetztSek(), m.midis);
  else if (m.art === 'fehler') combo.falsch(jetztSek(), m.midi);
}

function zeigeBanner(stand) {
  const b = $('banner');
  b.replaceChildren();
  const ersterT = spiel.schritte[0]?.t ?? 0;
  if (!stand || stand.fertig || stand.zeit <= ersterT + 0.01) { b.hidden = true; return; }
  const handText = { beide: 'beide Hände', rechts: 'rechte Hand', links: 'linke Hand' }[stand.hand] || '';
  const text = document.createElement('span');
  text.textContent = `Zuletzt warst du bei Takt ${stand.takt} von ${lied.takte.length}${handText ? ' (' + handText + ')' : ''}.`;
  const weiter = document.createElement('button');
  weiter.className = 'haupt';
  weiter.textContent = `▶ Weiter bei Takt ${stand.takt}`;
  weiter.onclick = () => { spiel.springeZuZeit(stand.zeit); b.hidden = true; speichereStand(); };
  const vorn = document.createElement('button');
  vorn.textContent = 'Von vorn';
  vorn.onclick = () => { spiel.springeZuTakt(1); b.hidden = true; speichereStand(); };
  b.append(text, weiter, vorn);
  b.hidden = false;
}

async function oeffneEingebaut(id) {
  const e = VORLAGEN.find((x) => x.id === id);
  if (!e) return;
  const nr = ++ladeNr;
  try {
    const neu = await ladeEingebaut(e);
    if (nr !== ladeNr) return;
    oeffneLied(neu, e);
  } catch (err) {
    toast('Lied konnte nicht geladen werden: ' + err.message, 4000);
  }
}

function oeffneEigenes(id) {
  const e = eigeneLieder().find((x) => x.id === id);
  if (!e) return false;
  try {
    oeffneLied(ladeEigenes(e), e);
    return true;
  } catch (err) {
    toast('Lied konnte nicht geladen werden: ' + err.message, 4000);
    return false;
  }
}

async function oeffneDatei(datei) {
  if (!datei) return;
  try {
    const buf = await datei.arrayBuffer();
    const daten = leseMidi(buf);
    const b64 = zuBase64(buf);
    const titel = datei.name.replace(/\.(mid|midi|rmi|kar)$/i, '').replace(/[_]+/g, ' ').trim() || daten.titel || 'MIDI-Lied';
    if (!daten.spuren.some((s) => s.noten.length)) throw new Error('keine Noten darin');
    const eintrag = { id: 'midi-' + kurzHash(b64), titel, art: 'midi', daten: b64, datum: Date.now() };
    const gespeichert = speichereEigenes(eintrag);
    oeffneLied(ladeEigenes(eintrag), eintrag);
    $('dlgLieder').close();
    toast(gespeichert ? `„${titel}“ geöffnet und gespeichert` : `„${titel}“ geöffnet (zu groß zum Speichern)`);
  } catch (err) {
    toast('Diese Datei kann ich nicht lesen: ' + err.message, 4500);
  }
}

// ---------- Liederliste ----------
function standText(id) {
  const s = ladeStand(id);
  if (!s) return null;
  if (s.fertig) return { text: '✓ geschafft', weiter: false };
  if (s.takt > 1) return { text: `Takt ${s.takt}/${s.takte}`, weiter: true };
  return null;
}

function eintragKnopf(titel, info, stufe, id, klick) {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.className = 'waehlen';
  const t = document.createElement('span'); t.className = 'titel'; t.textContent = titel;
  const i = document.createElement('span'); i.className = 'info'; i.textContent = info;
  const st = document.createElement('span'); st.className = 'stufe';
  const s = standText(id);
  if (s) { st.textContent = s.text; st.classList.toggle('weiter', s.weiter); } else st.textContent = stufe;
  b.append(t, i, st);
  b.onclick = klick;
  li.append(b);
  return li;
}

function zeigeLiederliste() {
  const ein = $('listeEingebaut');
  ein.replaceChildren(...EINGEBAUT.map((e) =>
    eintragKnopf(e.titel, `${e.komponist} · ${e.info}`, e.stufe, e.id, async () => { $('dlgLieder').close(); await oeffneEingebaut(e.id); })));
  const knopf = (e) => {
    const r = ladeRekord(e.id);
    const info = r ? `${sterneText(r.sterne)} Rekord ${r.punkte.toLocaleString('de-DE')} · ${e.info}` : e.info;
    return eintragKnopf(e.titel, info, e.stufe, e.id, async () => { $('dlgLieder').close(); await oeffneEingebaut(e.id); });
  };
  $('listeUebungen').replaceChildren(...UEBUNGEN.filter((e) => e.gruppe === 'finger').map(knopf));
  $('listeBlues').replaceChildren(...UEBUNGEN.filter((e) => e.gruppe === 'blues').map(knopf));
  $('listeLinks').replaceChildren(...UEBUNGEN.filter((e) => e.gruppe === 'links').map(knopf));
  const eigene = eigeneLieder();
  const liste = $('listeEigene');
  if (!eigene.length) {
    const li = document.createElement('li');
    li.className = 'leer';
    li.textContent = 'Noch keine. Öffne eine MIDI-Datei oder tippe Noten ein.';
    liste.replaceChildren(li);
  } else {
    liste.replaceChildren(...eigene.map((e) => {
      const li = eintragKnopf(e.titel, e.art === 'midi' ? 'MIDI-Datei' : 'Eigene Noten', '', e.id, () => { $('dlgLieder').close(); oeffneEigenes(e.id); });
      const x = document.createElement('button');
      x.className = 'loeschen';
      x.title = 'Aus diesem Browser löschen';
      x.setAttribute('aria-label', `„${e.titel}“ löschen`);
      x.textContent = '✕';
      x.onclick = () => {
        if (!confirm(`„${e.titel}“ aus diesem Browser löschen? Das lässt sich nicht rückgängig machen.`)) return;
        loescheEigenes(e.id);
        zeigeLiederliste();
      };
      li.append(x);
      return li;
    }));
  }
}

// ---------- Spielschleife ----------
let letzteBildZeit = performance.now();

function spieleNotenZwischen(a, b) {
  if (!lied || b <= a) return;
  const noten = lied.noten;
  let lo = 0, hi = noten.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (noten[mid].t <= a) lo = mid + 1; else hi = mid; }
  for (let i = lo; i < noten.length && noten[i].t <= b; i++) {
    const n = noten[i];
    const m = modi[n.spur];
    if (m === 'aus') continue;
    if (einst.modus === 'anhoeren' || (einst.begleitung && m === 'zeigen')) {
      klang.spiele(n.midi, Math.min(n.d, 4) / tempoFaktor(), n.vel ?? 90);
    }
  }
}

function schritt(now) {
  const dt = Math.min(0.1, Math.max(0, (now - letzteBildZeit) / 1000));
  letzteBildZeit = now;
  const jetzt = now / 1000;
  if (spiel && laeuft) {
    spielSek += dt;
    const vorZeit = spiel.zeit;
    const vorSchritt = spiel.schritt;
    spiel.tempo = tempoFaktor();
    spiel.tick(dt * tempoFaktor(), einst.modus, jetzt);
    spieleNotenZwischen(vorZeit, spiel.zeit);
    if (spiel.schritt !== vorSchritt) speichereStand();
    if (spiel.fertig && spiel.zeit >= lied.dauer - 0.05 && !fertigGezeigt) fertig();
  }
  if (lied && spiel && !leinwand.passtGanz) folgeNoten();
  const bewegt = leinwand.bewege(dt);
  aktualisiereErwartet();
  aktualisiereAnzeige(jetzt);
  // Steht alles still (Pause, nichts leuchtet, nichts fliegt), reichen 4 Bilder pro Sekunde –
  // das schont am Handy Akku und Prozessor (und lässt der Tonerkennung mehr Luft).
  const ruhig = !laeuft && !bewegt && !leuchtetNoch(jetzt) && !combo?.effekte.length && !combo?.funken.length;
  if (ruhig && now - letzteZeichnung < 250) return;
  letzteZeichnung = now;
  leinwand.zeichne({
    lied, spiel, modi, sichtSek: einst.sicht, namen: einst.namen, licht, jetzt,
    combo: combo && einst.modus !== 'anhoeren' && (laeuft || combo.punkte > 0) ? combo : null,
    modus: einst.modus, farbe, zeit: spiel ? spiel.zeit : 0,
  });
}

let letzteZeichnung = 0;
const leuchtetNoch = (jetzt) => { for (const l of licht.values()) if (l.bis > jetzt) return true; return false; };

/**
 * Schmaler Bildschirm: die Klaviatur zeigt den Bereich der nächsten Noten.
 * Passt nicht alles hinein, haben die Noten der geübten Hand Vorrang.
 */
function folgeNoten() {
  let lo = 200, hi = -1, loU = 200, hiU = -1;
  const von = spiel.zeit - 0.3, bis = spiel.zeit + einst.sicht * 0.75;
  const noten = lied.noten;
  let i = 0, j = noten.length;
  while (i < j) { const mid = (i + j) >> 1; if (noten[mid].t < von - (lied.maxDauer || 8)) i = mid + 1; else j = mid; }
  for (; i < noten.length && noten[i].t <= bis; i++) {
    const n = noten[i];
    if (modi[n.spur] === 'aus' || n.t + n.d < von) continue;
    if (n.midi < lo) lo = n.midi;
    if (n.midi > hi) hi = n.midi;
    if (modi[n.spur] === 'ueben') { if (n.midi < loU) loU = n.midi; if (n.midi > hiU) hiU = n.midi; }
  }
  for (const n of spiel.aktuell?.noten || []) {
    lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi);
    loU = Math.min(loU, n.midi); hiU = Math.max(hiU, n.midi);
  }
  if (hi < lo) return;
  if (hiU >= loU && !leinwand.passt(lo, hi)) leinwand.folge(loU, hiU);
  else leinwand.folge(lo, hi);
}

function bild(now) {
  schritt(now);
  requestAnimationFrame(bild);
}

// Läuft der Browser im Hintergrund ohne Bildwiederholung, trotzdem weiterzählen.
setInterval(() => { if (performance.now() - letzteBildZeit > 250) schritt(performance.now()); }, 120);

function fertig() {
  laeuft = false;
  if (einst.modus === 'anhoeren') {
    // Zu Ende angehört: zurück an die Stelle, an der man vor dem Anhören war
    spiel.springeZuZeit(anhoerenAb ?? spiel.schritte[0]?.t ?? 0);
    aktualisiereKnoepfe();
    return;
  }
  fertigGezeigt = true;
  speichereStand();
  aktualisiereKnoepfe();
  const min = Math.floor(spielSek / 60);
  const sek = Math.round(spielSek % 60);
  $('fertigText').textContent = `„${lied.titel}“ · ${min}:${String(sek).padStart(2, '0')} min gespielt · ${spiel.fehler} ${spiel.fehler === 1 ? 'Fehler' : 'Fehler'}`;
  zeigeComboErgebnis();
  $('dlgFertig').showModal();
}

/** Nach einer Übung: die nächste derselben Gruppe (nach der letzten die erste der nächsten Gruppe). */
let naechsteUebung = null;
function findeNaechsteUebung() {
  const i = UEBUNGEN.indexOf(liedEintrag);
  return i >= 0 && i + 1 < UEBUNGEN.length ? UEBUNGEN[i + 1] : null;
}

// Ergebnis einer Übung: Sterne, Punkte, beste Combo – und ob es ein neuer Rekord ist
function zeigeComboErgebnis() {
  const box = $('fertigCombo');
  naechsteUebung = combo ? findeNaechsteUebung() : null;
  $('btnNaechste').hidden = !naechsteUebung;
  if (naechsteUebung) $('btnNaechste').textContent = `▶ ${naechsteUebung.titel}`;
  if (!combo || !combo.schritte) { box.hidden = true; return; }
  const sterne = combo.sterne();
  const genau = Math.round(((combo.zahl.perfekt + combo.zahl.gut) / combo.schritte) * 100);
  const alt = ladeRekord(lied.id);
  const neu = !spiel.gesprungen && speichereRekord(lied.id, { punkte: combo.punkte, sterne, combo: combo.maxCombo });
  $('fertigSterne').textContent = sterneText(sterne);
  $('fertigPunkte').textContent = `${combo.punkte.toLocaleString('de-DE')} Punkte · beste Combo ${combo.maxCombo} · ${genau} % genau im Takt`;
  $('fertigRekord').textContent = spiel.gesprungen
    ? 'Für einen Rekord die Übung ohne Springen von vorn bis hinten spielen.'
    : neu ? (alt ? `🏆 Neuer Rekord! (vorher ${alt.punkte.toLocaleString('de-DE')})` : '🏆 Erster Rekord!')
      : `Rekord: ${alt.punkte.toLocaleString('de-DE')} Punkte`;
  box.hidden = false;
}

// ---------- Anzeige ----------
let letzteAnzeige = '';
function aktualisiereAnzeige(jetzt) {
  let ziel = 'Als Nächstes: –', takt = 'Takt – / –', anteil = 0, fehler = 'Fehler: 0';
  if (spiel && lied) {
    const s = spiel.aktuell;
    if (s) {
      const namen = [...s.noten].sort((a, b) => a.midi - b.midi).map((n) => name(n.midi, n.be)).join(' + ');
      ziel = `${spiel.wartet ? 'Spiel jetzt' : 'Als Nächstes'}: <b>${namen}</b>`;
    } else if (spiel.schritte.length) {
      ziel = 'Ende erreicht 🎉';
    }
    takt = `Takt ${Math.min(spiel.takt, lied.takte.length)} / ${lied.takte.length}`;
    anteil = spiel.schritte.length ? spiel.schritt / spiel.schritte.length : 0;
    fehler = `Fehler: ${spiel.fehler}`;
  }
  gehoert = gehoert.filter((g) => jetzt - g.t < 0.8);
  const hText = mikro || midiZugang ? 'Gehört: ' + (gehoert.length ? [...new Set(gehoert.map((g) => name(g.midi, false)))].join(' ') : '–') : 'Gehört: –';
  const neu = ziel + takt + anteil.toFixed(3) + fehler + hText;
  if (neu !== letzteAnzeige) {
    letzteAnzeige = neu;
    $('ziel').innerHTML = ziel;
    $('taktAnzeige').textContent = takt;
    $('fortschrittBalken').style.width = (anteil * 100).toFixed(2) + '%';
    $('fehlerAnzeige').textContent = fehler;
    $('gehoert').textContent = hText;
  }
  if (mikro) setzePegelBalken(Math.max(0, Math.min(1, (mikro.hoerer.pegel + 70) / 55)));
}

// Pegelbalken nur bei Änderung anfassen (und über transform – das braucht kein neues Layout)
let pegelBalkenWert = -1;
function setzePegelBalken(p) {
  const w = Math.round(p * 100);
  if (w === pegelBalkenWert) return;
  pegelBalkenWert = w;
  $('pegelBalken').style.transform = `scaleX(${w / 100})`;
}

function aktualisiereKnoepfe() {
  const b = $('btnStart');
  if (laeuft) b.textContent = '⏸ Pause';
  else if (spiel && spiel.fertig) b.textContent = '↺ Nochmal';
  else if (spiel && spiel.schritt > 0) b.textContent = '▶ Weiter';
  else b.textContent = '▶ Start';
  for (const x of document.querySelectorAll('#modusGruppe button')) x.classList.toggle('an', x.dataset.modus === einst.modus);
  $('tempo').value = einst.tempo;
  $('tempoWert').textContent = einst.tempo + ' %';
}

// ---------- Eingaben ----------
function leuchte(midi, f, dauer = 0.35) {
  licht.set(midi, { farbe: f, bis: jetztSek() + dauer });
}

// Bildschirm beim Spielen nicht ausgehen lassen (Handy/Tablet)
let wachSperre = null;
async function wachHalten(an) {
  try {
    if (an && !wachSperre && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wachSperre = await navigator.wakeLock.request('screen');
      wachSperre.addEventListener('release', () => { wachSperre = null; });
    } else if (!an && wachSperre) {
      const s = wachSperre;
      wachSperre = null;
      await s.release();
    }
  } catch { /* nicht erlaubt oder nicht unterstützt */ }
}

let querTippGezeigt = false;
function querTipp() {
  if (querTippGezeigt || !lied || leinwand.passtGanz) return;
  if (window.matchMedia('(orientation: portrait)').matches && window.innerWidth < 700) {
    querTippGezeigt = true;
    toast('Tipp: Handy quer halten – dann passen mehr Tasten aufs Bild.', 4000);
  }
}

function starte() {
  if (!spiel) return;
  klang.bereit();
  if (spiel.fertig) { spiel.springeZuTakt(1); spiel.fehler = 0; spielSek = 0; fertigGezeigt = false; }
  // Übung von vorn: neue Runde für Combo und Punkte (Rekord zählt nur ohne Springen)
  if (combo && spiel.schritt === 0) { combo.neu(); spiel.gesprungen = false; }
  $('banner').hidden = true;
  laeuft = true;
  wachHalten(true);
  querTipp();
  aktualisiereKnoepfe();
}

function pausiere() {
  laeuft = false;
  if (!mikro) wachHalten(false);
  speichereStand();
  aktualisiereKnoepfe();
}

// Eine Oktave daneben (C5 statt C4)? Passiert leicht beim Suchen des mittleren C – das Spiel wartet
// dann einfach weiter, und es sieht aus, als käme nichts an. Nach drei solchen Tönen ohne Treffer: Hinweis.
const oktave = { hoch: 0, tief: 0, zuletzt: -Infinity, gemeldet: -Infinity };
function pruefeOktave(midi, quelle, extra, jetzt) {
  const soll = spiel.aktuell?.midis;
  if (!soll || quelle === 'tastatur') return;
  // Die nächsten Töne im Lied – wer eine Oktave daneben spielt, spielt meist einfach weiter
  const bald = new Set();
  for (const sch of spiel.schritte.slice(spiel.schritt, spiel.schritt + 8)) for (const m of sch.midis) bald.add(m);
  let richtung = 0;
  if (extra.oberton) {
    // Mikrofon/Kabel: Ein Liedton kam nur als Unterton eines lauteren Tons eine Oktave darüber,
    // der selbst nicht im Lied dran ist – gespielt wurde die Oktave.
    const d = (extra.eltern ?? midi) - midi;
    if (Math.abs(d) === 12 && bald.has(midi) && !bald.has(extra.eltern)) richtung = Math.sign(d);
  } else if (extra.deutlich !== false && !bald.has(midi)) {
    richtung = soll.has(midi - 12) ? 1 : soll.has(midi + 12) ? -1 : 0;
  }
  if (!richtung || jetzt - oktave.zuletzt < 0.15) return; // ein Anschlag zählt einmal (Obertöne kommen gleichzeitig)
  if (jetzt - oktave.zuletzt > 15) oktave.hoch = oktave.tief = 0;
  oktave.zuletzt = jetzt;
  const n = ++oktave[richtung > 0 ? 'hoch' : 'tief'];
  if (n < 3 || n <= oktave[richtung > 0 ? 'tief' : 'hoch'] || jetzt - oktave.gemeldet < 20) return;
  oktave.gemeldet = jetzt;
  oktave.hoch = oktave.tief = 0;
  const gesucht = [...soll].map((m) => name(m)).join(' + ');
  toast(`Eine Oktave zu ${richtung > 0 ? 'hoch' : 'tief'} – gesucht ist ${gesucht}. Das mittlere C (C4) ist bei 88 Tasten das 4. C von links, bei 61 Tasten das 3.`, 7000);
}

function eingabe(midi, quelle, extra = {}) {
  if (!spiel) return;
  const jetzt = jetztSek();
  const zeigen = quelle !== 'mikro' || (!extra.oberton && extra.deutlich !== false);
  if (einst.modus === 'anhoeren') { if (zeigen) gehoert.push({ midi, t: jetzt }); leuchte(midi, '#9aa5c4'); return; }
  pruefeOktave(midi, quelle, extra, jetzt);
  if (!laeuft && !spiel.fertig) {
    // Mikrofon: Nur ein Ton, der gerade dran ist, startet das Spiel – kein Geräusch im Raum.
    if (quelle === 'mikro' && !spiel.aktuell?.midis.has(midi)) { if (zeigen) gehoert.push({ midi, t: jetzt }); return; }
    starte();
    // Wer mit dem fälligen Ton startet, meint ihn auch: Vorlauf überspringen, sonst zählte er als „zu früh“
    if (spiel.aktuell?.midis.has(midi) && spiel.aktuell.t > spiel.zeit) spiel.zeit = spiel.aktuell.t;
  }
  const vor = spiel.schritt;
  const r = spiel.eingabe(midi, jetzt, { quelle, ...extra });
  if (aufnahme && quelle === 'mikro') aufnahme.notiere({ z: jetzt, a: 'spiel', m: midi, r: r.art, s: vor });
  // Unter „Gehört“: jeder Treffer, auch wenn er leiser ist als die Begleitung
  if (zeigen || r.art === 'weiter' || r.art === 'teil') gehoert.push({ midi, t: jetzt });
  // Treffer übers Mikrofon: So laut kommt dein Klavier an – daran misst der Hörer Geräusche.
  if (quelle === 'mikro' && mikro && (r.art === 'weiter' || r.art === 'teil') && !extra.oberton) lerneKlavier(extra.wert);
  if (r.art === 'weiter' || r.art === 'teil') { leuchte(midi, FARBEN.richtig); oktave.hoch = oktave.tief = 0; }
  else if (r.art === 'falsch') leuchte(midi, FARBEN.falsch, 0.45);
  else if (quelle !== 'mikro') leuchte(midi, '#9aa5c4');
  if (r.sprung) toast(`Stelle erkannt: weiter bei Takt ${r.sprung.takt}`);
  if (spiel.schritt !== vor) speichereStand();
}

// ---------- Eingang: eingebautes Mikrofon, USB-Soundkarte, Line-In (Klinke) ----------
async function eingaenge() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch { return []; }
}

/** Der gewählte Eingang, wenn er angeschlossen ist – notfalls am Namen erkannt (die Kennung kann sich ändern). */
async function gewaehlterEingang() {
  if (!einst.eingang) return null;
  const liste = await eingaenge();
  return liste.find((d) => d.deviceId === einst.eingang) || (einst.eingangName && liste.find((d) => d.label === einst.eingangName)) || null;
}

// „Standard - Mikrofon (USB Audio)“ → „Mikrofon (USB Audio)“ (Chrome nennt so den Standard des Systems)
const ohneStandard = (label) => label.replace(/^(Standard|Default|Kommunikation|Communications)\s*-\s*/i, '');

async function fuelleEingaenge() {
  const sel = $('eingang');
  const alle = await eingaenge();
  const std = alle.find((d) => d.deviceId === 'default');
  const liste = alle.filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const opts = [new Option(std?.label ? `Standard des Geräts (${ohneStandard(std.label)})` : 'Standard des Geräts', '')];
  liste.forEach((d, i) => opts.push(new Option(d.label || `Eingang ${i + 1}`, d.deviceId)));
  if (einst.eingang && !liste.some((d) => d.deviceId === einst.eingang)) {
    opts.push(new Option(`${einst.eingangName || 'Gewählter Eingang'} (nicht angeschlossen)`, einst.eingang));
  }
  sel.replaceChildren(...opts);
  sel.value = einst.eingang;
  $('eingangHinweis').textContent = liste.some((d) => d.label)
    ? 'Klavier per Klinkenkabel? Dann hier die USB-Soundkarte bzw. den Line-Eingang wählen.'
    : 'Klavier per Klinkenkabel? Dann hier die USB-Soundkarte bzw. den Line-Eingang wählen. Die Namen erscheinen, sobald das Mikrofon einmal an war.';
}

/** Hängt das Klavier per Kabel an diesem Eingang? Selbst gewählt oder nach dem Namen geraten. */
function istKabel(name) {
  const gewaehlt = einst.kabelJe?.[name];
  if (typeof gewaehlt === 'boolean') return gewaehlt;
  return /(^|[^a-z])(line|aux|usb audio|klinke|instrument|hi-?z)([^a-z]|$)/i.test(name || '');
}

function zeigeKabel() {
  const box = $('kabel');
  box.disabled = !mikro?.name;
  box.checked = !!mikro?.hoerer.kabel;
}

$('kabel').onchange = () => {
  if (!mikro?.name) return;
  einst.kabelJe = { ...einst.kabelJe, [mikro.name]: $('kabel').checked };
  speichereEinst();
  mikro.hoerer.kabel = $('kabel').checked;
  setzeMithoeren();
  zeigeMikroKnopf();
  zeigeMikroCheck();
};

/**
 * Klavier per Kabel über den Computer hören. Nur mit Kabel – übers Mikrofon gäbe es eine Rückkopplung.
 * Der Hochpass nimmt das Netzbrummen (50 Hz) einer Erdschleife zurück.
 */
function setzeMithoeren() {
  if (!mikro) return;
  const an = einst.mithoeren && mikro.hoerer.kabel;
  if (an && !mikro.mithoeren) {
    const hp = mikro.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 90;
    hp.Q.value = 0.7;
    mikro.quelle.connect(hp).connect(mikro.ctx.destination);
    mikro.mithoeren = hp;
  } else if (!an && mikro.mithoeren) {
    try { mikro.quelle.disconnect(mikro.mithoeren); } catch { /* schon getrennt */ }
    mikro.mithoeren.disconnect();
    mikro.mithoeren = null;
  }
  waehleAusgabe();
}

/**
 * Wohin geht der Ton? Ist die Standard-Ausgabe dasselbe Gerät wie der Kabel-Eingang (USB-Soundkarte,
 * deren Buchse das Kabel zum Klavier belegt), hört man dort nichts – dann die Lautsprecher des Computers.
 * (Windows stellt eine neu eingesteckte USB-Soundkarte gern als Standard ein.)
 */
async function waehleAusgabe() {
  const ctx = mikro?.ctx;
  if (!ctx?.setSinkId) return;
  const gruppe = mikro.stream.getAudioTracks()[0]?.getSettings?.().groupId;
  let ziel = null;
  if (mikro.hoerer.kabel && gruppe) {
    const alle = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
    const std = alle.find((d) => d.deviceId === 'default');
    if (std && std.groupId === gruppe) {
      ziel = alle.find((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications' && d.groupId !== gruppe) || null;
    }
  }
  const id = ziel?.deviceId || '';
  const jetzt = typeof ctx.sinkId === 'string' ? ctx.sinkId : '';
  if (mikro) mikro.ausgabe = ziel?.label || '';
  if (jetzt === id) return;
  try { await ctx.setSinkId(id); } catch { if (mikro) mikro.ausgabe = ''; }
}

$('eingang').onchange = async () => {
  const id = $('eingang').value;
  const d = (await eingaenge()).find((x) => x.deviceId === id);
  einst.eingang = id;
  einst.eingangName = id ? d?.label || einst.eingangName : '';
  speichereEinst();
  zeigeMikroKnopf();
  if (mikro) await mikroNeuStarten();
};

/** Mikrofon mit dem jetzt passenden Eingang neu öffnen (Eingang gewählt, eingesteckt oder abgezogen). */
async function mikroNeuStarten(hinweis) {
  if (!mikro || mikro.wechselt) return;
  mikro.wechselt = true;
  mikroAus(true);
  await mikroAn({ hinweis });
  if (!mikro) { if (!laeuft) wachHalten(false); if (spiel) spiel.nachsichtig = false; zeigeMikroCheck(); }
}

/** Steckt jemand etwas ein oder ab, den richtigen Eingang nehmen. */
async function pruefeEingangWechsel() {
  if ($('dlgEinst').open) fuelleEingaenge();
  if (!mikro || mikro.wechselt) return;
  const jetzt = mikro.stream.getAudioTracks()[0]?.getSettings?.() || {};
  if (einst.eingang) {
    // gewählter Eingang wieder da, läuft aber noch über einen anderen?
    const wahl = await gewaehlterEingang();
    if (wahl && jetzt.deviceId && wahl.deviceId !== jetzt.deviceId) mikroNeuStarten(`Eingang: ${wahl.label || 'gewählt'}`);
    return;
  }
  // Standard gewählt und das System hat umgestellt (z. B. USB-Soundkarte eingesteckt)?
  const std = (await eingaenge()).find((d) => d.deviceId === 'default');
  if (std?.groupId && jetzt.groupId && std.groupId !== jetzt.groupId) mikroNeuStarten(`Neuer Eingang: ${ohneStandard(std.label) || 'Standard'}`);
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => { pruefeEingangWechsel(); waehleAusgabe(); });

// Mikrofon bzw. Kabel. Hängt das Klavier am Kabel, heißt der Knopf so – das Mikrofon des Geräts bleibt dann aus.
function zeigeMikroKnopf() {
  const b = $('btnMikro');
  const kabel = mikro ? !!mikro.hoerer.kabel : istKabel(einst.eingangName);
  b.firstChild.nodeValue = kabel ? '🔌 ' : '🎤 ';
  b.querySelector('span').textContent = (kabel ? 'Kabel' : 'Mikrofon') + (mikro ? ' an' : '');
  b.title = kabel ? 'Klavier über das Kabel hören' : 'Klavier über das Mikrofon hören';
}

function mikroUmschalten() {
  if (mikro) { mikroAus(); return; }
  mikroAn();
}

function mikroAus(still = false) {
  if (!mikro) return;
  const warKabel = mikro.hoerer.kabel;
  if (aufnahme) beendeAufnahme();
  mikro.hoerer.stoppe();
  mikro.stream.getTracks().forEach((t) => t.stop());
  mikro.quelle.disconnect();
  mikro = null;
  $('btnMikro').classList.remove('an');
  zeigeMikroKnopf();
  setzePegelBalken(0);
  $('btnEinpegeln').disabled = true;
  $('btnAufnahme').disabled = true;
  if (still) return;
  if (!laeuft) wachHalten(false);
  if (spiel) spiel.nachsichtig = false;
  zeigeMikroCheck();
  toast(warKabel ? 'Kabel aus' : 'Mikrofon aus');
}

/** Mikrofon mit dem gewählten Eingang öffnen – ist der nicht da, den Standard nehmen. */
async function oeffneEingang() {
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  let wahl = await gewaehlterEingang();
  const mit = (d) => navigator.mediaDevices.getUserMedia({ audio: d ? { ...audio, deviceId: { exact: d.deviceId } } : audio });
  // Gewählt ist ein Kabel-Eingang, und der fehlt? Dann nicht aufs Mikrofon ausweichen.
  const kabelFehlt = () => {
    const e = new Error(`„${einst.eingangName}“ ist nicht angeschlossen – Kabel-Adapter einstecken. Das Mikrofon bleibt aus.`);
    e.name = 'KabelFehlt';
    return e;
  };
  const kabelGewaehlt = !!einst.eingang && istKabel(einst.eingangName);
  if (kabelGewaehlt && !wahl && (await eingaenge()).some((d) => d.label)) throw kabelFehlt();
  let stream;
  try {
    stream = await mit(wahl);
  } catch (err) {
    if (!wahl || err.name === 'NotAllowedError') throw err;
    wahl = null;
    stream = await mit(null);
  }
  // Ohne Erlaubnis verrät der Browser die Eingänge nicht – jetzt nachsehen, ob der gewählte doch da ist
  if (einst.eingang && !wahl) {
    wahl = await gewaehlterEingang();
    if (wahl) {
      stream.getTracks().forEach((t) => t.stop());
      stream = await mit(wahl);
    } else if (kabelGewaehlt) {
      stream.getTracks().forEach((t) => t.stop());
      throw kabelFehlt();
    } else {
      toast(`„${einst.eingangName || 'Gewählter Eingang'}“ ist nicht angeschlossen – nehme den Standard-Eingang.`, 4500);
    }
  }
  return stream;
}

async function mikroAn({ hinweis } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) { toast('Dieser Browser erlaubt hier kein Mikrofon (HTTPS nötig).', 4000); return; }
  try {
    const ctx = klang.bereit();
    const stream = await oeffneEingang();
    const quelle = ctx.createMediaStreamSource(stream);
    const spur = stream.getAudioTracks()[0];
    const geraet = spur?.getSettings ? spur.getSettings() : {};
    // Regelt das Gerät die Lautstärke selbst, zählt der Abstand zum Rauschen statt des Pegels.
    const pegelArt = geraet?.autoGainControl === true ? 'relativ' : 'absolut';
    // Tonerkennung im Hintergrund (AudioWorklet + Worker), sonst im Hauptthread
    const name = ohneStandard(spur?.label || '');
    // Kabel über „Standard“ geöffnet? Diesen Eingang merken – zieht man ihn ab, nimmt Tastenregen
    // dann nicht still das Mikrofon des Geräts.
    if (istKabel(name) && !einst.eingang) {
      const d = (await eingaenge()).find((x) => x.label === name && x.deviceId !== 'default' && x.deviceId !== 'communications');
      if (d) { einst.eingang = d.deviceId; einst.eingangName = name; speichereEinst(); }
    }
    const hoerer = new Erkennung(ctx, quelle, {
      empf: einst.empf, nurKlavier: einst.nurKlavier, kabel: istKabel(name), pegelArt, klavierListe: gemerkterKlavierpegel(pegelArt, ctx.sampleRate, name),
    }, mikroErgebnis);
    // Was macht das Gerät mit dem Ton? Viele Handys regeln trotz Bitte selbst nach.
    // spitze/lautZuletzt: Kommt am Eingang überhaupt etwas an? (Kabel im falschen Loch, Klavier leise)
    mikro = { ctx, stream, quelle, hoerer, geraet, name, zuLaut: -Infinity, seit: jetztSek(), spitze: { wert: -120, zeit: 0 }, lautZuletzt: -Infinity };
    erwartetSchluessel = '';
    aktualisiereErwartet();
    await hoerer.starte();
    setzeMithoeren();
    // Eingang weg (abgezogen, Erlaubnis entzogen, anderes Programm)? Mit dem Standard weitermachen.
    stream.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (mikro?.stream !== stream) return;
      if (mikro.hoerer.kabel) { mikroAus(); toast('Kabel-Eingang getrennt – wieder einstecken und oben auf 🔌 tippen.', 5000); return; }
      mikroNeuStarten('Eingang getrennt – weiter mit dem Standard-Eingang');
    });
    wachHalten(true);
    $('btnMikro').classList.add('an');
    zeigeMikroKnopf();
    if (spiel) spiel.nachsichtig = einst.nachsichtig;
    $('btnEinpegeln').disabled = false;
    $('btnAufnahme').disabled = false;
    const regelt = geraet.autoGainControl === true || geraet.noiseSuppression === true;
    if (hinweis) toast(hinweis, 3500);
    else if (hoerer.kabel) toast(einst.mithoeren ? 'Kabel an – spiel einfach los.' : 'Kabel an – spiel einfach los. Klavier stumm? Einstellungen › „Klavier über den Computer hören“.', 4500);
    else toast(regelt
      ? 'Mikrofon an. Dein Gerät regelt die Lautstärke selbst – Tastenregen gleicht das aus. Kurz still sein zum Einpegeln.'
      : 'Mikrofon an – spiel einfach los. Zum Einpegeln kurz still sein.', regelt ? 5000 : 3500);
    zeigeMikroCheck();
  } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Mikrofon wurde nicht erlaubt.' : err.name === 'KabelFehlt' ? err.message : 'Mikrofon geht nicht: ' + err.message, 4500);
    zeigeMikroKnopf();
  }
}

/** Neue Anschläge vom Mikrofon (aus dem Hintergrund-Thread oder dem Rückfall im Hauptthread). */
function mikroErgebnis({ ev, spitze }) {
  if (!mikro) return;
  const jetzt = jetztSek();
  if (spitze > 0.98) mikro.zuLaut = jetzt;
  // Kommt am Eingang etwas an? Höchster Pegel der letzten Sekunden
  const p = mikro.hoerer.pegel;
  if (p > stilleDb()) mikro.lautZuletzt = jetzt;
  if (p > mikro.spitze.wert || jetzt - mikro.spitze.zeit > 8) mikro.spitze = { wert: p, zeit: jetzt };
  if (aufnahme) protokolliere(ev);
  // Liefert das Klavier per MIDI, zählt das Mikrofon nicht – sonst käme jeder Ton doppelt an
  if (midiSpielt()) return;
  for (const e of ev) eingabe(e.midi, 'mikro', { oberton: e.oberton, eltern: e.eltern, deutlich: e.deutlich, beginn: e.t, wert: e.wert });
}

/** Was ist im Lied gerade dran? Alles andere prüft der Hörer strenger. */
let erwartetSchluessel = '';
function aktualisiereErwartet() {
  if (!mikro) return;
  // nur neu berechnen, wenn sich Schritt oder Liedzeit (auf 0,1 s) geändert haben
  const schluessel = spiel ? `${lied.id}|${hand}|${spiel.schritt}|${Math.round(spiel.zeit * 10)}|${einst.nurKlavier}|${spiel.tempo}` : `-|${einst.nurKlavier}`;
  if (schluessel === erwartetSchluessel) return;
  erwartetSchluessel = schluessel;
  mikro.hoerer.setzeErwartet(
    einst.nurKlavier ? (spiel ? spiel.erwarteteToene() : new Set()) : null,
    einst.nurKlavier && spiel ? spiel.zielToene() : null,
  );
}

// Wie laut das Klavier am Mikrofon ankommt, wird gelernt und gemerkt (gleicher Platz fürs Handy).
const KLAVIER_SPEICHER = 'tastenregen.klavierpegel';
function gemerkterKlavierpegel(pegelArt, sampleRate, eingang) {
  try {
    const g = JSON.parse(localStorage.getItem(KLAVIER_SPEICHER));
    // Übers Kabel kommt das Klavier ganz anders laut an als übers Handy-Mikrofon
    if (g && g.art === pegelArt && g.sr === sampleRate && (g.eingang === undefined || g.eingang === eingang)) return g.liste || [];
  } catch { /* nichts gemerkt */ }
  return [];
}
let klavierGemerkt = 0;
function lerneKlavier(wert) {
  const h = mikro.hoerer;
  h.lerneKlavier(wert);
  if (jetztSek() - klavierGemerkt > 5) {
    klavierGemerkt = jetztSek();
    localStorage.setItem(KLAVIER_SPEICHER, JSON.stringify({ art: h.pegelArt, sr: mikro.ctx.sampleRate, eingang: mikro.name, liste: h.klavierListe }));
  }
}

// ---------- Aufnahme für die Fehlersuche ----------
let aufnahme = null;
let aufnahmeDatei = null;
let letzterZiel = '';

function protokolliere(ev) {
  const h = mikro.hoerer;
  // warum Töne verworfen wurden (inkl. Bestätigungs-Bedingungen)
  for (const p of h.protokoll || []) aufnahme.notiere({ z: +p.zeit.toFixed(3), a: 'weg', m: p.midi, t: +p.t.toFixed(3), g: p.grund, e: p.erw, an: p.anstieg });
  if (h.protokoll) h.protokoll.length = 0;
  for (const e of ev) {
    aufnahme.notiere({ z: +e.bestaetigt.toFixed(3), a: 'ton', m: e.midi, t: +e.t.toFixed(3), e: e.erwartet, ob: e.oberton, el: e.eltern,
      d: e.deutlich, w: +(e.wert ?? 0).toFixed(1), an: e.anstieg, gl: +(e.gleiten ?? 0).toFixed(1), ga: e.geistArt });
  }
  // was das Spiel gerade sucht
  const ziel = spiel?.aktuell ? [...spiel.aktuell.midis].join(',') + '@' + spiel.schritt : '';
  if (ziel !== letzterZiel) { letzterZiel = ziel; aufnahme.notiere({ z: +jetztSek().toFixed(3), a: 'ziel', s: spiel?.schritt ?? -1, m: spiel?.aktuell ? [...spiel.aktuell.midis] : [] }); }
}

function starteAufnahme() {
  if (!mikro || aufnahme) return;
  aufnahmeDatei = null;
  letzterZiel = '';
  mikro.hoerer.protokoll = [];
  aufnahme = new Aufnahme(mikro.ctx, mikro.quelle, jetztSek(), { voll: () => beendeAufnahme(true) });
  $('btnMikro').classList.add('nimmt');
  zeigeAufnahme();
  toast(`Aufnahme läuft (höchstens ${MAX_SEK} s) – spiel die Stelle, an der es hakt.`, 4000);
}

function beendeAufnahme(voll = false) {
  if (!aufnahme) return;
  aufnahme.stoppe();
  const h = mikro?.hoerer;
  const meta = {
    format: 'tastenregen-aufnahme-1', datum: new Date().toISOString(), sr: aufnahme.sr, sekunden: +aufnahme.sekunden.toFixed(2),
    geraet: mikro?.geraet, mikrofon: mikro?.name, browser: navigator.userAgent,
    einst: { empf: einst.empf, nurKlavier: einst.nurKlavier, nachsichtig: einst.nachsichtig, tempo: einst.tempo, modus: einst.modus },
    lied: lied?.titel, liedId: liedEintrag?.id, hand, pegelArt: h?.pegelArt, klavier: h?.klavierListe, rechenzeit: h?.rechenzeit, hintergrund: h?.imHintergrund, ausgelassen: h?.ausgelassen,
  };
  const name = `tastenregen-aufnahme-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.wav`;
  aufnahmeDatei = new File([aufnahme.blob(meta)], name, { type: 'audio/wav' });
  if (h) h.protokoll = null;
  aufnahme = null;
  $('btnMikro').classList.remove('nimmt');
  zeigeAufnahme();
  toast(voll ? `Aufnahme fertig (${MAX_SEK} s). In ⚙ speichern oder teilen.` : 'Aufnahme fertig – speichern oder teilen.', 4000);
}

function zeigeAufnahme() {
  const b = $('btnAufnahme');
  b.textContent = aufnahme ? `⏹ Aufnahme beenden (${Math.floor(aufnahme.sekunden)} s)` : '⏺ Aufnahme für Fehlersuche';
  b.classList.toggle('nimmt', !!aufnahme);
  $('btnAufnahmeSpeichern').hidden = !aufnahmeDatei;
  $('btnAufnahmeTeilen').hidden = !aufnahmeDatei || !(navigator.canShare && navigator.canShare({ files: [aufnahmeDatei] }));
}

$('btnAufnahme').onclick = () => (aufnahme ? beendeAufnahme() : starteAufnahme());
$('btnAufnahmeSpeichern').onclick = () => {
  if (!aufnahmeDatei) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(aufnahmeDatei);
  a.download = aufnahmeDatei.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
$('btnAufnahmeTeilen').onclick = async () => {
  try { await navigator.share({ files: [aufnahmeDatei], title: 'Tastenregen-Aufnahme' }); } catch { /* abgebrochen */ }
};

// Unter diesem Pegel (dBFS) erkennt der Hörer nichts – gleiche Grenze wie sein pegelTor
const stilleDb = () => -50 - 2.5 * einst.empf;
/** Mikrofon an, aber seit `sek` Sekunden kommt am Eingang nichts Hörbares an? */
function keinSignal(sek = 6) {
  if (!mikro || midiSpielt()) return false;
  const jetzt = jetztSek();
  return jetzt - mikro.seit > sek && jetzt - mikro.lautZuletzt > sek;
}

// MIDI-Zustand in den Einstellungen
function zeigeMidiInfo() {
  const info = $('midiInfo');
  const zeile = (text, art) => { const d = document.createElement('div'); d.textContent = text; if (art) d.className = art; return d; };
  let inhalt;
  if (!navigator.requestMIDIAccess) {
    inhalt = [zeile('🎹 MIDI: Dieser Browser kann kein MIDI – Chrome oder Edge nehmen (am iPhone geht MIDI im Browser nicht).')];
  } else if (!midiZugang) {
    inhalt = [zeile('🎹 MIDI: aus. Ist das Klavier per USB-Kabel verbunden, oben auf 🎹 tippen.')];
  } else if (!midiZugang.inputs.size) {
    inhalt = [
      zeile('🎹 MIDI: kein Gerät gefunden.', 'warn'),
      zeile('Klavier einschalten. USB-Kabel in die eckige Buchse „USB to Host“ am Klavier stecken (nicht in die flache für USB-Sticks). Ein Datenkabel nehmen – manche Ladekabel können keine Daten. Am Handy: USB-OTG-Adapter.', 'warn'),
    ];
  } else {
    const namen = [...midiZugang.inputs.values()].map((i) => i.name).join(', ');
    const zuletzt = midiSpielt() ? ' – liefert Töne, das Mikrofon zählt solange nicht'
      : letzterMidiTon !== null ? ` – zuletzt ${name(letzterMidiTon)}` : ' – noch keine Taste gedrückt';
    inhalt = [zeile(`🎹 MIDI: ${namen}${zuletzt}`, 'gut')];
  }
  info.replaceChildren(...inhalt);
}

// Mikrofon-Check in den Einstellungen
function zeigeMikroCheck() {
  const info = $('mikroInfo');
  if (!mikro) { info.textContent = 'Mikrofon ist aus. Tippe oben auf 🎤.'; return; }
  const g = mikro.geraet;
  const zeile = (text, art) => { const li = document.createElement('li'); li.textContent = text; if (art) li.className = art; return li; };
  const status = (wert, an, aus) => (wert === true ? an : wert === false ? aus : null);
  const ul = document.createElement('ul');
  if (mikro.name) ul.append(zeile(mikro.name));
  ul.append(zeile(`Abtastrate ${Math.round(mikro.ctx.sampleRate / 100) / 10} kHz`));
  const agc = status(g.autoGainControl, 'Automatische Lautstärke: an (wird ausgeglichen)', 'Automatische Lautstärke: aus');
  if (agc) ul.append(zeile(agc, g.autoGainControl ? 'warn' : 'gut'));
  const ns = status(g.noiseSuppression, 'Rauschunterdrückung: an – kann leise Töne schlucken', 'Rauschunterdrückung: aus');
  if (ns) ul.append(zeile(ns, g.noiseSuppression ? 'warn' : 'gut'));
  if (g.autoGainControl === undefined && g.noiseSuppression === undefined) ul.append(zeile('Dein Browser verrät nicht, ob er den Ton bearbeitet.'));
  if (jetztSek() - mikro.zuLaut < 3) ul.append(zeile('Zu laut – der Eingang übersteuert. Handy weiter weg stellen bzw. bei Kabel die Lautstärke am Klavier leiser drehen.', 'warn'));
  if (mikro.hoerer.kabel) ul.append(zeile('Kabel-Modus: kurz gespielte Töne vom Digitalpiano zählen', 'gut'));
  if (mikro.mithoeren) ul.append(zeile(`Klavier ist zu hören${mikro.ausgabe ? ' über ' + mikro.ausgabe : ''}`, 'gut'));
  else if (mikro.ausgabe) ul.append(zeile(`Ton der App über ${mikro.ausgabe}`, 'gut'));
  if (midiSpielt()) ul.append(zeile('MIDI liefert gerade die Töne – das Mikrofon zählt solange nicht.', 'gut'));
  else if (keinSignal()) {
    ul.append(zeile(`Am Eingang kommt fast nichts an (höchstens ${Math.round(mikro.spitze.wert)} dB). Spiel ein paar Töne – bleibt es so:`, 'warn'));
    ul.append(zeile('Kabel: Am Klavier in Phones, Line Out oder AUX OUT stecken – AUX IN ist ein Eingang, da kommt nichts heraus. Am Computer in den Mikrofon- oder Line-Eingang, nicht in den Kopfhörer-Ausgang. Ein 3-poliger Klinkenstecker in einer 4-poligen Headset-Buchse liefert keinen Ton (dafür gibt es Y-Adapter Kopfhörer/Mikrofon). Lautstärke am Klavier aufdrehen.', 'warn'));
    ul.append(zeile('Oben unter „Eingang“ prüfen, ob der richtige gewählt ist.', 'warn'));
  }
  if (einst.nurKlavier) {
    const n = mikro.hoerer.klavierListe.length;
    ul.append(n >= 3
      ? zeile(`Klavier gelernt (${n} Töne) – deutlich leisere Geräusche werden ignoriert`, 'gut')
      : zeile('Klavier noch nicht gelernt – spiel ein paar Töne aus dem Lied'));
  }
  if (mikro.hoerer.rechenzeit !== undefined) {
    const ms = mikro.hoerer.rechenzeit;
    const wo = mikro.hoerer.imHintergrund ? 'im Hintergrund' : 'im Hauptthread';
    const aus = mikro.hoerer.ausgelassen ? ` · ${mikro.hoerer.ausgelassen} Messungen ausgelassen` : '';
    ul.append(zeile(`Rechenzeit ${ms.toFixed(1)} ms je Messung (${Math.round((ms / 25) * 100)} %, ${wo})${aus}${ms > 12 ? ' – das Gerät ist knapp, andere Apps schließen hilft' : ''}`, ms > 12 ? 'warn' : null));
  }
  // Was hat der Hörer in den letzten 30 s mit Tönen gemacht, die dran waren?
  const GRUND = {
    'nicht mehr stark': 'zu kurz', gleitet: 'Tonhöhe gleitet', 'verklingt (kurz)': 'verklingt zu schnell',
    'verklingt (lang)': 'verklingt zu schnell', 'teiltöne': 'zu wenig Obertöne', 'kein anschlag': 'kein Anschlag',
    'zu leise': 'leiser als dein Klavier',
  };
  const jetzt = jetztSek();
  const letzte = mikro.hoerer.statistik.filter((x) => jetzt - x.zeit < 30);
  if (letzte.length) {
    const dran = letzte.filter((x) => x.erw);
    const zahl = {};
    for (const x of dran) if (x.grund !== 'erkannt') { const g = GRUND[x.grund] || x.grund; zahl[g] = (zahl[g] || 0) + 1; }
    const erkannt = dran.filter((x) => x.grund === 'erkannt').length;
    const weg = Object.entries(zahl).sort((a, b) => b[1] - a[1]).map(([g, n]) => `${n}× ${g}`).join(', ');
    const fremd = letzte.filter((x) => !x.erw && x.grund !== 'erkannt').length;
    ul.append(zeile(`Letzte 30 s: ${erkannt} Töne erkannt${weg ? ' · nicht gezählt: ' + weg : ''}${fremd ? ` · ${fremd} Geräusche/fremde Töne ignoriert` : ''}`));
  }
  info.replaceChildren(ul);
}
setInterval(() => {
  if (!$('dlgEinst').open) return;
  if (mikro) {
    const p = Math.max(0, Math.min(1, (mikro.hoerer.pegel + 70) / 70));
    $('pegelCheck').style.width = (p * 100).toFixed(0) + '%';
    $('pegelCheck').classList.toggle('zuLaut', jetztSek() - mikro.zuLaut < 0.5);
  } else {
    $('pegelCheck').style.width = '0';
  }
  zeigeMikroCheck();
  zeigeMidiInfo();
  zeigeKabel();
  if (aufnahme) zeigeAufnahme();
}, 250);

let zuLautGemeldet = -Infinity;
setInterval(() => {
  if (mikro && jetztSek() - mikro.zuLaut < 1 && jetztSek() - zuLautGemeldet > 30) {
    zuLautGemeldet = jetztSek();
    toast('Zu laut fürs Mikrofon – stell das Handy weiter weg bzw. dreh bei Kabel das Klavier leiser.', 4500);
  }
  // Läuft das Spiel, aber am Eingang kommt gar nichts an? Einmal je Mikrofon-Start Bescheid sagen
  if (mikro && laeuft && !mikro.stilleGemeldet && keinSignal(12)) {
    mikro.stilleGemeldet = true;
    toast('Am Eingang kommt kein Ton an – unter Einstellungen › Anschluss steht, woran es liegen kann.', 6000);
  }
}, 500);

$('btnEinpegeln').onclick = () => {
  if (!mikro) return;
  localStorage.removeItem(KLAVIER_SPEICHER);
  mikro.hoerer.neuEinpegeln();
  if (aufnahme) aufnahme.notiere({ z: jetztSek(), a: 'einpegeln' });
  toast('Neu einpegeln – bitte 2 Sekunden still sein, dann ein paar Töne aus dem Lied spielen.', 4000);
};

// MIDI
let letzteMidiNote = -Infinity, letzterMidiTon = null;
/** Kamen gerade Töne per MIDI? Dann hat MIDI Vorrang vor dem Mikrofon. */
const midiSpielt = () => jetztSek() - letzteMidiNote < 8;

function midiNachricht(e) {
  const [st, d1, d2] = e.data;
  const art = st & 0xf0;
  if (art === 0x90 && d2 > 0) {
    letzteMidiNote = jetztSek();
    letzterMidiTon = d1;
    eingabe(d1, 'midi');
  }
}

async function midiAn(still = false) {
  if (!navigator.requestMIDIAccess) {
    if (!still) toast('Dieser Browser kann kein MIDI. Chrome oder Edge nehmen.', 4000);
    return;
  }
  try {
    midiZugang = await navigator.requestMIDIAccess();
    let vorher = null;
    const verbinde = () => {
      const namen = [];
      for (const inp of midiZugang.inputs.values()) { inp.onmidimessage = midiNachricht; namen.push(inp.name); }
      // Klavier eingesteckt oder abgezogen, während die Seite offen ist
      if (vorher) {
        const neu = namen.filter((n) => !vorher.includes(n));
        if (neu.length) toast(`🎹 ${neu[0]} verbunden – die Töne kommen jetzt direkt per MIDI.`, 4000);
        else if (namen.length < vorher.length) toast('MIDI-Gerät getrennt.', 3000);
      }
      vorher = namen;
      if ($('dlgEinst').open) zeigeMidiInfo();
      const b = $('btnMidi');
      b.classList.toggle('an', namen.length > 0);
      b.classList.toggle('warn', namen.length === 0);
      b.querySelector('span').textContent = namen.length ? namen[0].slice(0, 18) : 'MIDI: kein Gerät';
      b.title = namen.length ? 'Verbunden: ' + namen.join(', ') : 'Kein MIDI-Gerät gefunden – Digitalpiano per USB anschließen';
    };
    midiZugang.onstatechange = verbinde;
    verbinde();
    einst.midi = true;
    speichereEinst();
    if (!still) toast(midiZugang.inputs.size ? 'MIDI verbunden' : 'Kein MIDI-Gerät gefunden – Digitalpiano per USB anschließen', 3500);
  } catch {
    if (!still) toast('MIDI wurde nicht erlaubt.', 3500);
  }
}

// Computertastatur
const CODES = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16 };
const tippFeld = (e) => e.target.closest?.('input, textarea, select') || document.querySelector('dialog[open]');
document.addEventListener('keydown', (e) => {
  if (tippFeld(e)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space') {
    e.preventDefault();
    // Hat ein Knopf (z. B. „Start“) noch den Fokus, würde er sonst beim Loslassen
    // der Leertaste zusätzlich ausgelöst – und Start/Pause hebt sich auf.
    if (e.target.closest?.('button')) e.target.blur();
    if (!e.repeat) { if (laeuft) pausiere(); else starte(); }
    return;
  }
  if (e.code === 'ArrowLeft') { e.preventDefault(); taktSprung(-1); return; }
  if (e.code === 'ArrowRight') { e.preventDefault(); taktSprung(1); return; }
  if (e.code === 'Home') { e.preventDefault(); anfang(); return; }
  if (e.code === 'KeyZ' || e.code === 'KeyX') {
    einst.oktave = Math.max(1, Math.min(7, einst.oktave + (e.code === 'KeyX' ? 1 : -1)));
    speichereEinst();
    $('oktavAnzeige').textContent = 'C' + einst.oktave;
    toast(`Computertastatur: A = C${einst.oktave}`, 1500);
    return;
  }
  if (e.repeat || !(e.code in CODES)) return;
  const midi = (einst.oktave + 1) * 12 + CODES[e.code];
  tastenTon(midi);
  eingabe(midi, 'tastatur');
});
document.addEventListener('keyup', (e) => { if (e.code === 'Space' && !tippFeld(e)) e.preventDefault(); });

// Klang für Computertastatur und Klick – nicht, solange das Mikrofon zuhört,
// sonst würde es den Lautsprecher als zweiten Anschlag mithören.
function tastenTon(midi) {
  if (einst.tastenklang && !mikro) klang.spiele(midi, 0.5);
}

// Klick auf die Klaviatur
$('leinwand').addEventListener('pointerdown', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const m = leinwand.tasteBei(e.clientX - r.left, e.clientY - r.top);
  if (m === null) return;
  e.preventDefault();
  tastenTon(m);
  eingabe(m, 'tastatur');
});

// ---------- Steuerung ----------
function taktSprung(d) {
  if (!spiel) return;
  spiel.springeZuTakt(spiel.takt + d);
  $('banner').hidden = true;
  speichereStand();
}
function anfang() {
  if (!spiel) return;
  spiel.springeZuTakt(1);
  fertigGezeigt = false;
  $('banner').hidden = true;
  speichereStand();
  aktualisiereKnoepfe();
}

$('btnStart').onclick = () => (laeuft ? pausiere() : starte());
$('btnAnfang').onclick = anfang;
$('btnZurueck').onclick = () => taktSprung(-1);
$('btnVor').onclick = () => taktSprung(1);
$('btnMikro').onclick = mikroUmschalten;
$('btnMidi').onclick = () => midiAn(false);
$('btnLieder').onclick = () => { zeigeLiederliste(); $('dlgLieder').showModal(); };
$('btnEinst').onclick = () => { fuelleEingaenge(); zeigeKabel(); zeigeMidiInfo(); zeigeMikroCheck(); $('dlgEinst').showModal(); };

let anhoerenAb = null; // Übungsstelle, bevor man auf „Anhören“ umgeschaltet hat
for (const b of document.querySelectorAll('#modusGruppe button')) {
  b.onclick = () => {
    if (b.dataset.modus === einst.modus) return;
    if (spiel && b.dataset.modus === 'anhoeren') anhoerenAb = spiel.aktuell?.t ?? null;
    einst.modus = b.dataset.modus;
    speichereEinst();
    if (spiel && einst.modus === 'warten') { spiel.setzeModi(modi); fertigGezeigt = false; }
    aktualisiereKnoepfe();
  };
}
for (const b of document.querySelectorAll('#handGruppe button')) {
  b.onclick = () => {
    if (!spiel) return;
    hand = b.dataset.hand;
    modi = modiFuer(hand);
    spiel.setzeModi(modi);
    for (const x of document.querySelectorAll('#handGruppe button')) x.classList.toggle('an', x === b);
    speichereStand();
  };
}
$('tempo').oninput = () => {
  einst.tempo = Number($('tempo').value);
  $('tempoWert').textContent = einst.tempo + ' %';
  speichereEinst();
};

// Fortschrittsbalken: tippen oder ziehen, um zu einer Stelle zu springen
function springeAufBalken(e) {
  if (!spiel || !lied || !spiel.schritte.length) return;
  const r = $('fortschritt').getBoundingClientRect();
  const anteil = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  const ziel = spiel.schritte[Math.min(spiel.schritte.length - 1, Math.floor(anteil * spiel.schritte.length))];
  if (ziel) spiel.springeZuZeit(ziel.t);
  fertigGezeigt = false;
  $('banner').hidden = true;
}
$('fortschritt').addEventListener('pointerdown', (e) => {
  e.currentTarget.setPointerCapture(e.pointerId);
  springeAufBalken(e);
});
$('fortschritt').addEventListener('pointermove', (e) => {
  if (e.currentTarget.hasPointerCapture(e.pointerId)) springeAufBalken(e);
});
$('fortschritt').addEventListener('pointerup', () => speichereStand());
$('fortschritt').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); taktSprung(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); taktSprung(1); }
});

// Willkommen
for (const b of document.querySelectorAll('[data-beispiel]')) b.onclick = () => oeffneEingebaut(b.dataset.beispiel);
// Startseite: Fingerübungen bzw. Blues in der Liedauswahl zeigen
const zeigeAbschnitt = (id) => {
  zeigeLiederliste();
  $('dlgLieder').showModal();
  $(id).scrollIntoView({ block: 'start' });
};
$('btnUebungen').onclick = () => zeigeAbschnitt('ueberUebungen');
$('btnBlues').onclick = () => zeigeAbschnitt('ueberBlues');
$('btnLinks').onclick = () => zeigeAbschnitt('ueberLinks');
$('dateiWillkommen').onchange = (e) => oeffneDatei(e.target.files[0]);
$('datei').onchange = (e) => oeffneDatei(e.target.files[0]);

// Ziehen und Ablegen (überall)
const ablage = $('ablage');
window.addEventListener('dragover', (e) => { e.preventDefault(); ablage.classList.add('drueber'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) ablage.classList.remove('drueber'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  ablage.classList.remove('drueber');
  const f = e.dataTransfer?.files?.[0];
  if (f) oeffneDatei(f);
});

// Noten eintippen
$('btnText').onclick = () => {
  const text = $('textNoten').value;
  const { lied: neu, fehler } = leseNotation(text);
  if (fehler.length) { $('textFehler').textContent = fehler.slice(0, 3).join(' · '); return; }
  if (!neu.noten.length) { $('textFehler').textContent = 'Keine Noten gefunden.'; return; }
  $('textFehler').textContent = '';
  const eintrag = { id: 'text-' + kurzHash(text), titel: neu.titel, art: 'text', daten: text, datum: Date.now() };
  speichereEigenes(eintrag);
  $('dlgLieder').close();
  oeffneLied(ladeEigenes(eintrag), eintrag);
};

// Einstellungen
function bindeEinst() {
  const r = (id, key, fmt, nachher) => {
    const el = $(id);
    el.value = einst[key];
    const out = $(id + 'Wert');
    if (out) out.textContent = fmt(einst[key]);
    el.oninput = () => { einst[key] = Number(el.value); if (out) out.textContent = fmt(einst[key]); speichereEinst(); nachher?.(); };
  };
  r('empf', 'empf', (v) => String(v), () => mikro?.hoerer.setzeEmpfindlichkeit(einst.empf));
  r('sicht', 'sicht', (v) => `${v} s`);
  $('namen').value = einst.namen;
  $('namen').onchange = () => { einst.namen = $('namen').value; speichereEinst(); };
  const h = (id, key, nachher) => {
    $(id).checked = !!einst[key];
    $(id).onchange = () => { einst[key] = $(id).checked; speichereEinst(); nachher?.(); };
  };
  h('stelleFinden', 'stelleFinden', () => { if (spiel) spiel.stelleFinden = einst.stelleFinden; });
  h('nachsichtig', 'nachsichtig', () => { if (spiel) spiel.nachsichtig = einst.nachsichtig && !!mikro; });
  h('begleitung', 'begleitung');
  h('nurKlavier', 'nurKlavier', () => { if (mikro) mikro.hoerer.nurKlavier = einst.nurKlavier; zeigeMikroCheck(); });
  h('mithoeren', 'mithoeren', () => { setzeMithoeren(); zeigeMikroCheck(); });
  h('tastenklang', 'tastenklang');
  $('oktavAnzeige').textContent = 'C' + einst.oktave;
}

$('dlgFertig').addEventListener('close', () => {
  const w = $('dlgFertig').returnValue;
  if (w === 'nochmal') { anfang(); spiel.fehler = 0; spielSek = 0; starte(); }
  if (w === 'lieder') { zeigeLiederliste(); $('dlgLieder').showModal(); }
  if (w === 'naechste' && naechsteUebung) oeffneEingebaut(naechsteUebung.id);
});

// Vollbild (wo der Browser es kann – nicht auf dem iPhone)
if (document.fullscreenEnabled) {
  const b = $('btnVoll');
  b.hidden = false;
  b.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}));
  document.addEventListener('fullscreenchange', () => { b.textContent = document.fullscreenElement ? '🗗' : '⛶'; });
}

// ---------- Start ----------
function groesse() { leinwand.groesse(); letzteZeichnung = 0; }
window.addEventListener('resize', groesse);
window.addEventListener('orientationchange', () => setTimeout(groesse, 250));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && laeuft) pausiere();
  if (!document.hidden) {
    if (laeuft || mikro) wachHalten(true);
    // Handy: Nach Bildschirmsperre oder Anruf ist der Ton angehalten
    if (klang.ctx && klang.ctx.state !== 'running') klang.ctx.resume().catch(() => {});
  }
});

// Offline nutzbar (nur auf der echten Seite, nicht beim lokalen Entwickeln)
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Für die Fehlersuche in der Browserkonsole
window.tastenregen = {
  get lied() { return lied; }, get spiel() { return spiel; }, get laeuft() { return laeuft; },
  get mikro() { return mikro; }, einst, eingabe, starte, pausiere,
};

bindeEinst();
aktualisiereKnoepfe();
groesse();
requestAnimationFrame(bild);
zeigeMikroKnopf();
if (einst.midi) midiAn(true);
// MIDI schon einmal erlaubt? Dann gleich verbinden (fragt nicht nach)
else navigator.permissions?.query({ name: 'midi' }).then((p) => { if (p.state === 'granted') midiAn(true); }).catch(() => {});

(async () => {
  const ausAdresse = decodeURIComponent((location.hash.match(/lied=([^&]+)/) || [])[1] || '');
  const id = ausAdresse || localStorage.getItem('tastenregen.zuletzt');
  if (!id) return;
  if (VORLAGEN.some((e) => e.id === id)) await oeffneEingebaut(id);
  else oeffneEigenes(id);
})();
