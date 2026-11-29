// Liest Standard-MIDI-Dateien (Format 0 und 1) und macht daraus ein Lied.

function leseVlq(b, i) {
  let v = 0;
  for (let n = 0; n < 4; n++) {
    const c = b[i++];
    v = (v << 7) | (c & 0x7f);
    if (!(c & 0x80)) return [v, i];
  }
  return [v, i];
}

export function leseMidi(arrayBuffer) {
  const b = new Uint8Array(arrayBuffer);
  const txt = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  const u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const u16 = (i) => (b[i] << 8) | b[i + 1];
  let start = 0;
  // RIFF-MIDI (.rmi) überspringen
  if (txt(0, 4) === 'RIFF') {
    const k = Array.from(b.subarray(0, Math.min(b.length, 64))).findIndex((_, i) => txt(i, 4) === 'MThd');
    if (k < 0) throw new Error('Keine MIDI-Daten gefunden');
    start = k;
  }
  if (txt(start, 4) !== 'MThd') throw new Error('Das ist keine MIDI-Datei');
  const kopfLaenge = u32(start + 4);
  const format = u16(start + 8);
  const anzahl = u16(start + 10);
  const division = u16(start + 12);
  if (division & 0x8000) throw new Error('SMPTE-Zeitbasis wird nicht unterstützt');
  const ppq = division;

  const tempos = [];
  const taktarten = [];
  const tonarten = [];
  const spuren = [];
  let titel = '';
  let i = start + 8 + kopfLaenge;
  for (let s = 0; s < anzahl && i + 8 <= b.length; s++) {
    if (txt(i, 4) !== 'MTrk') { i += 8 + u32(i + 4); continue; }
    const laenge = u32(i + 4);
    let j = i + 8;
    const ende = Math.min(b.length, j + laenge);
    let tick = 0;
    let laufStatus = 0; // „Running Status“: gilt nur für Kanalnachrichten
    let name = '';
    const offen = new Map(); // key kanal*128+note -> Liste von {tick, vel}
    const noten = [];
    while (j < ende) {
      let d;
      [d, j] = leseVlq(b, j);
      tick += d;
      const c = b[j];
      let status;
      if (c & 0x80) {
        status = c;
        j++;
        // Meta- und Sysex-Ereignisse ändern den laufenden Kanalstatus nicht
        if (c < 0xf0) laufStatus = c;
      } else {
        status = laufStatus;
      }
      if (status === 0xff) {
        const typ = b[j++];
        let l;
        [l, j] = leseVlq(b, j);
        const p = b.subarray(j, j + l);
        j += l;
        if (typ === 0x51 && l >= 3) tempos.push({ tick, us: (p[0] << 16) | (p[1] << 8) | p[2] });
        else if (typ === 0x58 && l >= 2) taktarten.push({ tick, zaehler: p[0], nenner: Math.pow(2, p[1]) });
        else if (typ === 0x59 && l >= 1) tonarten.push({ tick, vorzeichen: (p[0] << 24) >> 24 });
        else if (typ === 0x03) name = new TextDecoder('latin1').decode(p).trim();
        else if (typ === 0x2f) break;
      } else if (status === 0xf0 || status === 0xf7) {
        let l;
        [l, j] = leseVlq(b, j);
        j += l;
      } else if (status >= 0x80) {
        const art = status & 0xf0;
        const kanal = status & 0x0f;
        const zwei = !(art === 0xc0 || art === 0xd0);
        const a = b[j];
        const v = zwei ? b[j + 1] : 0;
        j += zwei ? 2 : 1;
        const key = kanal * 128 + a;
        if (art === 0x90 && v > 0) {
          if (!offen.has(key)) offen.set(key, []);
          offen.get(key).push({ tick, vel: v });
        } else if (art === 0x80 || (art === 0x90 && v === 0)) {
          const liste = offen.get(key);
          if (liste && liste.length) {
            const o = liste.shift();
            noten.push({ tick: o.tick, ende: tick, midi: a, vel: o.vel, kanal });
          }
        }
      } else {
        j++; // kaputtes Byte überspringen
      }
    }
    // nicht beendete Noten am Spurende schließen
    for (const [key, liste] of offen) for (const o of liste) noten.push({ tick: o.tick, ende: tick, midi: key % 128, vel: o.vel, kanal: Math.floor(key / 128) });
    // Name der ersten Spur ohne Noten ist oft der Liedtitel (aber nicht „control track“ o. Ä.)
    if (s === 0 && name && !noten.length && !/^(control track|untitled|track ?\d*|tempo track)$/i.test(name)) titel = name;
    spuren.push({ name, noten });
    i = ende > i + 8 ? i + 8 + laenge : ende;
  }
  return { format, ppq, tempos, taktarten, tonarten, spuren, titel };
}

/** Macht aus den MIDI-Daten ein Lied mit Sekunden, Spuren je Hand und Taktstrichen. */
export function midiZuLied(m, { titel = null, id = null, untertitel = '' } = {}) {
  // Tempokarte
  const tempos = [...m.tempos].sort((a, b) => a.tick - b.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, us: 500000 });
  const abschnitte = [];
  let sek = 0;
  for (let k = 0; k < tempos.length; k++) {
    if (k > 0) sek += ((tempos[k].tick - tempos[k - 1].tick) * tempos[k - 1].us) / 1e6 / m.ppq;
    abschnitte.push({ tick: tempos[k].tick, us: tempos[k].us, sek });
  }
  const zuSek = (tick) => {
    let lo = 0, hi = abschnitte.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (abschnitte[mid].tick <= tick) lo = mid; else hi = mid - 1;
    }
    const a = abschnitte[lo];
    return a.sek + ((tick - a.tick) * a.us) / 1e6 / m.ppq;
  };

  // Spuren mit Noten sammeln (Schlagzeug auf Kanal 10 weglassen)
  let roh = m.spuren
    .map((s) => ({ name: s.name, noten: s.noten.filter((n) => n.kanal !== 9) }))
    .filter((s) => s.noten.length);
  // Format 0 oder alles in einer Spur: nach Kanälen trennen
  if (roh.length === 1) {
    const kanaele = [...new Set(roh[0].noten.map((n) => n.kanal))];
    if (kanaele.length > 1) roh = kanaele.map((k) => ({ name: `Kanal ${k + 1}`, noten: roh[0].noten.filter((n) => n.kanal === k) }));
  }
  let geteilt = false;
  if (roh.length === 1) {
    // Nur eine Spur: bei C4 in rechte und linke Hand teilen
    const alle = roh[0].noten;
    const oben = alle.filter((n) => n.midi >= 60);
    const unten = alle.filter((n) => n.midi < 60);
    if (oben.length && unten.length) {
      roh = [{ name: 'Rechte Hand (ab C4)', noten: oben }, { name: 'Linke Hand (unter C4)', noten: unten }];
      geteilt = true;
    }
  }
  const mittel = roh.map((s) => s.noten.reduce((a, n) => a + n.midi, 0) / s.noten.length);
  const hoechste = mittel.indexOf(Math.max(...mittel));
  const tiefste = mittel.indexOf(Math.min(...mittel));
  const spuren = roh.map((s, k) => {
    let hand;
    if (roh.length === 1) hand = 'rechts';
    else if (k === hoechste) hand = 'rechts';
    else if (k === tiefste) hand = 'links';
    else hand = mittel[k] >= 60 ? 'rechts' : 'links';
    const name = s.name && !/^(upper|lower|track|spur)\s*\d*$/i.test(s.name) ? s.name : hand === 'rechts' ? 'Rechte Hand' : 'Linke Hand';
    return { name, hand };
  });

  const noten = [];
  let endeTick = 0;
  roh.forEach((s, spur) => {
    for (const n of s.noten) {
      const t = zuSek(n.tick);
      const d = Math.max(0.05, zuSek(n.ende) - t);
      noten.push({ t, d, midi: n.midi, spur, vel: n.vel });
      endeTick = Math.max(endeTick, n.ende);
    }
  });
  noten.sort((a, b) => a.t - b.t || a.midi - b.midi);

  // Taktstriche aus den Taktarten
  const arten = [...m.taktarten].sort((a, b) => a.tick - b.tick);
  if (!arten.length || arten[0].tick > 0) arten.unshift({ tick: 0, zaehler: 4, nenner: 4 });
  const takte = [];
  let tick = 0;
  let k = 0;
  while (tick < endeTick - 1 && takte.length < 5000) {
    while (k + 1 < arten.length && arten[k + 1].tick <= tick) k++;
    takte.push(zuSek(tick));
    const laenge = (m.ppq * 4 * arten[k].zaehler) / arten[k].nenner;
    let naechster = tick + laenge;
    // Taktartwechsel mitten im Takt: am Wechsel neu beginnen
    if (k + 1 < arten.length && arten[k + 1].tick < naechster && arten[k + 1].tick > tick) naechster = arten[k + 1].tick;
    tick = naechster;
  }
  if (!takte.length) takte.push(0);

  const tonarten = [];
  const gesehen = new Set();
  for (const t of [...m.tonarten].sort((a, b) => a.tick - b.tick)) {
    if (gesehen.has(t.tick)) continue;
    gesehen.add(t.tick);
    tonarten.push({ t: zuSek(t.tick), be: t.vorzeichen < 0 });
  }
  if (!tonarten.length || tonarten[0].t > 0) tonarten.unshift({ t: 0, be: false });

  const art0 = arten[0];
  const bpm = Math.round(60e6 / abschnitte[0].us);
  return {
    id,
    titel: titel || m.titel || 'MIDI-Lied',
    untertitel: untertitel || `${art0.zaehler}/${art0.nenner}-Takt · ${bpm} Viertel/min${geteilt ? ' · Hände bei C4 geteilt' : ''}`,
    spuren,
    noten,
    takte,
    tonarten,
    dauer: zuSek(endeTick),
  };
}
