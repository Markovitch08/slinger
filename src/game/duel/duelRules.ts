import { DUEL } from '../config.ts';

export type DuelPhase = 'idle' | 'ready' | 'steady' | 'draw' | 'foul' | 'result';
export type DuelOutcome = 'win' | 'lose' | 'draw';
export type FoulReason = 'earlyDraw' | 'earlyShot';

export interface DuelInput {
  /** Gun hand resting on the holster. */
  handAtHolster: boolean;
  /** Gun out of the leather. */
  gunDrawn: boolean;
}

export interface DuelEvents {
  onPhase(phase: DuelPhase): void;
  /** The bell. */
  onCue(): void;
  /** The player has holstered after a result. Left out, the next round starts at once. */
  onNext?(): void;
}

/**
 * Referee for a one-on-one duel:
 *
 *   ready -> steady -> draw -> result -> (hand back on the holster) -> ready -> ...
 *              \-> foul -> ready
 *
 * Holds no visuals and takes its randomness as a parameter, so it is easy to test.
 */
export class DuelRules {
  phase: DuelPhase = 'idle';
  /** Seconds since the phase began. */
  time = 0;
  /** Wait chosen for this round, measured from the start of `steady`. */
  cueAt = 0;
  outcome: DuelOutcome | null = null;
  foul: FoulReason | null = null;
  /** Bell to deciding hit. */
  decidedAt = 0;
  /** The bell rings at a random moment between these two, counted from the start of `steady`. */
  readonly wait = { min: DUEL.steadyMin as number, max: DUEL.steadyMax as number };
  private settled = 0;
  private lead = 0;
  private readonly events: DuelEvents;
  private readonly random: () => number;

  constructor(events: DuelEvents, random: () => number = Math.random) {
    this.events = events;
    this.random = random;
  }

  private enter(phase: DuelPhase): void {
    this.phase = phase;
    this.time = 0;
    this.settled = 0;
    this.events.onPhase(phase);
  }

  /** `lead` holds the count back a while, for a player who has just arrived. */
  start(lead = 0): void {
    this.lead = lead;
    this.outcome = null;
    this.foul = null;
    this.enter('ready');
  }

  standDown(): void {
    if (this.phase !== 'idle') this.enter('idle');
  }

  update(dt: number, input: DuelInput): void {
    this.time += dt;
    const resting = input.handAtHolster && !input.gunDrawn;
    switch (this.phase) {
      case 'idle':
        break;
      case 'ready':
        this.settled = resting && this.time > this.lead ? this.settled + dt : 0;
        if (this.settled >= DUEL.settleTime) {
          this.cueAt = this.wait.min + this.random() * (this.wait.max - this.wait.min);
          this.enter('steady');
        }
        break;
      case 'steady':
        if (input.gunDrawn) this.callFoul('earlyDraw');
        else if (!input.handAtHolster) this.enter('ready'); // moved off without drawing: settle again
        else if (this.time >= this.cueAt) {
          this.enter('draw');
          this.events.onCue();
        }
        break;
      case 'draw':
        if (this.time >= DUEL.timeLimit) this.decide('draw');
        break;
      case 'foul':
        if (this.time >= DUEL.foulTime) this.start();
        break;
      case 'result':
        if (this.time < DUEL.resultLockTime) break;
        this.settled = resting ? this.settled + dt : 0;
        if (this.settled >= 0.35) {
          if (this.events.onNext) this.events.onNext();
          else this.start();
        }
        break;
    }
  }

  /** The player's gun went off. Anywhere between "ready" and the bell, that's a foul. */
  shotFired(): void {
    if (this.phase === 'ready' || this.phase === 'steady') this.callFoul('earlyShot');
  }

  outlawDown(): void {
    if (this.phase === 'draw') this.decide('win');
  }

  playerDown(): void {
    if (this.phase === 'draw') this.decide('lose');
  }

  private callFoul(reason: FoulReason): void {
    this.foul = reason;
    this.enter('foul');
  }

  private decide(outcome: DuelOutcome): void {
    this.outcome = outcome;
    this.decidedAt = this.time;
    this.enter('result');
  }
}
