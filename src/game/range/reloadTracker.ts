import { REVOLVER } from '../config.ts';
import type { Revolver } from '../weapons/revolver.ts';

/**
 * Times a full reload by watching the gun: from the gate opening on six dead chambers to
 * the gate shut on six live ones. Anything short of that is not a reload and is forgotten.
 */
export class ReloadTracker {
  /** The last full reload, in seconds; 0 before the first. */
  time = 0;
  /** Quick Reload did some of the work, so it can't go in the record. */
  assisted = false;
  private wasOpen = false;
  private timing = false;
  private helped = false;
  private elapsed = 0;

  /** Call when the gun is refilled for free, so that doesn't pass for a reload. */
  reset(): void {
    this.wasOpen = this.timing = false;
  }

  /** Returns true on the frame a full reload is finished. */
  update(revolver: Revolver, quick: boolean, dt: number): boolean {
    const { gateOpen } = revolver;
    const opened = gateOpen && !this.wasOpen;
    const shut = !gateOpen && this.wasOpen;
    this.wasOpen = gateOpen;
    if (opened) {
      this.timing = revolver.liveRounds === 0;
      this.helped = quick;
      this.elapsed = 0;
      return false;
    }
    if (!this.timing) return false;
    this.elapsed += dt;
    this.helped ||= quick;
    if (!shut) return false;
    this.timing = false;
    if (revolver.liveRounds < REVOLVER.chambers) return false;
    this.time = this.elapsed;
    this.assisted = this.helped;
    return true;
  }
}
