import * as THREE from 'three';
import { disposeTree } from '../../engine/geometry.ts';
import type { InputFrame } from '../../engine/input.ts';
import type { SurfaceKind } from '../../world/colliders.ts';
import { Ballistics, TargetSet } from '../ballistics.ts';
import { DESKTOP, RANGE, REVOLVER } from '../config.ts';
import { DuelRules } from '../duel/duelRules.ts';
import type { DuelPhase } from '../duel/duelRules.ts';
import { Readout } from '../range/readout.ts';
import { ReloadTracker } from '../range/reloadTracker.ts';
import { Tally } from '../range/tally.ts';
import { Bottles, Cans, Gongs } from '../range/targets.ts';
import type { RangeTarget } from '../range/targets.ts';
import { GunHandler } from '../weapons/gunHandler.ts';
import type { GameMode, ModeContext } from './registry.ts';

const back = new THREE.Vector3();

const DUST: Record<SurfaceKind, readonly [number, number, number]> = {
  dirt: [0.52, 0.33, 0.18], stone: [0.6, 0.4, 0.25], wood: [0.42, 0.3, 0.19], metal: [0.4, 0.33, 0.28],
};

type Run = 'idle' | 'count' | 'on' | 'over';

const HINTS = {
  gate: '<b>X</b> ejects, <b>V</b> loads, <b>C</b> or <b>scroll</b> turns the cylinder. <b>R</b> snaps it shut.',
  gallery: '<b>Enter</b> starts the clock. <b>C</b> cocks, <b>left click</b> fires, <b>F</b> fans, <b>R</b> reloads. Or point at the chalkboard.',
  on: 'Shoot the iron, the glass and the tin. Hits in a row pay more. <b>Enter</b> gives up.',
  draw: '<b>Enter</b> starts the stopwatch. <b>C</b> cocks, <b>left click</b> fires, <b>R</b> reloads.',
  ready: 'Hold <b>right mouse</b> or <b>H</b> to rest your hand on the holster.',
  steady: 'Keep holding. Let go when the bell rings.',
  go: 'Hit the iron straight ahead.',
  foul: 'Wait for the bell before you let go.',
} as const;

const PRIMARY: Record<DuelPhase, string> = {
  idle: 'Start Stopwatch', ready: 'Stand Down', steady: 'Wait for It', draw: 'Shoot', foul: 'Foul', result: 'Go Again',
};

/**
 * The shooting gallery: a timed run at gongs, bottles and cans, and a stopwatch on the draw.
 * Reloads are timed the whole while. Between events the gun can be fired at will.
 */
export class TrickShotRange implements GameMode {
  private readonly context: ModeContext;
  private readonly gun: GunHandler;
  private readonly ballistics: Ballistics;
  private readonly targets = new TargetSet();
  private readonly gongs = new Gongs();
  private readonly bottles = new Bottles();
  private readonly cans = new Cans();
  private readonly group = new THREE.Group();
  private readonly tally = new Tally();
  private readonly reloads = new ReloadTracker();
  /** The stopwatch is a duel with a sheet of iron. */
  private readonly rules: DuelRules;
  private readonly ruleInput = { handAtHolster: false, gunDrawn: false };
  private readonly board: Readout;
  private event: 'gallery' | 'draw' = 'gallery';
  private run: Run = 'idle';
  private runTime = 0;
  private nextToss = 0;
  /** Last clock reading chalked up, in seconds or, near the end, tenths. */
  private chalked = -1;
  /** On the stopwatch, when the last shot was fired. */
  private shotAt = 0;
  private lastDraw = 0;
  /** Seconds the news of a best reload has left on the caption. */
  private news = 0;
  private best = false;
  private source: InputFrame['source'] = 'desktop';

  constructor(context: ModeContext) {
    this.context = context;
    const { audio, particles, scene, stage } = context;
    this.board = Readout.open(context.materials.walnut);
    this.rules = new DuelRules({ onPhase: (phase) => this.enterPhase(phase), onCue: () => this.ring(1.35) });
    this.ballistics = new Ballistics(stage.colliders, {
      onTarget: (_set, _zone, point, direction) => this.onTargetHit(this.targets.struck as RangeTarget, point, direction),
      onSurface: (kind, point, normal) => this.onSurfaceHit(kind, point, normal),
    });
    this.gun = new GunHandler(
      context.materials, audio, particles, context.input, context.settings,
      (from, direction) => {
        this.ballistics.fire(from, direction, REVOLVER.muzzleVelocity, this.targets);
        if (this.run === 'on') this.tally.fired();
        this.shotAt = this.rules.time;
        this.rules.shotFired();
      },
    );
    this.bottles.onSmash = (at) => audio.play('glass', at, { gain: 1.1, rate: 0.85 });
    this.cans.onLand = (at) => audio.play('tin', at, { gain: 1.2, rate: 0.8 + Math.random() * 0.25 });
    for (const pool of [this.gongs, this.bottles, this.cans]) for (const target of pool.members) this.targets.add(target);
    this.group.add(this.gongs.mesh, this.bottles.mesh, this.bottles.shards, this.cans.mesh);
    scene.add(this.group, this.gun.group, this.board.group);
    this.board.slate.proud = false;
    this.board.slate.reload = `Reload   best ${context.records.time('range.reload')}`;
    this.refresh();
  }

  get menuAvailable(): boolean {
    const { phase } = this.rules;
    return this.run !== 'count' && this.run !== 'on' && phase !== 'steady' && phase !== 'draw';
  }

  get chambers(): readonly string[] {
    return this.gun.revolver.chambers;
  }

  get currentChamber(): number {
    const { revolver } = this.gun;
    return revolver.gateOpen ? revolver.gateChamber : revolver.current;
  }

  get gunRaised(): boolean {
    return this.gun.drawn;
  }

  get hint(): string {
    if (this.gun.revolver.gateOpen && !this.context.settings.quickReload) return HINTS.gate;
    if (this.event === 'gallery') return this.run === 'on' || this.run === 'count' ? HINTS.on : HINTS.gallery;
    switch (this.rules.phase) {
      case 'idle': return HINTS.draw;
      case 'steady': return HINTS.steady;
      case 'draw': return HINTS.go;
      case 'foul': return HINTS.foul;
      default: return HINTS.ready;
    }
  }

  primaryAction(): void {
    if (this.event === 'draw') {
      const { phase } = this.rules;
      if (phase === 'idle' || phase === 'result') this.rules.start();
      else if (phase === 'ready') this.rules.standDown();
      return;
    }
    if (this.run === 'count' || this.run === 'on') this.enterRun('idle');
    else this.enterRun('count');
  }

  option(id: string): void {
    this.suspend();
    this.event = id === 'draw' ? 'draw' : 'gallery';
    this.refresh();
  }

  suspend(): void {
    this.rules.standDown();
    if (this.run !== 'idle') this.enterRun('idle');
  }

  dispose(): void {
    this.targets.clear();
    disposeTree(this.group);
    disposeTree(this.gun.group);
    // The board's materials live on for the next visit; its geometry is uploaded again then.
    disposeTree(this.board.group);
  }

  update(frame: InputFrame, dt: number, triggerIsClick: boolean): void {
    if (frame.source !== this.source) {
      this.source = frame.source;
      this.describe();
    }
    this.gun.update(frame, dt, triggerIsClick);
    if (this.reloads.update(this.gun.revolver, this.context.settings.quickReload, dt)) this.reloaded();
    this.ruleInput.handAtHolster = frame.handAtHolster;
    this.ruleInput.gunDrawn = this.gun.drawn;
    this.rules.update(dt, this.ruleInput);
    this.updateRun(dt);
    if (this.news > 0) {
      this.news -= dt;
      if (this.news <= 0) this.describe();
    }
    this.ballistics.update(dt);
    this.gongs.update(dt);
    this.bottles.update(dt);
    const { away, awayEnd } = RANGE.can;
    this.cans.update(dt, this.run === 'on' ? away + (awayEnd - away) * (this.runTime / RANGE.runTime) : away);
    this.board.update();
  }

  private updateRun(dt: number): void {
    if (this.run !== 'count' && this.run !== 'on') return;
    this.runTime += dt;
    if (this.run === 'count') {
      const left = RANGE.count - Math.floor(this.runTime);
      if (left === this.chalked) return;
      this.chalked = left;
      if (left <= 0) {
        this.enterRun('on');
        return;
      }
      this.context.caption.set(String(left));
      this.context.audio.play('thudWood', this.board.group.position, { gain: 1.6, rate: 1.5 });
      return;
    }
    if (this.tally.update(dt)) this.chalkScore();
    if (this.runTime >= RANGE.runTime) {
      this.enterRun('over');
      return;
    }
    this.nextToss -= dt;
    if (this.nextToss <= 0) {
      const { every, everyEnd, pairs } = RANGE.bottle;
      this.nextToss = every + (everyEnd - every) * (this.runTime / RANGE.runTime);
      this.bottles.toss();
      if (this.runTime > pairs) this.bottles.toss();
    }
    // Whole seconds, then tenths for the last ten: the board is only repainted when the reading changes.
    const left = RANGE.runTime - this.runTime;
    const reading = left > 10 ? Math.ceil(left) : Math.ceil(left * 10) / 10;
    if (reading !== this.chalked) {
      this.chalked = reading;
      this.board.slate.left = left > 10 ? String(reading) : reading.toFixed(1);
      this.board.refresh();
    }
  }

  private enterRun(run: Run): void {
    this.run = run;
    this.runTime = 0;
    this.chalked = -1;
    this.best = false;
    if (run === 'count') {
      this.freshGun();
      this.tally.reset();
      this.gongs.still();
      this.cans.stand();
    } else if (run === 'on') {
      this.nextToss = 1;
      this.ring(1.35);
    } else if (run === 'over') {
      this.ring(0.9);
      this.best = this.tally.score > 0 && this.context.records.submit('range.score', this.tally.score);
    }
    if (run === 'count' || run === 'idle') this.bottles.clear();
    this.refresh();
  }

  private enterPhase(phase: DuelPhase): void {
    const { audio, input, records } = this.context;
    this.best = false;
    if (phase === 'ready') {
      this.freshGun();
      this.gongs.still();
    } else if (phase === 'steady') input.pulse('gun', 0.3, 40);
    else if (phase === 'foul') {
      input.pulse('gun', 0.6, 160);
      audio.play('dryFire', input.frame.headPosition, { gain: 0.8, rate: 0.6 });
    } else if (phase === 'result' && this.rules.outcome === 'win') {
      this.lastDraw = this.shotAt;
      this.best = records.submit('range.draw', this.lastDraw);
    }
    this.refresh();
  }

  private freshGun(): void {
    this.ballistics.clear();
    this.gun.reset();
    this.reloads.reset();
  }

  private reloaded(): void {
    const { audio, caption, records } = this.context;
    const { slate } = this.board;
    const { time, assisted } = this.reloads;
    slate.proud = !assisted && records.submit('range.reload', time);
    const mark = assisted ? 'assisted' : slate.proud ? 'new best!' : `best ${records.time('range.reload')}`;
    slate.reload = `Reload ${time.toFixed(2)} s   ${mark}`;
    this.board.refresh();
    this.chalkMenu();
    if (!slate.proud) return;
    audio.play('bell', this.context.stage.bell, { gain: 2, rate: 2 });
    // Mid-run the board has the news; nothing may hang in front of the targets.
    if (!this.menuAvailable) return;
    caption.set(`RELOAD ${time.toFixed(2)} SECONDS`, 'Your fastest by hand');
    this.news = RANGE.newsTime;
  }

  /** The bell, dry and high enough not to be taken for the church clock. */
  private ring(rate: number): void {
    this.context.audio.play('bell', this.context.stage.bell, { gain: 3.4, rate, echo: 0.12 });
    this.context.input.pulse('gun', 0.8, 60);
    this.context.input.pulse('off', 0.8, 60);
  }

  /** Everything written down anywhere, after a change of event or phase. */
  private refresh(): void {
    const { phase } = this.rules;
    const busy = this.event === 'gallery' ? this.run === 'count' || this.run === 'on' : phase !== 'idle' && phase !== 'foul';
    this.context.input.targetFov = busy ? DESKTOP.fov.duel : DESKTOP.fov.idle;
    this.chalkMenu();
    this.chalkScore();
    this.describe();
  }

  private chalkMenu(): void {
    const { menu, records } = this.context;
    const gallery = this.event === 'gallery';
    menu.title = 'SHOOTING GALLERY';
    menu.primary = !gallery ? PRIMARY[this.rules.phase] : this.run === 'count' || this.run === 'on' ? 'Give Up' : 'Start Gallery';
    menu.options = [
      { id: 'gallery', label: 'Gallery', active: gallery },
      { id: 'draw', label: 'Stopwatch', active: !gallery },
    ];
    menu.lines = [
      `Best score ${records.count('range.score')}`,
      `Draw ${records.time('range.draw')}   Reload ${records.time('range.reload')}`,
    ];
    this.context.refreshMenu();
  }

  private chalkScore(): void {
    const { slate } = this.board;
    const { records } = this.context;
    if (this.event === 'gallery') {
      const { score, last, multiplier, run } = this.tally;
      slate.title = 'GALLERY';
      slate.leftLabel = 'TIME';
      slate.rightLabel = 'SCORE';
      if (this.run !== 'on') slate.left = this.run === 'over' ? '0' : String(RANGE.runTime);
      slate.right = String(score);
      if (this.run === 'on') slate.note = last > 0 ? `+${last}    ${run} in a row    x${multiplier}` : `x${multiplier}`;
      else slate.note = this.best ? 'New best!' : `Best ${records.count('range.score')}`;
    } else {
      const { phase, outcome } = this.rules;
      slate.title = 'ON THE DRAW';
      slate.leftLabel = 'LAST';
      slate.rightLabel = 'BEST';
      slate.left = this.lastDraw > 0 ? this.lastDraw.toFixed(2) : '-';
      slate.right = records.get('range.draw')?.toFixed(2) ?? '-';
      slate.note = phase === 'foul' ? 'Foul' : phase === 'result' && outcome === 'win' && this.best ? 'New best!' : 'Bell to a hit, in seconds';
    }
    this.board.refresh();
  }

  private describe(): void {
    const { caption } = this.context;
    const vr = this.source === 'xr';
    const press = vr ? 'Press B or Y' : 'Press Enter';
    this.news = 0;
    if (this.event === 'gallery') {
      if (this.run === 'idle') caption.set('SHOOTING GALLERY', `${press} to start the clock`);
      else if (this.run === 'over') caption.set(`${this.tally.score} POINTS`, `${this.best ? 'A new best' : 'Time'}. ${press} to go again`);
      else caption.set('');
      return;
    }
    const hand = vr ? 'Hand on your holster' : 'Hold right mouse or H';
    const { phase, outcome, foul } = this.rules;
    if (phase === 'idle') caption.set('ON THE DRAW', `${press} to start the stopwatch`);
    else if (phase === 'ready') caption.set('ON THE DRAW', `${hand}. Then draw on the bell`);
    else if (phase === 'steady') caption.set('STEADY', 'Draw on the bell');
    else if (phase === 'draw') caption.set('');
    else if (phase === 'foul') caption.set('FALSE START', foul === 'earlyShot' ? 'You fired before the bell' : 'You drew before the bell');
    else if (outcome === 'win') caption.set(`${this.lastDraw.toFixed(2)} SECONDS`, this.best ? `Your fastest yet. ${hand}` : hand);
    else caption.set('TIME', `${hand} to try again`);
  }

  private onTargetHit(target: RangeTarget, point: THREE.Vector3, direction: THREE.Vector3): void {
    const { audio, particles } = this.context;
    back.copy(direction).negate();
    const streak = target.strike(point, direction);
    if (target.kind === 'gong') {
      const { radius } = target as (typeof this.gongs.members)[number];
      audio.play('gong', point, { gain: 3.2, rate: (RANGE.swing.standard / radius) ** 0.8, echo: 0.15 });
      particles.sparks(point, back, 10);
    } else if (target.kind === 'bottle') {
      audio.play('glass', point, { gain: 3, rate: 0.95 + Math.random() * 0.12 });
      particles.dust(point, back, 0.85, 0.62, 0.36, 9);
    } else {
      // Each hit in the air rings a little higher.
      audio.play('tin', point, { gain: 2.8, rate: 0.95 + Math.min(streak, 6) * 0.07 });
      particles.sparks(point, back, 7);
    }
    if (target === this.gongs.members[RANGE.drawGong]) this.rules.outlawDown();
    if (this.run !== 'on') return;
    this.tally.hit(target.kind, Math.hypot(point.x, point.z), streak);
    this.chalkScore();
  }

  private onSurfaceHit(kind: SurfaceKind, point: THREE.Vector3, normal: THREE.Vector3): void {
    const { audio, particles } = this.context;
    const [r, g, b] = DUST[kind];
    particles.dust(point, normal, r, g, b, kind === 'dirt' ? 14 : 9);
    audio.play(kind === 'wood' ? 'thudWood' : 'thudDirt', point, { gain: 2 });
    if (this.run !== 'on') return;
    this.tally.miss();
    this.chalkScore();
  }
}
