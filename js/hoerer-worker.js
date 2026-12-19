// Hintergrund-Thread für die Tonerkennung. Bekommt die 25-ms-Stücke direkt vom
// AudioWorklet, hält die letzten `fenster` Werte und lässt den Hörer rechnen.
// Kommt ein langsames Gerät nicht hinterher, werden einzelne Messungen ausgelassen
// (der Ton läuft trotzdem lückenlos weiter in den Puffer) – lieber eine Messung
// weniger als eine Erkennung, die immer weiter hinterherhinkt.
import { Hoerer } from './hoeren.js';

let h = null;
let ring = null;
let versatz = 0;        // Audio-Uhr → Uhr der Seite (performance.now()/1000)
let erwartet = null, ziel = null;
let protokoll = false;
let aufholen = true;
let start = null;       // für die Rückstands-Messung: { wand, audio }

function neuerHoerer(d) {
  h = new Hoerer(d.sr);
  h.setzeEmpfindlichkeit(d.empf ?? 5);
  h.nurKlavier = d.nurKlavier ?? true;
  h.kabel = d.kabel ?? false;
  h.pegelArt = d.pegelArt ?? 'absolut';
  h.setzeKlavier(d.klavierListe || []);
  h.protokoll = protokoll ? [] : null;
  if (!ring || ring.length !== h.fenster) ring = new Float32Array(h.fenster);
}

function stueck({ daten, zeit }) {
  if (!h) return;
  const n = daten.length;
  ring.copyWithin(0, n);
  ring.set(daten, ring.length - n);
  let spitze = 0;
  for (let i = 0; i < n; i++) { const a = daten[i] < 0 ? -daten[i] : daten[i]; if (a > spitze) spitze = a; }

  // Rückstand: Wie weit liegt dieses Stück hinter der Wanduhr?
  const wand = Date.now() / 1000;
  if (!start) start = { wand, audio: zeit };
  const rueckstand = (wand - start.wand) - (zeit - start.audio);
  if (rueckstand < -0.05) start = { wand, audio: zeit }; // Uhren neu abgleichen
  if (aufholen && rueckstand > 0.12) {
    postMessage({ art: 'ausgelassen', spitze });
    return;
  }

  h.erwartet = erwartet;
  h.ziel = ziel;
  const t = zeit + versatz;
  const t0 = performance.now();
  const ev = h.verarbeite(ring, t);
  const ms = performance.now() - t0;
  postMessage({
    art: 'ergebnis',
    ev: ev.map((e) => ({
      midi: e.midi, t: e.t, bestaetigt: e.bestaetigt, oberton: e.oberton, eltern: e.eltern, deutlich: e.deutlich,
      wert: e.wert, erwartet: e.erwartet, anstieg: e.anstieg, gleiten: e.gleiten, geistArt: e.geistArt,
    })),
    pegel: h.pegel,
    ms,
    spitze,
    statistik: h.statistik.filter((x) => x.zeit === t),
    protokoll: h.protokoll ? h.protokoll.splice(0) : null,
    klavierListe: h.klavierListe,
  });
}

onmessage = (e) => {
  const d = e.data;
  switch (d.art) {
    case 'neu':
      if (d.aufholen !== undefined) aufholen = d.aufholen;
      neuerHoerer(d);
      if (d.port) d.port.onmessage = (m) => stueck(m.data);
      postMessage({ art: 'bereit', fenster: h.fenster });
      break;
    case 'zeit': versatz = d.versatz; break;
    case 'erwartet':
      erwartet = d.erwartet ? new Set(d.erwartet) : null;
      ziel = d.ziel ? new Set(d.ziel) : null;
      break;
    case 'empf': h.setzeEmpfindlichkeit(d.wert); break;
    case 'nurKlavier': h.nurKlavier = d.wert; break;
    case 'kabel': h.kabel = d.wert; break;
    case 'lerne': h.lerneKlavier(d.wert); break;
    case 'protokoll':
      protokoll = d.an;
      h.protokoll = d.an ? [] : null;
      break;
    case 'stueck': stueck(d); break; // für die Prüfseite: Stücke ohne Worklet einspeisen
  }
};
