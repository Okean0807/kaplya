/** Three baths. `celsius` is the bulk and stays the legacy temperature. */
export class TemperatureField {
  celsius: number;
  surfaceC: number;
  substrateC: number;
  airC: number;

  constructor(celsius = 20) {
    this.celsius = celsius;
    this.surfaceC = celsius;
    this.substrateC = celsius;
    this.airC = celsius;
  }

  /** z = 0 sits on the substrate, z = height is the free surface. */
  at(zUm: number, heightUm: number): number {
    const h = Math.max(1, heightUm);
    const u = Math.min(1, Math.max(0, zUm / h));
    if (u < 0.5) return this.substrateC + (this.celsius - this.substrateC) * (u / 0.5);
    return this.celsius + (this.surfaceC - this.celsius) * ((u - 0.5) / 0.5);
  }
}
