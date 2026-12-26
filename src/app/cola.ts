interface Tarea { correr: () => Promise<void>; cancelar: (e: Error) => void }

/** Una operación a la vez sobre el ampli. Lo urgente (bajar el volumen) pasa delante de lo que espera. */
export class Cola {
  private espera: Tarea[] = [];
  private activa = false;

  get libre(): boolean { return !this.activa && this.espera.length === 0; }

  hacer<T>(trabajo: () => Promise<T>, urgente = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const tarea: Tarea = { correr: () => trabajo().then(resolve, reject), cancelar: reject };
      if (urgente) this.espera.unshift(tarea); else this.espera.push(tarea);
      void this.mover();
    });
  }

  /** Lo que esperaba no se envía más tarde. */
  vaciar(motivo: Error): void { for (const t of this.espera.splice(0)) t.cancelar(motivo); }

  private async mover(): Promise<void> {
    if (this.activa) return;
    this.activa = true;
    for (let t = this.espera.shift(); t; t = this.espera.shift()) await t.correr();
    this.activa = false;
  }
}
