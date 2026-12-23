import { BALLISTICS, RANGE, REVOLVER } from '../config.ts';

export type TargetKind = 'gong' | 'bottle' | 'can';

/** A bullet unaccounted for after this long went off into the desert. */
const LOST = BALLISTICS.maxRange / REVOLVER.muzzleVelocity + 0.1;

/** The score of one run: points, and a multiplier for hits in a row that any miss resets. */
export class Tally {
  score = 0;
  /** Hits since the last miss. */
  run = 0;
  /** Points paid by the last hit. */
  last = 0;
  private inFlight = 0;
  private sinceShot = 0;

  get multiplier(): number {
    return Math.min(RANGE.points.maxMultiplier, 1 + Math.floor(this.run / RANGE.points.run));
  }

  reset(): void {
    this.score = this.run = this.last = this.inFlight = 0;
  }

  fired(): void {
    this.inFlight++;
    this.sinceShot = 0;
  }

  /**
   * `streak` counts hits on the same target without it landing: 1 the first time, more for
   * a can kept in the air, 0 for a gong still ringing, which pays nothing but is no miss.
   */
  hit(kind: TargetKind, distance: number, streak: number): number {
    this.inFlight = Math.max(0, this.inFlight - 1);
    const { points } = RANGE;
    this.last = 0;
    if (streak > 0) {
      const reach = 1 + Math.max(0, distance - points.near) * points.perMetre;
      const worth = points[kind] * reach + points.juggle * (streak - 1);
      this.last = Math.round(worth / 5) * 5 * this.multiplier;
      this.run++;
    }
    this.score += this.last;
    return this.last;
  }

  miss(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.run = this.last = 0;
  }

  /** Catches shots into the sky, which strike nothing at all. Returns true when it finds one. */
  update(dt: number): boolean {
    if (this.inFlight === 0) return false;
    this.sinceShot += dt;
    if (this.sinceShot < LOST) return false;
    this.miss();
    this.inFlight = 0;
    return true;
  }
}
