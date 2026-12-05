// Offline-Speicher für Tastenregen: zuerst immer das Netz (frische Version),
// ohne Netz die zuletzt geladene Fassung.
const SPEICHER = 'tastenregen-v7';
const DATEIEN = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'js/main.js',
  'js/zeichnen.js',
  'js/spiel.js',
  'js/hoeren.js',
  'js/erkennung.js',
  'js/hoerer-worker.js',
  'js/mikro-worklet.js',
  'js/aufnahme.js',
  'js/klang.js',
  'js/notation.js',
  'js/midi.js',
  'js/lieder.js',
  'js/uebungen.js',
  'js/combo.js',
  'lieder/clair_de_lune.mid',
  'bilder/icon-180.png',
  'bilder/icon-192.png',
  'bilder/icon-512.png',
  'bilder/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SPEICHER).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n.startsWith('tastenregen-') && n !== SPEICHER).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const anfrage = e.request;
  if (anfrage.method !== 'GET' || new URL(anfrage.url).origin !== self.location.origin) return;
  // Netz zuerst (frische Version) – aber bei schlechtem Netz höchstens 2,5 s warten,
  // dann die gespeicherte Fassung. Das Netz aktualisiert den Speicher im Hintergrund weiter.
  const ausNetz = fetch(anfrage).then((antwort) => {
    if (antwort.ok) {
      const kopie = antwort.clone();
      caches.open(SPEICHER).then((c) => c.put(anfrage, kopie));
    }
    return antwort;
  });
  e.waitUntil(ausNetz.catch(() => {}));
  e.respondWith((async () => {
    const gespeichert = await caches.match(anfrage, { ignoreSearch: true });
    if (!gespeichert) return ausNetz.catch(() => caches.match('index.html'));
    const frist = new Promise((fertig) => setTimeout(() => fertig(gespeichert), 2500));
    return Promise.race([ausNetz.catch(() => gespeichert), frist]);
  })());
});
