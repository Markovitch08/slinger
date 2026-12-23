import * as THREE from 'three';
import { disposeTree } from '../../engine/geometry.ts';
import type { InputFrame } from '../../engine/input.ts';
import { Awning } from '../../world/awning.ts';
import { CUES, OUTLAWS, SUDDEN } from '../config.ts';
import type { FalseCue } from '../config.ts';
import type { DuelOutcome, DuelPhase } from '../duel/duelRules.ts';
import { FalseCues, longestWait } from '../duel/falseCues.ts';
import { HighNoonDuel } from './highNoonDuel.ts';
import type { ModeContext } from './registry.ts';

const at = new THREE.Vector3();
/** Low along the street, the way the wind blows. */
const LEEWARD = new THREE.Vector3(1, 0.12, 0.1);
const DUST_EVERY = 0.07;

/**
 * One man after another on Main Street, and one hit settles each. A win brings on the next, a
 * little quicker, after a longer wait with more to be fooled by. A loss, a foul or walking away
 * ends the run.
 */
export class SuddenDeath extends HighNoonDuel {
  protected override readonly oneShot = true;
  private readonly cues = new FalseCues();
  private readonly awning: Awning;
  private streak = 0;
  private lastRun = 0;
  private tempter: FalseCue = CUES[0]!;
  /** Seconds since the last false cue fell silent; negative while it sounds. */
  private readonly sinceCue = new Float32Array([Infinity]);
  /** How far across the street the gust has blown, 0-1, and time to its next puff. */
  private readonly gust = new Float32Array([1, 0]);

  constructor(context: ModeContext) {
    super(context);
    this.awning = new Awning(context.materials.cloth);
    context.scene.add(this.awning.mesh);
    this.enterPhase('idle');
  }

  override dispose(): void {
    super.dispose();
    disposeTree(this.awning.mesh);
  }

  protected override cast(): void {
    if (this.rules.phase === 'idle') this.endRun();
    const { streak } = this;
    this.rival = OUTLAWS[streak % OUTLAWS.length]!;
    this.haste = Math.max(SUDDEN.hasteFloor, SUDDEN.haste ** streak);
    this.rules.wait.min = SUDDEN.wait.min;
    this.rules.wait.max = longestWait(streak);
  }

  protected override enterPhase(phase: DuelPhase): void {
    if (phase === 'steady') {
      this.cues.plan(this.rules.cueAt, this.streak);
      this.sinceCue[0] = Infinity;
    }
    super.enterPhase(phase);
  }

  protected override roundOver(outcome: DuelOutcome | 'foul'): void {
    if (outcome === 'win') {
      this.streak++;
      this.context.records.submit('sudden.streak', this.streak);
      this.context.records.submit('sudden.draw', this.rules.decidedAt);
    } else if (outcome !== 'draw') this.endRun();
  }

  private endRun(): void {
    // Standing down after a loss must not wipe the run it just ended.
    if (this.streak > 0 || this.rules.phase !== 'idle') this.lastRun = this.streak;
    this.streak = 0;
  }

  override update(frame: InputFrame, dt: number, triggerIsClick: boolean): void {
    super.update(frame, dt, triggerIsClick);
    this.sinceCue[0]! += dt;
    if (this.rules.phase === 'steady') {
      const cue = this.cues.due(this.rules.time);
      if (cue) this.sound(cue);
    }
    this.awning.update(dt);
    this.blow(dt);
  }

  private sound(cue: FalseCue): void {
    const { audio } = this.context;
    const rate = 1 + Math.random() * SUDDEN.pitchSpread;
    this.tempter = cue;
    this.sinceCue[0] = -cue.length;
    at.set(...cue.at);
    if (cue.kind !== 'gust') {
      audio.play(cue.kind, at, { gain: cue.gain, rate });
      if (cue.kind === 'awning') this.awning.flap();
      return;
    }
    const { steps, delay, stride } = SUDDEN.gust;
    for (let i = 0; i < steps; i++) {
      audio.play('gust', at, { gain: cue.gain, rate, delay: i * delay });
      at.x += stride;
    }
    this.gust[0] = 0;
  }

  /** The gust drags a little dust across the street, too low to hide the man behind it. */
  private blow(dt: number): void {
    const { gust } = this;
    if (gust[0]! >= 1) return;
    gust[0]! += dt / SUDDEN.gust.steps / SUDDEN.gust.delay;
    gust[1]! -= dt;
    if (gust[1]! > 0) return;
    gust[1] = DUST_EVERY;
    at.set(-4.5 + gust[0]! * 9, 0.08, -8 - Math.random() * 3);
    this.context.particles.dust(at, LEEWARD, 0.52, 0.33, 0.18, 4);
  }

  override get hint(): string {
    if (this.rules.phase === 'steady') return 'Hold still for anything but the bell. Wind, cloth and crows will try you.';
    return super.hint;
  }

  protected override chalk(): void {
    super.chalk();
    const { menu, records } = this.context;
    const { phase, outcome } = this.rules;
    menu.title = 'SUDDEN DEATH';
    if (phase === 'result') menu.primary = outcome === 'win' ? 'Next Man' : 'Go Again';
    menu.lines = [
      `Streak ${this.streak}    Last run ${this.lastRun}`,
      `Best streak ${records.count('sudden.streak', '0')}    Fastest ${records.time('sudden.draw')}`,
    ];
  }

  protected override describe(): void {
    const { caption, records } = this.context;
    const { rules, streak, lastRun } = this;
    const best = records.count('sudden.streak', '0');
    const { phase, outcome } = rules;
    if (phase === 'idle') caption.set('SUDDEN DEATH', `One shot each. ${this.press}`);
    else if (phase === 'foul') {
      const fooled = this.sinceCue[0]! < SUDDEN.temptedFor;
      caption.set(fooled ? `THAT WAS ${this.tempter.name.toUpperCase()}` : 'TOO SOON', `Streak ${lastRun}. Best ${best}`);
    } else if (phase === 'result' && this.late && outcome === 'win') {
      caption.set(`STREAK ${streak}`, `${this.how} for the next man`);
    } else if (phase === 'result' && this.late && outcome === 'lose') {
      caption.set(`STREAK ${lastRun}`, `Best ${best}. ${this.how} to go again`);
    } else if (phase === 'result' && outcome === 'lose') caption.set('HE WAS FASTER', `Streak ${lastRun}. Best ${best}`);
    else super.describe();
  }
}
