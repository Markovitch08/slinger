import { LADDER, OUTLAWS, VENUES } from '../config.ts';
import type { Archetype } from '../config.ts';
import type { DuelOutcome } from '../duel/duelRules.ts';
import { Ladder } from '../duel/ladder.ts';
import { HighNoonDuel } from './highNoonDuel.ts';
import type { ModeContext } from './registry.ts';

const RIVALS: readonly Archetype[] = LADDER.rungs.map(({ rival }) => OUTLAWS.find(({ id }) => id === rival)!);

/** Outlives the mode, so a trip to town or another mode doesn't cost the player his climb. */
const campaign = new Ladder();

/**
 * Five outlaws in five places, in order. The campaign's rules are on `Ladder`; this adds where
 * and when the player moves:
 *
 * - The next round (holster, the main button or Enter) goes to the next man's venue.
 * - Back in town, the campaign waits: calling the next man out goes to his venue.
 * - The rival button and leaving practice go straight to the man picked. An idle player lands
 *   idle, anyone else lands ready for him.
 * - Standing down or letting go of the mouse keeps the campaign, and a win already made counts.
 * - Nothing is filed while practising. Otherwise every win can set the fastest draw.
 */
export class HighNoonLadder extends HighNoonDuel {
  private readonly ladder = campaign;

  constructor(context: ModeContext) {
    super(context);
    this.ladder.resume();
    this.enterPhase('idle');
  }

  override primaryAction(): void {
    const { venue } = LADDER.rungs[this.ladder.rung]!;
    const away = this.rules.phase === 'idle' && venue !== this.context.stage.id;
    super.primaryAction();
    if (away) this.moveTo(venue, true);
  }

  protected override cast(): void {
    this.rival = RIVALS[this.ladder.rung]!;
  }

  protected override roundOver(outcome: DuelOutcome | 'foul'): void {
    const { ladder } = this;
    const { records } = this.context;
    if (outcome !== 'win') {
      ladder.lose();
      return;
    }
    const time = this.rules.decidedAt;
    const climbed = ladder.win(time);
    if (ladder.practice) return;
    records.submit('ladder.draw', time);
    if (climbed > 0) records.submit('ladder.rung', climbed);
    if (ladder.summary) records.submit('ladder.run', ladder.summary.total);
  }

  protected override nextRound(): void {
    const { ladder } = this;
    const over = ladder.summary !== null;
    // A hand still on the holster must not sweep the summary away unread.
    if (over && this.rules.time < LADDER.summaryTime) return;
    ladder.advance();
    if (over) this.moveTo(LADDER.rungs[0]!.venue, false);
    else this.meet();
  }

  override option(id: string): void {
    const { ladder } = this;
    if (id === 'rival') {
      if (ladder.step()) this.meet();
    } else if (id === 'rematch') {
      ladder.rematch = !ladder.rematch;
      this.repaint();
    } else {
      const before = ladder.rung;
      ladder.togglePractice();
      if (ladder.rung === before) this.repaint();
      else this.meet();
    }
  }

  override suspend(): void {
    // Whoever is next waits at his own venue, not over the last man's body.
    const over = this.rules.phase === 'result';
    if (over) this.ladder.advance();
    super.suspend();
    const { stage, travelling } = this.context;
    const { venue } = LADDER.rungs[this.ladder.rung]!;
    if (over && venue !== stage.id && !travelling) this.moveTo(venue, false);
  }

  /** Puts the player in front of the man on the current rung. */
  private meet(): void {
    const { venue } = LADDER.rungs[this.ladder.rung]!;
    const idle = this.rules.phase === 'idle';
    if (venue !== this.context.stage.id) this.moveTo(venue, !idle);
    else if (idle) this.enterPhase('idle');
    else this.rules.start();
  }

  override get hint(): string {
    if (this.ladder.summary && this.rules.phase === 'result') return 'Hold <b>right mouse</b> or <b>H</b> to ride back to Main Street.';
    return super.hint;
  }

  protected override chalk(): void {
    super.chalk();
    const { ladder, rules } = this;
    const { menu, records } = this.context;
    const { rung, practice, rematch, summary } = ladder;
    menu.title = practice ? 'PRACTICE' : `RUNG ${rung + 1} OF ${RIVALS.length}`;
    if (rules.phase === 'result' && rules.outcome === 'win') {
      menu.primary = summary ? 'Ride Home' : ladder.next === rung ? 'Rematch' : 'Next Rung';
    }
    menu.options = [
      { id: 'rematch', label: 'Rematch', active: rematch },
      { id: 'practice', label: 'Practice', active: practice },
      { id: 'rival', label: RIVALS[ladder.next]!.name },
    ];
    menu.lines = [
      summary ? `Ladder cleared in ${summary.total.toFixed(2)} s` : VENUES[LADDER.rungs[rung]!.venue].name,
      `Best: draw ${records.time('ladder.draw', '-')}   rung ${records.count('ladder.rung', '-')}   ladder ${records.time('ladder.run', '-')}`,
    ];
  }

  protected override describe(): void {
    const { caption } = this.context;
    const { rules, ladder, rival } = this;
    const place = VENUES[LADDER.rungs[ladder.rung]!.venue].name.toUpperCase();
    if (rules.phase === 'idle') caption.set(place, `${this.press} to call out ${rival.name}`);
    else if (rules.phase === 'ready' && !this.late) caption.set(place, `${rival.name}, ${rival.title}`);
    else if (rules.phase === 'result' && rules.outcome === 'win' && this.late) {
      const { summary, next, rung } = ladder;
      if (summary) {
        caption.set('LADDER CLEARED', `Five wins in ${summary.total.toFixed(2)} s. Fastest ${summary.fastest.toFixed(2)} s`);
      } else {
        const then = next === rung ? `${this.how} for a rematch` : `Next: ${RIVALS[next]!.name}. ${this.how}`;
        caption.set(`${rules.decidedAt.toFixed(2)} SECONDS`, then);
      }
    } else super.describe();
  }
}
