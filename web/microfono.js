// Corre en el hilo del audio: pasa lo que entra por el micrófono a la página, en bloques de 16 bits.
class Microfono extends AudioWorkletProcessor {
  constructor() { super(); this.bloque = new Int16Array(2048); this.van = 0; }
  process([entrada]) {
    const canal = entrada[0];
    if (canal) for (const x of canal) {
      this.bloque[this.van++] = Math.max(-1, Math.min(1, x)) * 32767;
      if (this.van === this.bloque.length) { this.port.postMessage(this.bloque.slice()); this.van = 0; }
    }
    return true;
  }
}
registerProcessor('microfono', Microfono);
