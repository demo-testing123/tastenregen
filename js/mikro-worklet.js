// Läuft im Audio-Thread: sammelt das Mikrofonsignal in Stücken von `hop` Werten
// (25 ms) und schickt jedes Stück lückenlos an den Hörer-Worker. Der Audio-Thread
// wird vom Zeichnen und von der Bedienung nicht aufgehalten – so geht kein Ton verloren.
class TastenregenMikro extends AudioWorkletProcessor {
  constructor(optionen) {
    super();
    this.hop = optionen.processorOptions.hop;
    this.puffer = new Float32Array(this.hop);
    this.n = 0;
    this.ziel = null;
    this.warte = []; // Stücke, bevor die Verbindung zum Worker steht (höchstens 2 s)
    this.port.onmessage = (e) => {
      if (!e.data || !e.data.port) return;
      this.ziel = e.data.port;
      for (const s of this.warte) this.ziel.postMessage(s, [s.daten.buffer]);
      this.warte = [];
    };
  }

  process(eingaenge) {
    const ein = eingaenge[0] && eingaenge[0][0];
    if (!ein) return true;
    let i = 0;
    while (i < ein.length) {
      const k = Math.min(ein.length - i, this.hop - this.n);
      this.puffer.set(ein.subarray(i, i + k), this.n);
      this.n += k;
      i += k;
      if (this.n === this.hop) {
        const daten = this.puffer;
        // Zeit am Ende dieses Stücks (Audio-Uhr)
        const stueck = { daten, zeit: currentTime + i / sampleRate };
        if (this.ziel) this.ziel.postMessage(stueck, [daten.buffer]);
        else { this.warte.push(stueck); if (this.warte.length > 80) this.warte.shift(); }
        this.puffer = new Float32Array(this.hop);
        this.n = 0;
      }
    }
    return true;
  }
}

registerProcessor('tastenregen-mikro', TastenregenMikro);
