import { REVOLVER } from '../config.ts';

export type Chamber = 'live' | 'spent' | 'empty';
export type TriggerResult = 'fired' | 'dry' | 'uncocked' | 'gateOpen';
export type ReloadStep = 'openGate' | 'eject' | 'insert' | 'closeGate';

/**
 * Single-action revolver mechanism, free of rendering and timing. Cocking turns the
 * cylinder; the trigger only drops a hammer that is already back. With the loading gate
 * open the cylinder turns freely, one way, and only the chamber at the gate can be
 * emptied or filled.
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
    for (let i = 0; i < this.chambers.length; i++) if (this.chambers[i] === 'live') count++;
    return count;
  }

  /** Chamber lined up with the loading gate: the one that has just left the barrel. */
  get gateChamber(): number {
    return (this.current + REVOLVER.chambers - 1) % REVOLVER.chambers;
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

  /** Sweeps the hammer with the trigger already held back: it falls as soon as it is let go. */
  fan(): TriggerResult {
    if (this.gateOpen) return 'gateOpen';
    this.cock();
    return this.pull();
  }

  /** Half-cocks the hammer and swings the loading gate out. */
  openGate(): boolean {
    if (this.gateOpen) return false;
    this.cocked = false;
    this.gateOpen = true;
    return true;
  }

  closeGate(): boolean {
    const wasOpen = this.gateOpen;
    this.gateOpen = false;
    return wasOpen;
  }

  /** Turns the cylinder one chamber by hand. */
  index(): boolean {
    if (!this.gateOpen) return false;
    this.advance();
    return true;
  }

  /** Punches the spent case out of the chamber at the gate. */
  eject(): boolean {
    if (!this.gateOpen || this.chambers[this.gateChamber] !== 'spent') return false;
    this.chambers[this.gateChamber] = 'empty';
    return true;
  }

  /** Thumbs a cartridge into the chamber at the gate. */
  load(): boolean {
    if (!this.gateOpen || this.chambers[this.gateChamber] !== 'empty') return false;
    this.chambers[this.gateChamber] = 'live';
    return true;
  }

  /**
   * Quick Reload: does the next useful thing. Opens the gate, clears every spent case,
   * fills every empty chamber, closes up. Returns null when there is nothing to do.
   * `hasRound` is whether there is a cartridge to load; without one it only shuts the gate.
   */
  reloadStep(hasRound = true): ReloadStep | null {
    if (!this.gateOpen) {
      if (!hasRound || this.liveRounds === REVOLVER.chambers) return null;
      this.openGate();
      return 'openGate';
    }
    if (this.turnTo('spent') && this.eject()) return 'eject';
    if (hasRound && this.turnTo('empty') && this.load()) return 'insert';
    this.bringUpLive();
    this.closeGate();
    return 'closeGate';
  }

  private advance(): void {
    this.current = (this.current + 1) % REVOLVER.chambers;
  }

  /** After a part load: leaves a live round next under the hammer. */
  private bringUpLive(): void {
    if (this.liveRounds === 0) return;
    while (this.chambers[(this.current + 1) % REVOLVER.chambers] !== 'live') this.advance();
  }

  /** Turns the cylinder until a matching chamber reaches the gate. */
  private turnTo(wanted: Chamber): boolean {
    for (let i = 0; i < REVOLVER.chambers; i++) {
      if (this.chambers[this.gateChamber] === wanted) return true;
      this.advance();
    }
    return false;
  }
}
