/** Una operación a la vez sobre el ampli. Lo urgente (bajar el volumen) pasa delante de lo que espera. */
export class Cola {
  private espera: (() => Promise<void>)[] = [];
  private activa = false;

  get libre(): boolean { return !this.activa && this.espera.length === 0; }

  hacer<T>(trabajo: () => Promise<T>, urgente = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const tarea = () => trabajo().then(resolve, reject);
      if (urgente) this.espera.unshift(tarea); else this.espera.push(tarea);
      void this.mover();
    });
  }

  private async mover(): Promise<void> {
    if (this.activa) return;
    this.activa = true;
    for (let t = this.espera.shift(); t; t = this.espera.shift()) await t();
    this.activa = false;
  }
}
