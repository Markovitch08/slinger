/** Blood left, and how fast it is going. Used for both duellists. */
export class Vitals {
  /** 1 unhurt .. 0 gone. */
  blood = 1;
  /** Share of a full life lost per second. Wounds add up. */
  private rate = 0;

  get bleeding(): boolean {
    return this.rate > 0;
  }

  reset(): void {
    this.blood = 1;
    this.rate = 0;
  }

  wound(rate: number): void {
    this.rate += rate;
  }

  /** Bound up: what is lost stays lost, but no more goes. */
  staunch(): void {
    this.rate = 0;
  }

  /** Returns true on the frame the blood runs out. */
  update(dt: number): boolean {
    if (this.rate === 0 || this.blood <= 0) return false;
    this.blood = Math.max(0, this.blood - this.rate * dt);
    return this.blood === 0;
  }
}
