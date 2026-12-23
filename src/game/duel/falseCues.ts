import { CUES, SUDDEN } from '../config.ts';
import type { FalseCue } from '../config.ts';

/** The bell's window for a given streak. */
export function longestWait(streak: number): number {
  const { max, perWin, limit } = SUDDEN.wait;
  return Math.min(limit, max + perWin * streak);
}

/**
 * Plans the sounds that try to trick the player during one count. They come more often, and more
 * like the bell, as the streak grows. To keep it fair they never run into each other, and the
 * street falls quiet for SUDDEN.quietBefore ahead of the bell. Holds no sounds itself.
 */
export class FalseCues {
  /** This round's cues in order, and when each starts, from the beginning of the count. */
  readonly cues: FalseCue[] = [];
  readonly starts: number[] = [];
  private next = 0;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** `bellAt` is measured from the beginning of the count. */
  plan(bellAt: number, streak: number): void {
    const { cues, starts, random } = this;
    const { count, kinds, lean, quietStart, quietBetween, quietBefore } = SUDDEN;
    cues.length = starts.length = this.next = 0;

    const wanted = Math.min(count.limit, Math.floor(count.start + count.perWin * streak + random()));
    const reach = Math.min(CUES.length, kinds.start + Math.floor(streak / kinds.winsPerKind));
    // Time left over once every cue and the gaps between them are laid end to end.
    let slack = bellAt - quietBefore - quietStart;
    while (cues.length < wanted) {
      const cue = CUES[Math.floor(reach * random() ** (1 / (1 + lean * streak)))]!;
      const needs = cue.length + (cues.length > 0 ? quietBetween : 0);
      if (needs > slack) break;
      slack -= needs;
      cues.push(cue);
    }
    // Share it out at random before each cue. What remains falls before the bell.
    for (let i = 0; i < cues.length; i++) starts.push(random() * slack);
    starts.sort((a, b) => a - b);
    let laid = quietStart;
    for (let i = 0; i < cues.length; i++) {
      starts[i]! += laid;
      laid += cues[i]!.length + quietBetween;
    }
  }

  /** The cue to sound now, once each. `time` runs from the beginning of the count. */
  due(time: number): FalseCue | null {
    if (this.next >= this.cues.length || time < this.starts[this.next]!) return null;
    return this.cues[this.next++]!;
  }
}
