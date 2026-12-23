import { LADDER } from '../config.ts';

const RUNGS = LADDER.rungs.length;

/**
 * Which rung the player stands on, and what a win there is worth. The rules:
 *
 * - The first win on a rung climbs it, and its time stands for the whole campaign.
 * - After a win the player moves on to the lowest rung not yet climbed. After a loss, or with
 *   `rematch` lit, he meets the same man again; those extra wins don't change the campaign.
 * - Climbing the last rung ends the campaign, rematch or not. The next one starts at the bottom.
 * - The rival button steps through the rungs climbed, plus the one being tried.
 * - `practice` opens all five and freezes the campaign. Switching it off goes back to the climb.
 * - Leaving for town or another mode keeps the climb until the page is closed.
 */
export class Ladder {
  /** The rung being fought, from 0. */
  rung = 0;
  /** Rungs climbed in this campaign: also the index of the next one to try. */
  climbed = 0;
  rematch = false;
  practice = false;
  /** Set from the win that ends a campaign until the player moves on. */
  summary: { readonly total: number; readonly fastest: number } | null = null;
  private won = false;
  private readonly times: number[] = [];

  /** Where the next round will be. */
  get next(): number {
    if (this.summary) return 0;
    return this.won && !this.rematch && !this.practice ? this.climbed : this.rung;
  }

  /** Returns how many rungs the campaign has now climbed, or 0 if this win didn't add one. */
  win(time: number): number {
    this.won = true;
    if (this.practice || this.rung < this.climbed) return 0;
    this.times.push(time);
    const climbed = ++this.climbed;
    if (climbed === RUNGS) {
      this.summary = { total: this.times.reduce((sum, t) => sum + t, 0), fastest: Math.min(...this.times) };
      this.climbed = this.times.length = 0;
    }
    return climbed;
  }

  lose(): void {
    this.won = false;
  }

  /** Moves on to `next`. */
  advance(): void {
    this.goTo(this.next);
  }

  /** The rival button. Returns false when there is nobody else to pick. */
  step(): boolean {
    const open = this.practice ? RUNGS : this.climbed + 1;
    if (open === 1) return false;
    this.goTo((this.next + 1) % open);
    return true;
  }

  togglePractice(): void {
    this.practice = !this.practice;
    this.goTo(this.practice ? this.rung : this.climbed);
  }

  /** The player is back from town or another mode. */
  resume(): void {
    this.practice = false;
    this.goTo(this.climbed);
  }

  private goTo(rung: number): void {
    this.rung = rung;
    this.won = false;
    this.summary = null;
  }
}
