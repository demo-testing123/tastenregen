// Eingebaute Lieder und Hilfen zum Laden.
import { leseMidi, midiZuLied } from './midi.js';
import { leseNotation } from './notation.js';

export const EINGEBAUT = [
  {
    id: 'clair-de-lune',
    titel: 'Clair de Lune',
    komponist: 'Claude Debussy',
    stufe: 'schwer',
    datei: 'lieder/clair_de_lune.mid',
    info: 'Suite bergamasque, 3. Satz · Mutopia Project, gemeinfrei',
  },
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
];

/** Ergänzt Angaben, die Zeichnen und Spiel brauchen. */
export function bereiteVor(lied) {
  let lo = 108, hi = 21, maxDauer = 0;
  const ta = lied.tonarten?.length ? lied.tonarten : [{ t: 0, be: false }];
  let k = 0;
  for (const n of lied.noten) {
    while (k + 1 < ta.length && ta[k + 1].t <= n.t + 1e-6) k++;
    n.be = ta[k].be;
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
