// Eingebaute Lieder und Hilfen zum Laden.
import { leseMidi, midiZuLied } from './midi.js';
import { leseNotation } from './notation.js';

// Reihenfolge nach Schwierigkeit: leicht → mittel → schwer
export const EINGEBAUT = [
  {
    id: 'entchen',
    titel: 'Alle meine Entchen',
    komponist: 'Kinderlied',
    stufe: 'leicht',
    info: 'Nur rechte Hand, nur weiße Tasten',
    text: `Tempo: 100
Takt: 4/4
R: C4 D E F | G:2 G:2 | A A A A | G:4 | A A A A | G:4 | F F F F | E:2 E:2 | D D D D | C:4`,
  },
  {
    id: 'freude',
    titel: 'Ode an die Freude',
    komponist: 'Ludwig van Beethoven',
    stufe: 'mittel',
    info: 'Melodie rechts, einfache Bassnoten links',
    text: `Tempo: 96
Takt: 4/4
R: E4 E F G | G F E D | C C D E | E:1.5 D:0.5 D:2
R: E E F G | G F E D | C C D E | D:1.5 C:0.5 C:2
L: C3:4 | G2:4 | C3:4 | G2:4
L: C3:4 | G2:4 | C3:4 | G2:2 C3:2`,
  },
  {
    id: 'menuett-g',
    titel: 'Menuett in G',
    komponist: 'Christian Petzold',
    stufe: 'mittel',
    info: 'Aus dem Notenbüchlein für Anna Magdalena Bach, 1. Teil · 3/4',
    // Eigenes Arrangement: Melodie wie im Original, Bass vereinfacht.
    text: `Tempo: 100
Takt: 3/4
R: D5 G4:0.5 A4:0.5 H4:0.5 C5:0.5 | D5 G4 G4 | E5 C5:0.5 D5:0.5 E5:0.5 Fis5:0.5 | G5 G4 G4
R: C5 D5:0.5 C5:0.5 H4:0.5 A4:0.5 | H4 C5:0.5 H4:0.5 A4:0.5 G4:0.5 | Fis4 G4:0.5 A4:0.5 H4:0.5 G4:0.5 | A4:3
R: D5 G4:0.5 A4:0.5 H4:0.5 C5:0.5 | D5 G4 G4 | E5 C5:0.5 D5:0.5 E5:0.5 Fis5:0.5 | G5 G4 G4
R: C5 D5:0.5 C5:0.5 H4:0.5 A4:0.5 | H4 C5:0.5 H4:0.5 A4:0.5 G4:0.5 | A4 H4:0.5 A4:0.5 G4:0.5 Fis4:0.5 | G4:3
L: G3:3 | H3:3 | C4:3 | H3:3 | A3:3 | G3:3 | D3:3 | D3 Fis3 A3
L: G3:3 | H3:3 | C4:3 | H3:3 | A3:3 | G3:3 | D3:2 Fis3:1 | G2:3`,
  },
  {
    id: 'greensleeves',
    titel: 'Greensleeves',
    komponist: 'Volkslied aus England',
    stufe: 'mittel',
    info: 'Melodie rechts, gebrochene Akkorde links · 3/4',
    // Eigenes Arrangement: Strophe und Refrain, links Grundton–Quinte–Oktave.
    text: `Tempo: 90
Takt: 3/4
# Auftakt
R: -:2 A4
R: C5:2 D5 | E5:1.5 F5:0.5 E5 | D5:2 H4 | G4:1.5 A4:0.5 H4 | C5:2 A4 | A4:1.5 Gis4:0.5 A4 | H4:2 Gis4 | E4:2 A4
R: C5:2 D5 | E5:1.5 F5:0.5 E5 | D5:2 H4 | G4:1.5 A4:0.5 H4 | C5:1.5 H4:0.5 A4 | Gis4:1.5 Fis4:0.5 Gis4 | A4:6
# Refrain
R: G5:3 | G5:1.5 Fis5:0.5 E5 | D5:2 H4 | G4:1.5 A4:0.5 H4 | C5:2 A4 | A4:1.5 Gis4:0.5 A4 | H4:2 Gis4 | E4:3
R: G5:3 | G5:1.5 Fis5:0.5 E5 | D5:2 H4 | G4:1.5 A4:0.5 H4 | C5:1.5 H4:0.5 A4 | Gis4:1.5 Fis4:0.5 Gis4 | A4:6
L: -:3 | A2 E3 A3 | C3 G3 C4 | G2 D3 G3 | E2 H2 E3 | A2 E3 A3 | A2 E3 A3 | E2 H2 Gis3 | E2 H2 Gis3
L: A2 E3 A3 | C3 G3 C4 | G2 D3 G3 | E2 H2 E3 | A2 E3 A3 | E2 H2 Gis3 | A2 E3 A3 | A2 E3 A3
L: C3 G3 C4 | E2 H2 E3 | G2 D3 G3 | E2 H2 E3 | A2 E3 A3 | A2 E3 A3 | E2 H2 Gis3 | E2 H2 Gis3
L: C3 G3 C4 | E2 H2 E3 | G2 D3 G3 | E2 H2 E3 | A2 E3 A3 | E2 H2 Gis3 | A2 E3 A3 | A2+A3:3`,
  },
  {
    id: 'canon-in-d',
    titel: 'Canon in D',
    komponist: 'Johann Pachelbel',
    stufe: 'mittel',
    info: 'Bass in Halben links, rechts 6 Variationen bis zu Achteln und Terzen',
    // Eigenes, vereinfachtes Arrangement. Akkordfolge je 4 Takte:
    // D – A – h – fis – G – D – G – A, der Bass wiederholt sie die ganze Zeit.
    text: `Tempo: 100
Takt: 4/4
# Einleitung: Bass allein
R: -:16
# 1: Halbe
R: Fis5:2 E5:2 | D5:2 Cis5:2 | H4:2 A4:2 | H4:2 Cis5:2
# 2: Halbe, tiefer
R: D5:2 Cis5:2 | H4:2 A4:2 | G4:2 Fis4:2 | G4:2 E4:2
# 3: Viertel
R: D4 Fis4 A4 G4 | Fis4 D4 Fis4 E4 | D4 H3 D4 A4 | G4 H4 A4 G4
# 4: Viertel und Achtel
R: Fis5 E5:0.5 D5:0.5 E5 Cis5:0.5 A4:0.5 | D5 Cis5:0.5 H4:0.5 Cis5 A4:0.5 Fis4:0.5
R: H4 A4:0.5 G4:0.5 A4 Fis4:0.5 D4:0.5 | G4 H4:0.5 D5:0.5 Cis5 E5:0.5 A5:0.5
# 5: Terzen
R: D5+Fis5:2 Cis5+E5:2 | H4+D5:2 A4+Cis5:2 | G4+H4:2 Fis4+A4:2 | G4+H4:2 A4+Cis5:2
# 6: Viertel, eine Oktave höher
R: D5 Fis5 A5 G5 | Fis5 D5 Fis5 E5 | D5 H4 D5 A5 | G5 H5 A5 G5
# Schluss
R: Fis5+A5+D6:4
L: D3:2 A2:2 | H2:2 Fis2:2 | G2:2 D2:2 | G2:2 A2:2
L: D3:2 A2:2 | H2:2 Fis2:2 | G2:2 D2:2 | G2:2 A2:2
L: D3:2 A2:2 | H2:2 Fis2:2 | G2:2 D2:2 | G2:2 A2:2
L: D3:2 A2:2 | H2:2 Fis2:2 | G2:2 D2:2 | G2:2 A2:2
L: D3:2 A2:2 | H2:2 Fis2:2 | G2:2 D2:2 | G2:2 A2:2
L: D3:2 A2:2 | H2:2 Fis2:2 | G2:2 D2:2 | G2:2 A2:2
L: D3:2 A2:2 | H2:2 Fis2:2 | G2:2 D2:2 | G2:2 A2:2
L: D2+D3:4`,
  },
  {
    id: 'fuer-elise',
    titel: 'Für Elise',
    komponist: 'Ludwig van Beethoven',
    stufe: 'mittel',
    info: 'Thema mit Wiederholung · 3/8 mit Sechzehnteln',
    // Das bekannte Thema (Takt 1–8, wiederholt), Noten wie im Original.
    text: `Tempo: 66
Takt: 3/8
# Auftakt
R: -:1 E5:0.25 Dis5:0.25
R: E5:0.25 Dis5:0.25 E5:0.25 H4:0.25 D5:0.25 C5:0.25 | A4:0.5 -:0.25 C4:0.25 E4:0.25 A4:0.25 | H4:0.5 -:0.25 E4:0.25 Gis4:0.25 H4:0.25 | C5:0.5 -:0.25 E4:0.25 E5:0.25 Dis5:0.25
R: E5:0.25 Dis5:0.25 E5:0.25 H4:0.25 D5:0.25 C5:0.25 | A4:0.5 -:0.25 C4:0.25 E4:0.25 A4:0.25 | H4:0.5 -:0.25 E4:0.25 C5:0.25 H4:0.25 | A4:0.5 -:0.5 E5:0.25 Dis5:0.25
# Wiederholung
R: E5:0.25 Dis5:0.25 E5:0.25 H4:0.25 D5:0.25 C5:0.25 | A4:0.5 -:0.25 C4:0.25 E4:0.25 A4:0.25 | H4:0.5 -:0.25 E4:0.25 Gis4:0.25 H4:0.25 | C5:0.5 -:0.25 E4:0.25 E5:0.25 Dis5:0.25
R: E5:0.25 Dis5:0.25 E5:0.25 H4:0.25 D5:0.25 C5:0.25 | A4:0.5 -:0.25 C4:0.25 E4:0.25 A4:0.25 | H4:0.5 -:0.25 E4:0.25 C5:0.25 H4:0.25 | A4:1.5
L: -:1.5
L: -:1.5 | A2:0.25 E3:0.25 A3:0.25 -:0.75 | E2:0.25 E3:0.25 Gis3:0.25 -:0.75 | A2:0.25 E3:0.25 A3:0.25 -:0.75
L: -:1.5 | A2:0.25 E3:0.25 A3:0.25 -:0.75 | E2:0.25 E3:0.25 Gis3:0.25 -:0.75 | A2:0.25 E3:0.25 A3:0.25 -:0.75
L: -:1.5 | A2:0.25 E3:0.25 A3:0.25 -:0.75 | E2:0.25 E3:0.25 Gis3:0.25 -:0.75 | A2:0.25 E3:0.25 A3:0.25 -:0.75
L: -:1.5 | A2:0.25 E3:0.25 A3:0.25 -:0.75 | E2:0.25 E3:0.25 Gis3:0.25 -:0.75 | A2:0.25 E3:0.25 A3:0.25 -:0.75`,
  },
  {
    id: 'praeludium-c',
    titel: 'Präludium in C',
    komponist: 'Johann Sebastian Bach',
    stufe: 'mittel',
    info: 'BWV 846, Takt 1–19 mit Schlussakkord · gebrochene Akkorde',
    // Takt 1–19 wie im Original: links die zwei Basstöne, rechts das gebrochene Muster.
    text: `Tempo: 66
Takt: 4/4
R: -:0.5 G4:0.25 C5:0.25 E5:0.25 G4:0.25 C5:0.25 E5:0.25 -:0.5 G4:0.25 C5:0.25 E5:0.25 G4:0.25 C5:0.25 E5:0.25
R: -:0.5 A4:0.25 D5:0.25 F5:0.25 A4:0.25 D5:0.25 F5:0.25 -:0.5 A4:0.25 D5:0.25 F5:0.25 A4:0.25 D5:0.25 F5:0.25
R: -:0.5 G4:0.25 D5:0.25 F5:0.25 G4:0.25 D5:0.25 F5:0.25 -:0.5 G4:0.25 D5:0.25 F5:0.25 G4:0.25 D5:0.25 F5:0.25
R: -:0.5 G4:0.25 C5:0.25 E5:0.25 G4:0.25 C5:0.25 E5:0.25 -:0.5 G4:0.25 C5:0.25 E5:0.25 G4:0.25 C5:0.25 E5:0.25
R: -:0.5 A4:0.25 E5:0.25 A5:0.25 A4:0.25 E5:0.25 A5:0.25 -:0.5 A4:0.25 E5:0.25 A5:0.25 A4:0.25 E5:0.25 A5:0.25
R: -:0.5 Fis4:0.25 A4:0.25 D5:0.25 Fis4:0.25 A4:0.25 D5:0.25 -:0.5 Fis4:0.25 A4:0.25 D5:0.25 Fis4:0.25 A4:0.25 D5:0.25
R: -:0.5 G4:0.25 D5:0.25 G5:0.25 G4:0.25 D5:0.25 G5:0.25 -:0.5 G4:0.25 D5:0.25 G5:0.25 G4:0.25 D5:0.25 G5:0.25
R: -:0.5 E4:0.25 G4:0.25 C5:0.25 E4:0.25 G4:0.25 C5:0.25 -:0.5 E4:0.25 G4:0.25 C5:0.25 E4:0.25 G4:0.25 C5:0.25
R: -:0.5 E4:0.25 G4:0.25 C5:0.25 E4:0.25 G4:0.25 C5:0.25 -:0.5 E4:0.25 G4:0.25 C5:0.25 E4:0.25 G4:0.25 C5:0.25
R: -:0.5 D4:0.25 Fis4:0.25 C5:0.25 D4:0.25 Fis4:0.25 C5:0.25 -:0.5 D4:0.25 Fis4:0.25 C5:0.25 D4:0.25 Fis4:0.25 C5:0.25
R: -:0.5 D4:0.25 G4:0.25 H4:0.25 D4:0.25 G4:0.25 H4:0.25 -:0.5 D4:0.25 G4:0.25 H4:0.25 D4:0.25 G4:0.25 H4:0.25
R: -:0.5 E4:0.25 G4:0.25 Cis5:0.25 E4:0.25 G4:0.25 Cis5:0.25 -:0.5 E4:0.25 G4:0.25 Cis5:0.25 E4:0.25 G4:0.25 Cis5:0.25
R: -:0.5 D4:0.25 A4:0.25 D5:0.25 D4:0.25 A4:0.25 D5:0.25 -:0.5 D4:0.25 A4:0.25 D5:0.25 D4:0.25 A4:0.25 D5:0.25
R: -:0.5 D4:0.25 F4:0.25 H4:0.25 D4:0.25 F4:0.25 H4:0.25 -:0.5 D4:0.25 F4:0.25 H4:0.25 D4:0.25 F4:0.25 H4:0.25
R: -:0.5 C4:0.25 G4:0.25 C5:0.25 C4:0.25 G4:0.25 C5:0.25 -:0.5 C4:0.25 G4:0.25 C5:0.25 C4:0.25 G4:0.25 C5:0.25
R: -:0.5 A3:0.25 C4:0.25 F4:0.25 A3:0.25 C4:0.25 F4:0.25 -:0.5 A3:0.25 C4:0.25 F4:0.25 A3:0.25 C4:0.25 F4:0.25
R: -:0.5 A3:0.25 C4:0.25 F4:0.25 A3:0.25 C4:0.25 F4:0.25 -:0.5 A3:0.25 C4:0.25 F4:0.25 A3:0.25 C4:0.25 F4:0.25
R: -:0.5 G3:0.25 H3:0.25 F4:0.25 G3:0.25 H3:0.25 F4:0.25 -:0.5 G3:0.25 H3:0.25 F4:0.25 G3:0.25 H3:0.25 F4:0.25
R: -:0.5 G3:0.25 C4:0.25 E4:0.25 G3:0.25 C4:0.25 E4:0.25 -:0.5 G3:0.25 C4:0.25 E4:0.25 G3:0.25 C4:0.25 E4:0.25
R: E4+G4+C5:4
L: C4:0.25 E4:1.75 C4:0.25 E4:1.75
L: C4:0.25 D4:1.75 C4:0.25 D4:1.75
L: H3:0.25 D4:1.75 H3:0.25 D4:1.75
L: C4:0.25 E4:1.75 C4:0.25 E4:1.75
L: C4:0.25 E4:1.75 C4:0.25 E4:1.75
L: C4:0.25 D4:1.75 C4:0.25 D4:1.75
L: H3:0.25 D4:1.75 H3:0.25 D4:1.75
L: H3:0.25 C4:1.75 H3:0.25 C4:1.75
L: A3:0.25 C4:1.75 A3:0.25 C4:1.75
L: D3:0.25 A3:1.75 D3:0.25 A3:1.75
L: G3:0.25 H3:1.75 G3:0.25 H3:1.75
L: G3:0.25 B3:1.75 G3:0.25 B3:1.75
L: F3:0.25 A3:1.75 F3:0.25 A3:1.75
L: F3:0.25 As3:1.75 F3:0.25 As3:1.75
L: E3:0.25 G3:1.75 E3:0.25 G3:1.75
L: E3:0.25 F3:1.75 E3:0.25 F3:1.75
L: D3:0.25 F3:1.75 D3:0.25 F3:1.75
L: G2:0.25 D3:1.75 G2:0.25 D3:1.75
L: C3:0.25 E3:1.75 C3:0.25 E3:1.75
L: C2+C3:4`,
  },
  {
    id: 'clair-de-lune',
    titel: 'Clair de Lune',
    komponist: 'Claude Debussy',
    stufe: 'schwer',
    datei: 'lieder/clair_de_lune.mid',
    info: 'Suite bergamasque, 3. Satz · Mutopia Project, gemeinfrei',
  },
];

/** Ergänzt Angaben, die Zeichnen und Spiel brauchen. */
export function bereiteVor(lied) {
  let lo = 108, hi = 21, maxDauer = 0;
  const ta = lied.tonarten?.length ? lied.tonarten : [{ t: 0, be: false }];
  let k = 0;
  for (const n of lied.noten) {
    while (k + 1 < ta.length && ta[k + 1].t <= n.t + 1e-6) k++;
    n.be = n.be ?? ta[k].be; // Textnoten bringen ihre Schreibweise (Es/Dis) selbst mit
    lo = Math.min(lo, n.midi);
    hi = Math.max(hi, n.midi);
    maxDauer = Math.max(maxDauer, n.d);
  }
  lied.bereich = lied.noten.length ? [lo, hi] : [48, 72];
  lied.maxDauer = maxDauer;
  return lied;
}

export async function ladeEingebaut(eintrag) {
  let lied;
  if (eintrag.datei) {
    const antwort = await fetch(eintrag.datei);
    if (!antwort.ok) throw new Error(`${eintrag.datei} nicht gefunden`);
    lied = midiZuLied(leseMidi(await antwort.arrayBuffer()), { titel: eintrag.titel, id: eintrag.id });
    lied.untertitel = `${eintrag.komponist} · ${lied.untertitel}`;
  } else {
    lied = leseNotation(eintrag.text, { titel: eintrag.titel, id: eintrag.id }).lied;
    lied.titel = eintrag.titel;
    lied.untertitel = eintrag.komponist + ' · ' + lied.untertitel.replace(/^Eigene Noten · /, '');
  }
  return bereiteVor(lied);
}

// Eigene Lieder bleiben im Browser gespeichert (localStorage).
const SCHLUESSEL = 'tastenregen.eigene';

export function eigeneLieder() {
  try { return JSON.parse(localStorage.getItem(SCHLUESSEL)) || []; } catch { return []; }
}

export function speichereEigenes(eintrag) {
  const liste = eigeneLieder().filter((e) => e.id !== eintrag.id);
  liste.unshift(eintrag);
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(liste));
    return true;
  } catch {
    return false; // Speicher voll
  }
}

export function loescheEigenes(id) {
  localStorage.setItem(SCHLUESSEL, JSON.stringify(eigeneLieder().filter((e) => e.id !== id)));
  localStorage.removeItem('tastenregen.stand.' + id);
}

export function zuBase64(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function ausBase64(text) {
  const s = atob(text);
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b.buffer;
}

export function ladeEigenes(eintrag) {
  let lied;
  if (eintrag.art === 'midi') {
    lied = midiZuLied(leseMidi(ausBase64(eintrag.daten)), { titel: eintrag.titel, id: eintrag.id });
  } else {
    lied = leseNotation(eintrag.daten, { titel: eintrag.titel, id: eintrag.id }).lied;
  }
  return bereiteVor(lied);
}
