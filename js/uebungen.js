// Fingerübungen und Blues-Übungen: von leicht bis schwer, mit Fingersatz an
// jeder Note (1 = Daumen … 5 = kleiner Finger, gilt für beide Hände).
// Alles eigene Übungen, außer „Hanon Nr. 1“ nach Charles-Louis Hanon (1873, gemeinfrei).
// Swing (Blues): Achtel lang–kurz als 2/3 + 1/3 eines Schlags.
// gruppe: 'finger', 'links' oder 'blues' – danach sortiert die Liedauswahl.

// Zwölftakt-Blues in C: C C C C | F F C C | G F C G
const BLUES = ['C', 'C', 'C', 'C', 'F', 'F', 'C', 'C', 'G', 'F', 'C', 'G'];

// Linke Hand: Grundton (Lage F2–C3: F = 5, G = 4, C = 1)
const GRUND = { C: 'C3/1', F: 'F2/5', G: 'G2/4' };

// Linke Hand Shuffle: Quinte–Sexte auf dem Grundton, im Swing
const SHUFFLE = {
  C: 'C3/5+G3/2:2/3 C3/5+G3/2:1/3 C3/5+A3/1:2/3 C3/5+A3/1:1/3 C3/5+G3/2:2/3 C3/5+G3/2:1/3 C3/5+A3/1:2/3 C3/5+A3/1:1/3',
  F: 'F2/5+C3/2:2/3 F2/5+C3/2:1/3 F2/5+D3/1:2/3 F2/5+D3/1:1/3 F2/5+C3/2:2/3 F2/5+C3/2:1/3 F2/5+D3/1:2/3 F2/5+D3/1:1/3',
  G: 'G2/5+D3/2:2/3 G2/5+D3/2:1/3 G2/5+E3/1:2/3 G2/5+E3/1:1/3 G2/5+D3/2:2/3 G2/5+D3/2:1/3 G2/5+E3/1:2/3 G2/5+E3/1:1/3',
};
// Rechte Hand: Septakkorde eng beieinander (die Hand bleibt fast liegen)
const SEPT = { C: 'E4/1+G4/2+B4/4', F: 'Es4/1+F4/2+A4/4', G: 'F4/1+G4/2+H4/4' };

// Rechte Hand: ein Blues-Riff (Grundton – kleine Septime – Oktave), mit dem Akkord verschoben
const RIFF = {
  C: 'G4/1:2/3 B4/2:1/3 C5/3:2/3 B4/2:1/3 G4/1:2',
  F: 'C5/1:2/3 Es5/2:1/3 F5/3:2/3 Es5/2:1/3 C5/1:2',
  G: 'D5/1:2/3 F5/2:1/3 G5/3:2/3 F5/2:1/3 D5/1:2',
};

// Linke Hand Walking-Boogie: Grundton – Terz – Quinte – Sexte – kleine Septime – zurück
const BOOGIE = {
  C: 'C3/5:2/3 E3/4:1/3 G3/2:2/3 A3/1:1/3 B3/2:2/3 A3/1:1/3 G3/2:2/3 E3/4:1/3',
  F: 'F2/5:2/3 A2/4:1/3 C3/2:2/3 D3/1:1/3 Es3/2:2/3 D3/1:1/3 C3/2:2/3 A2/4:1/3',
  G: 'G2/5:2/3 H2/4:1/3 D3/2:2/3 E3/1:1/3 F3/2:2/3 E3/1:1/3 D3/2:2/3 H2/4:1/3',
};

const blues = (muster) => BLUES.map((a) => muster(a)).join(' | ');

// Turnaround: rechts chromatisch abwärts über dem liegenden G, links chromatisch aufwärts
const TURN_R = 'E5/5:0.5 G4/1:0.5 Es5/4:0.5 G4/1:0.5 D5/3:0.5 G4/1:0.5 Des5/2:0.5 G4/1:0.5 | C5/2+E5/4:2 H4/1+D5/2+F5/4:2';
const TURN_L = 'C3/5 E3/3 F3/2 Fis3/1 | G3/1:2 G2/5:2';

// Blue Note: Es wird zum E „hochgerutscht“ (kurzer Vorschlag mit dem 2. Finger, dann der 3.)
const RUTSCH = 'Es4/2:1/6 E4/3:5/6';

export const UEBUNGEN = [
  // ---------- Fingerübungen ----------
  {
    id: 'ueb-fuenf-rechts',
    gruppe: 'finger',
    titel: '1 · Fünf Finger rechts',
    komponist: 'Fingerübung',
    stufe: 'leicht',
    info: 'Jeder Finger der Reihe nach, gleichmäßig · Daumen auf C',
    text: `Tempo: 80
Takt: 4/4
R: C4/1 D4/2 E4/3 F4/4 | G4/5 F4/4 E4/3 D4/2 | C4/1 D4/2 E4/3 F4/4 | G4/5:4
R: G4/5 F4/4 E4/3 D4/2 | C4/1 D4/2 E4/3 F4/4 | G4/5 F4/4 E4/3 D4/2 | C4/1:4`,
  },
  {
    id: 'ueb-fuenf-links',
    gruppe: 'finger',
    titel: '2 · Fünf Finger links',
    komponist: 'Fingerübung',
    stufe: 'leicht',
    info: 'Wie Übung 1 mit links · kleiner Finger auf C',
    text: `Tempo: 80
Takt: 4/4
L: C3/5 D3/4 E3/3 F3/2 | G3/1 F3/2 E3/3 D3/4 | C3/5 D3/4 E3/3 F3/2 | G3/1:4
L: G3/1 F3/2 E3/3 D3/4 | C3/5 D3/4 E3/3 F3/2 | G3/1 F3/2 E3/3 D3/4 | C3/5:4`,
  },
  {
    id: 'ueb-spiegel',
    gruppe: 'finger',
    titel: '3 · Spiegel – beide Hände',
    komponist: 'Fingerübung',
    stufe: 'leicht',
    info: 'Beide Hände gleichzeitig, immer derselbe Finger – in Gegenbewegung',
    text: `Tempo: 72
Takt: 4/4
R: E4/1 F4/2 G4/3 A4/4 | H4/5 A4/4 G4/3 F4/2 | E4/1 G4/3 F4/2 A4/4 | G4/3 H4/5 E4/1:2
L: C4/1 H3/2 A3/3 G3/4 | F3/5 G3/4 A3/3 H3/2 | C4/1 A3/3 H3/2 G3/4 | A3/3 F3/5 C4/1:2`,
  },
  {
    id: 'ueb-terzen',
    gruppe: 'finger',
    titel: '4 · Terzen-Sprünge',
    komponist: 'Fingerübung',
    stufe: 'leicht',
    info: 'Finger überspringen: 1–3, 2–4, 3–5 · erst rechts, dann links',
    text: `Tempo: 76
Takt: 4/4
R: C4/1 E4/3 D4/2 F4/4 | E4/3 G4/5 F4/4 D4/2 | E4/3 C4/1 D4/2 E4/3 | C4/1:4 | -:16
L: -:16 | C3/5 E3/3 D3/4 F3/2 | E3/3 G3/1 F3/2 D3/4 | E3/3 C3/5 D3/4 E3/3 | C3/5:4`,
  },
  {
    id: 'ueb-tonleiter',
    gruppe: 'finger',
    titel: '5 · C-Dur-Tonleiter, Daumenuntersatz',
    komponist: 'Fingerübung',
    stufe: 'mittel',
    info: 'Daumen unter den 3. Finger · rechts, dann links, dann beide',
    text: `Tempo: 80
Takt: 4/4
R: C4/1 D4/2 E4/3 F4/1 | G4/2 A4/3 H4/4 C5/5 | H4/4 A4/3 G4/2 F4/1 | E4/3 D4/2 C4/1:2 | -:16
R: C4/1 D4/2 E4/3 F4/1 | G4/2 A4/3 H4/4 C5/5 | H4/4 A4/3 G4/2 F4/1 | E4/3 D4/2 C4/1:2
L: -:16 | C3/5 D3/4 E3/3 F3/2 | G3/1 A3/3 H3/2 C4/1 | H3/2 A3/3 G3/1 F3/2 | E3/3 D3/4 C3/5:2
L: C3/5 D3/4 E3/3 F3/2 | G3/1 A3/3 H3/2 C4/1 | H3/2 A3/3 G3/1 F3/2 | E3/3 D3/4 C3/5:2`,
  },
  {
    id: 'ueb-hanon',
    gruppe: 'finger',
    titel: '6 · Hanon Nr. 1',
    komponist: 'Charles-Louis Hanon (1873)',
    stufe: 'mittel',
    info: 'Klassische Fingerübung in Achteln · beide Hände im Oktavabstand',
    text: `Tempo: 60
Takt: 4/4
R: C4/1:0.5 E4/2:0.5 F4/3:0.5 G4/4:0.5 A4/5:0.5 G4/4:0.5 F4/3:0.5 E4/2:0.5
R: D4/1:0.5 F4/2:0.5 G4/3:0.5 A4/4:0.5 H4/5:0.5 A4/4:0.5 G4/3:0.5 F4/2:0.5
R: E4/1:0.5 G4/2:0.5 A4/3:0.5 H4/4:0.5 C5/5:0.5 H4/4:0.5 A4/3:0.5 G4/2:0.5
R: F4/1:0.5 A4/2:0.5 H4/3:0.5 C5/4:0.5 D5/5:0.5 C5/4:0.5 H4/3:0.5 A4/2:0.5
R: D5/5:0.5 H4/4:0.5 A4/3:0.5 G4/2:0.5 F4/1:0.5 G4/2:0.5 A4/3:0.5 H4/4:0.5
R: C5/5:0.5 A4/4:0.5 G4/3:0.5 F4/2:0.5 E4/1:0.5 F4/2:0.5 G4/3:0.5 A4/4:0.5
R: H4/5:0.5 G4/4:0.5 F4/3:0.5 E4/2:0.5 D4/1:0.5 E4/2:0.5 F4/3:0.5 G4/4:0.5
R: A4/5:0.5 F4/4:0.5 E4/3:0.5 D4/2:0.5 C4/1:0.5 D4/2:0.5 E4/3:0.5 F4/4:0.5
R: E4/3 C4/1:3
L: C3/5:0.5 E3/4:0.5 F3/3:0.5 G3/2:0.5 A3/1:0.5 G3/2:0.5 F3/3:0.5 E3/4:0.5
L: D3/5:0.5 F3/4:0.5 G3/3:0.5 A3/2:0.5 H3/1:0.5 A3/2:0.5 G3/3:0.5 F3/4:0.5
L: E3/5:0.5 G3/4:0.5 A3/3:0.5 H3/2:0.5 C4/1:0.5 H3/2:0.5 A3/3:0.5 G3/4:0.5
L: F3/5:0.5 A3/4:0.5 H3/3:0.5 C4/2:0.5 D4/1:0.5 C4/2:0.5 H3/3:0.5 A3/4:0.5
L: D4/1:0.5 H3/2:0.5 A3/3:0.5 G3/4:0.5 F3/5:0.5 G3/4:0.5 A3/3:0.5 H3/2:0.5
L: C4/1:0.5 A3/2:0.5 G3/3:0.5 F3/4:0.5 E3/5:0.5 F3/4:0.5 G3/3:0.5 A3/2:0.5
L: H3/1:0.5 G3/2:0.5 F3/3:0.5 E3/4:0.5 D3/5:0.5 E3/4:0.5 F3/3:0.5 G3/2:0.5
L: A3/1:0.5 F3/2:0.5 E3/3:0.5 D3/4:0.5 C3/5:0.5 D3/4:0.5 E3/3:0.5 F3/2:0.5
L: E3/3 C3/5:3`,
  },
  {
    id: 'ueb-akkorde',
    gruppe: 'finger',
    titel: '7 · Gebrochene Akkorde',
    komponist: 'Fingerübung',
    stufe: 'mittel',
    info: 'C – F – G – C · rechts gebrochen (später im Alberti-Bass), links der Grundton',
    text: `Tempo: 76
Takt: 4/4
R: C4/1 E4/3 G4/5 E4/3 | C4/1 F4/3 A4/5 F4/3 | H3/1 D4/2 G4/5 D4/2 | C4/1 E4/3 G4/5:2
R: C4/1:0.5 G4/5:0.5 E4/3:0.5 G4/5:0.5 C4/1:0.5 G4/5:0.5 E4/3:0.5 G4/5:0.5
R: C4/1:0.5 A4/5:0.5 F4/3:0.5 A4/5:0.5 C4/1:0.5 A4/5:0.5 F4/3:0.5 A4/5:0.5
R: H3/1:0.5 G4/5:0.5 F4/4:0.5 G4/5:0.5 H3/1:0.5 G4/5:0.5 F4/4:0.5 G4/5:0.5
R: C4/1+E4/3+G4/5:4
L: C3/1:4 | F2/5:4 | G2/4:4 | C3/1:4
L: C3/1:4 | F2/5:4 | G2/4:4 | C3/1:4`,
  },

  // ---------- Linke Hand: von Quinten bis zum Um-Pah-Bass ----------
  {
    id: 'links-quinten',
    gruppe: 'links',
    titel: 'Links 1 · Quinten greifen',
    komponist: 'Linke Hand',
    stufe: 'leicht',
    info: 'Kleiner Finger und Daumen zusammen: C–G, F–C, G–D · die Handform bleibt gleich',
    text: `Tempo: 72
Takt: 4/4
L: C3/5+G3/1:4 | F2/5+C3/1:4 | G2/5+D3/1:4 | C3/5+G3/1:4
L: C3/5+G3/1:2 F2/5+C3/1:2 | C3/5+G3/1:2 G2/5+D3/1:2 | F2/5+C3/1:2 G2/5+D3/1:2 | C3/5+G3/1:4`,
  },
  {
    id: 'links-fuenf-g',
    gruppe: 'links',
    titel: 'Links 2 · Fünf Finger in G',
    komponist: 'Linke Hand',
    stufe: 'leicht',
    info: 'Kleiner Finger auf G: G A H C D · auf und ab, dann mit Sprüngen',
    text: `Tempo: 80
Takt: 4/4
L: G2/5 A2/4 H2/3 C3/2 | D3/1 C3/2 H2/3 A2/4 | G2/5 H2/3 A2/4 C3/2 | H2/3 D3/1 G2/5:2
L: D3/1 H2/3 C3/2 A2/4 | H2/3 G2/5 A2/4 C3/2 | D3/1 C3/2 H2/3 A2/4 | G2/5:4`,
  },
  {
    id: 'links-melodie',
    gruppe: 'links',
    titel: 'Links 3 · Melodie mit links: Entchen',
    komponist: 'Linke Hand',
    stufe: 'leicht',
    info: 'Die linke Hand spielt die Melodie · für das A kreuzt der 2. Finger über den Daumen',
    text: `Tempo: 90
Takt: 4/4
L: C3/5 D3/4 E3/3 F3/2 | G3/1:2 G3/1:2 | A3/2 A3/2 A3/2 A3/2 | G3/1:4
L: A3/2 A3/2 A3/2 A3/2 | G3/1:4 | F3/2 F3/2 F3/2 F3/2 | E3/3:2 E3/3:2
L: D3/4 D3/4 D3/4 D3/4 | C3/5:4`,
  },
  {
    id: 'links-walzer',
    gruppe: 'links',
    titel: 'Links 4 · Walzer-Bass',
    komponist: 'Linke Hand',
    stufe: 'mittel',
    info: 'Um-pa-pa im 3/4-Takt: Bass mit dem kleinen Finger, dann zweimal der Griff',
    text: `Tempo: 96
Takt: 3/4
L: C3/5 E3/3+G3/1 E3/3+G3/1 | C3/5 F3/2+A3/1 F3/2+A3/1 | H2/5 F3/2+G3/1 F3/2+G3/1 | C3/5 E3/3+G3/1 E3/3+G3/1
L: C3/5 F3/2+A3/1 F3/2+A3/1 | C3/5 E3/3+G3/1 E3/3+G3/1 | H2/5 F3/2+G3/1 F3/2+G3/1 | C3/5+E3/3+G3/1:3`,
  },
  {
    id: 'links-tonleiter-g',
    gruppe: 'links',
    titel: 'Links 5 · G-Dur-Tonleiter',
    komponist: 'Linke Hand',
    stufe: 'mittel',
    info: '5 4 3 2 1, dann der 3. Finger über den Daumen · auf und ab, mit Fis',
    text: `Tempo: 80
Takt: 4/4
L: G2/5 A2/4 H2/3 C3/2 | D3/1 E3/3 Fis3/2 G3/1 | Fis3/2 E3/3 D3/1 C3/2 | H2/3 A2/4 G2/5:2
L: G2/5 A2/4 H2/3 C3/2 | D3/1 E3/3 Fis3/2 G3/1 | Fis3/2 E3/3 D3/1 C3/2 | H2/3 A2/4 G2/5:2`,
  },
  {
    id: 'links-alberti',
    gruppe: 'links',
    titel: 'Links 6 · Alberti-Bass',
    komponist: 'Linke Hand',
    stufe: 'mittel',
    info: 'Unten – oben – Mitte – oben in Achteln: die klassische Begleitung (Mozart, Haydn)',
    text: `Tempo: 72
Takt: 4/4
L: C3/5:0.5 G3/1:0.5 E3/3:0.5 G3/1:0.5 C3/5:0.5 G3/1:0.5 E3/3:0.5 G3/1:0.5
L: C3/5:0.5 A3/1:0.5 F3/3:0.5 A3/1:0.5 C3/5:0.5 A3/1:0.5 F3/3:0.5 A3/1:0.5
L: H2/5:0.5 G3/1:0.5 F3/2:0.5 G3/1:0.5 H2/5:0.5 G3/1:0.5 F3/2:0.5 G3/1:0.5
L: C3/5:0.5 G3/1:0.5 E3/3:0.5 G3/1:0.5 C3/5+E3/3+G3/1:2
L: C3/5:0.5 A3/1:0.5 F3/3:0.5 A3/1:0.5 C3/5:0.5 A3/1:0.5 F3/3:0.5 A3/1:0.5
L: C3/5:0.5 G3/1:0.5 E3/3:0.5 G3/1:0.5 C3/5:0.5 G3/1:0.5 E3/3:0.5 G3/1:0.5
L: H2/5:0.5 G3/1:0.5 F3/2:0.5 G3/1:0.5 H2/5:0.5 G3/1:0.5 F3/2:0.5 G3/1:0.5
L: C3/5+E3/3+G3/1:4`,
  },
  {
    id: 'links-oktaven',
    gruppe: 'links',
    titel: 'Links 7 · Oktav-Sprünge',
    komponist: 'Linke Hand',
    stufe: 'schwer',
    info: 'Oktaven mit 5 und 1: die Hand bleibt gespannt und springt · C, A, F, G',
    text: `Tempo: 72
Takt: 4/4
L: C2/5+C3/1:2 C2/5+C3/1:2 | A1/5+A2/1:2 A1/5+A2/1:2 | F1/5+F2/1:2 F1/5+F2/1:2 | G1/5+G2/1:2 G1/5+G2/1:2
L: C2/5+C3/1 G1/5+G2/1 C2/5+C3/1 G1/5+G2/1 | A1/5+A2/1 E1/5+E2/1 A1/5+A2/1 E1/5+E2/1
L: F1/5+F2/1 C2/5+C3/1 G1/5+G2/1 D2/5+D3/1 | C2/5+C3/1:4`,
  },
  {
    id: 'links-umpah',
    gruppe: 'links',
    titel: 'Links 8 · Um-Pah-Bass',
    komponist: 'Linke Hand',
    stufe: 'schwer',
    info: 'Bass unten, Akkord oben – die Hand springt bei jedem Schlag · Grundlage für Ragtime',
    text: `Tempo: 76
Takt: 4/4
L: C3/5 E3/3+G3/2+C4/1 G2/5 E3/3+G3/2+C4/1 | F2/5 F3/3+A3/2+C4/1 C3/5 F3/3+A3/2+C4/1
L: G2/5 F3/3+H3/2+D4/1 D3/5 F3/3+H3/2+D4/1 | C3/5 E3/3+G3/2+C4/1 G2/5 E3/3+G3/2+C4/1
L: F2/5 F3/3+A3/2+C4/1 C3/5 F3/3+A3/2+C4/1 | C3/5 E3/3+G3/2+C4/1 A2/5 E3/3+G3/2+C4/1
L: G2/5 F3/3+H3/2+D4/1 D3/5 F3/3+H3/2+D4/1 | C3/5+E3/3+G3/2+C4/1:4`,
  },

  // ---------- Blues: von der Form bis zum Boogie ----------
  {
    id: 'blues-form',
    gruppe: 'blues',
    titel: 'Blues 1 · Die zwölf Takte (links)',
    komponist: 'Blues-Übung',
    stufe: 'leicht',
    info: 'Die Blues-Form mit den Grundtönen: 4× C, 2× F, 2× C, G, F, C, G · Hand bleibt liegen',
    text: `Tempo: 84
Takt: 4/4
L: ${blues((a) => `${GRUND[a]}:2 ${GRUND[a]}:2`)}`,
  },
  {
    id: 'blues-erster-riff',
    gruppe: 'blues',
    titel: 'Blues 2 · Erster Blues-Riff',
    komponist: 'Blues-Übung',
    stufe: 'leicht',
    info: 'Rechte Hand: G – B – C, die „blaue“ kleine Septime B · Daumen auf G',
    text: `Tempo: 84
Takt: 4/4
R: G4/1 B4/2 C5/3:2 | B4/2 G4/1:3 | G4/1 B4/2 C5/3 Es5/5 | D5/4 C5/3:3
R: G4/1 B4/2 C5/3:2 | B4/2 G4/1:3 | G4/1 B4/2 C5/3 Es5/5 | B4/2 C5/3:3`,
  },
  {
    id: 'blues-septakkorde',
    gruppe: 'blues',
    titel: 'Blues 3 · Septakkord-Griffe (rechts)',
    komponist: 'Blues-Übung',
    stufe: 'leicht',
    info: 'C7, F7 und G7 mit Finger 1–2–4 · die Hand rutscht nur einen Halbton · 12 Takte',
    text: `Tempo: 72
Takt: 4/4
R: ${blues((a) => `${SEPT[a]}:2 ${SEPT[a]}:2`)}`,
  },
  {
    id: 'ueb-blues-tonleiter',
    gruppe: 'blues',
    titel: 'Blues 4 · Blues-Tonleiter in C',
    komponist: 'Blues-Übung',
    stufe: 'mittel',
    info: 'C Es F Fis G B C im Swing (lang–kurz) · links liegt die Quinte',
    text: `Tempo: 80
Takt: 4/4
R: C4/1:2/3 Es4/2:1/3 F4/1:2/3 Fis4/2:1/3 G4/3:2/3 B4/4:1/3 C5/5:1
R: C5/5:2/3 B4/4:1/3 G4/3:2/3 Fis4/2:1/3 F4/1:2/3 Es4/3:1/3 C4/1:1
R: G4/3:2/3 B4/4:1/3 C5/5:2/3 B4/4:1/3 G4/3:2/3 F4/1:1/3 Fis4/2:2/3 G4/3:1/3
R: F4/1:2/3 Es4/3:1/3 C4/1:3
L: C3/5+G3/1:4 | C3/5+G3/1:4 | C3/5+G3/1:4 | C3/5+G3/1:4`,
  },
  {
    id: 'blues-tonleiter-a',
    gruppe: 'blues',
    titel: 'Blues 5 · Blues-Tonleiter in A',
    komponist: 'Blues-Übung',
    stufe: 'mittel',
    info: 'A C D Es E G A – dieselbe Griffform wie in C, nur woanders · Swing',
    text: `Tempo: 80
Takt: 4/4
R: A4/1:2/3 C5/2:1/3 D5/1:2/3 Es5/2:1/3 E5/3:2/3 G5/4:1/3 A5/5:1
R: A5/5:2/3 G5/4:1/3 E5/3:2/3 Es5/2:1/3 D5/1:2/3 C5/3:1/3 A4/1:1
R: E5/3:2/3 G5/4:1/3 A5/5:2/3 G5/4:1/3 E5/3:2/3 D5/1:1/3 Es5/2:2/3 E5/3:1/3
R: D5/1:2/3 C5/3:1/3 A4/1:3
L: A2/5+E3/1:4 | A2/5+E3/1:4 | A2/5+E3/1:4 | A2/5+E3/1:4`,
  },
  {
    id: 'blues-blue-notes',
    gruppe: 'blues',
    titel: 'Blues 6 · Blue Notes: Es rutscht zu E',
    komponist: 'Blues-Übung',
    stufe: 'mittel',
    info: 'Der typische Blues-Rutscher: Es ganz kurz mit dem 2., dann E mit dem 3. Finger',
    text: `Tempo: 72
Takt: 4/4
R: ${RUTSCH} G4/5 ${RUTSCH} C4/1 | ${RUTSCH} F4/4 G4/5:2 | G4/5:2/3 E4/3:1/3 Es4/2:2/3 C4/1:1/3 ${RUTSCH} C4/1 | C4/1:4
R: ${RUTSCH} G4/5 ${RUTSCH} C4/1 | ${RUTSCH} F4/4 G4/5:2 | G4/5:2/3 E4/3:1/3 Es4/2:2/3 C4/1:1/3 ${RUTSCH} C4/1 | C4/1:4
L: C3/5+G3/1:4 | C3/5+G3/1:4 | C3/5+G3/1:4 | C3/5+G3/1:4
L: C3/5+G3/1:4 | C3/5+G3/1:4 | C3/5+G3/1:4 | C3/5+G3/1:4`,
  },
  {
    id: 'blues-turnaround',
    gruppe: 'blues',
    titel: 'Blues 7 · Turnaround',
    komponist: 'Blues-Übung',
    stufe: 'mittel',
    info: 'Das Blues-Ende: rechts chromatisch abwärts, links aufwärts – Hände gegeneinander',
    text: `Tempo: 66
Takt: 4/4
R: ${TURN_R} | ${TURN_R} | ${TURN_R} | C5/1+E5/3+G5/5:4
L: ${TURN_L} | ${TURN_L} | ${TURN_L} | C3/5+G3/1:4`,
  },
  {
    id: 'ueb-blues-shuffle',
    gruppe: 'blues',
    titel: 'Blues 8 · Zwölftakt-Blues: Shuffle',
    komponist: 'Blues-Übung',
    stufe: 'schwer',
    info: 'Links Shuffle-Bass (Quinte–Sexte), rechts Septakkorde · 12 Takte · Tipp: Hände erst einzeln',
    text: `Tempo: 84
Takt: 4/4
R: ${blues((a) => SEPT[a] + ':4')}
L: ${blues((a) => SHUFFLE[a])}`,
  },
  {
    id: 'blues-riff',
    gruppe: 'blues',
    titel: 'Blues 9 · Riff-Blues',
    komponist: 'Blues-Übung',
    stufe: 'schwer',
    info: 'Rechts ein Riff, das mit dem Akkord wandert, links Shuffle · 12 Takte · Tipp: Hände erst einzeln',
    text: `Tempo: 80
Takt: 4/4
R: ${blues((a) => RIFF[a])}
L: ${blues((a) => SHUFFLE[a])}`,
  },
  {
    id: 'ueb-boogie',
    gruppe: 'blues',
    titel: 'Blues 10 · Boogie-Woogie',
    komponist: 'Blues-Übung',
    stufe: 'schwer',
    info: 'Links Walking-Bass im Swing, rechts Akkorde auf 2 und 4 · 12 Takte · Tipp: Hände erst einzeln',
    text: `Tempo: 76
Takt: 4/4
R: ${blues((a) => `-:1 ${SEPT[a]}:1 -:1 ${SEPT[a]}:1`)}
L: ${blues((a) => BOOGIE[a])}`,
  },
];
