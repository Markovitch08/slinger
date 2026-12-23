import { REVOLVER } from '../config.ts';

export type Chamber = 'live' | 'spent' | 'empty';
export type TriggerResult = 'fired' | 'dry' | 'uncocked' | 'gateOpen';
export type ReloadStep = 'openGate' | 'eject' | 'insert' | 'closeGate';

/**
 * Single-action revolver mechanism, free of rendering and timing. Cocking turns the
 * cylinder; the trigger only drops a hammer that is already back.
 */
export class Revolver {
  readonly chambers: Chamber[] = [];
  /** Chamber in line with the barrel. */
  current = 0;
  cocked = false;
  gateOpen = false;

  constructor() {
    this.refill();
  }

  refill(): void {
    for (let i = 0; i < REVOLVER.chambers; i++) this.chambers[i] = 'live';
    this.current = 0;
    this.cocked = false;
    this.gateOpen = false;
  }

  get liveRounds(): number {
    let count = 0;
    for (const chamber of this.chambers) if (chamber === 'live') count++;
    return count;
  }

  /** Thumbs the hammer back. Shuts an open loading gate first, so a partial reload is usable. */
  cock(): boolean {
    if (this.cocked) return false;
    this.gateOpen = false;
    this.cocked = true;
    this.advance();
    return true;
  }

  pull(): TriggerResult {
    if (this.gateOpen) return 'gateOpen';
    if (!this.cocked) return 'uncocked';
    this.cocked = false;
    if (this.chambers[this.current] !== 'live') return 'dry';
    this.chambers[this.current] = 'spent';
    return 'fired';
  }

  /**
   * One press of the reload control: open the gate, punch out each spent case, feed
   * each empty chamber, close the gate. Returns null when there is nothing to do.
   */
  reloadStep(): ReloadStep | null {
    if (!this.gateOpen) {
      if (this.liveRounds === REVOLVER.chambers) return null;
      // Opening the gate means letting the hammer down to half-cock.
      this.cocked = false;
      this.gateOpen = true;
      return 'openGate';
    }
    if (this.turnTo('spent')) {
      this.chambers[this.current] = 'empty';
      return 'eject';
    }
    if (this.turnTo('empty')) {
      this.chambers[this.current] = 'live';
      return 'insert';
    }
    this.gateOpen = false;
    return 'closeGate';
  }

  private advance(): void {
    this.current = (this.current + 1) % REVOLVER.chambers;
  }

  /** Turns the cylinder the way it runs until a matching chamber comes up. */
  private turnTo(wanted: Chamber): boolean {
    for (let i = 0; i < REVOLVER.chambers; i++) {
      if (this.chambers[this.current] === wanted) return true;
      this.advance();
    }
    return false;
  }
}
