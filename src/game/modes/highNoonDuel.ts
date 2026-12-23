import * as THREE from 'three';
import { disposeTree } from '../../engine/geometry.ts';
import type { InputFrame } from '../../engine/input.ts';
import type { SurfaceKind } from '../../world/colliders.ts';
import { OutlawBrain } from '../ai/outlawBrain.ts';
import { OutlawModel } from '../ai/outlawModel.ts';
import { Ballistics } from '../ballistics.ts';
import type { HitZone, Target, TargetHit } from '../ballistics.ts';
import { BALLISTICS, DESKTOP, DUEL, LADDER, NERVE, OUTLAWS, PLAYER, REVOLVER, WOUNDS } from '../config.ts';
import type { Archetype, PlayerZone, TellKind, VenueId } from '../config.ts';
import { DuelRules } from '../duel/duelRules.ts';
import type { DuelOutcome, DuelPhase } from '../duel/duelRules.ts';
import { PLAYER_ZONES, PlayerTarget } from '../duel/playerTarget.ts';
import { Vitals } from '../vitals.ts';
import { GunHandler } from '../weapons/gunHandler.ts';
import type { GameMode, ModeContext } from './registry.ts';

const origin = new THREE.Vector3();
const aim = new THREE.Vector3();
const scratch = new THREE.Vector3();
const spray = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const passing: TargetHit = { t: 0, zone: 'heart' };

const DUST: Record<SurfaceKind, readonly [number, number, number]> = {
  dirt: [0.52, 0.33, 0.18],
  stone: [0.6, 0.4, 0.25],
  wood: [0.42, 0.3, 0.19],
  metal: [0.4, 0.33, 0.28],
};

const DUEL_LABELS: Record<DuelPhase, string> = {
  idle: 'Start Duel', ready: 'Stand Down', steady: 'Duel On', draw: 'Duel On', foul: 'Foul', result: 'Rematch',
};

type Ending = 'head' | 'heart' | 'disarm' | 'bled' | 'down' | 'yield';

const WIN_LINES: Record<Ending, string> = {
  head: 'Clean through the hat band',
  heart: 'Square in the chest',
  disarm: 'Shot the iron from his hand',
  bled: 'He bled out',
  down: 'Put him in the dirt',
  yield: 'He threw up his hands',
};

/** How loud and how deep each movement sounds, heard from across the street. */
const TELL_SOUNDS: Record<TellKind, { gain: number; rate: number }> = {
  breath: { gain: 1, rate: 0.55 },
  twitch: { gain: 0.8, rate: 1.7 },
  shoulder: { gain: 2.2, rate: 0.8 },
  bow: { gain: 1.2, rate: 0.65 },
  rock: { gain: 1.6, rate: 1.05 },
};

const IDLE_HINT = '<b>Enter</b> starts the duel. Practise on the barrels: <b>C</b> or <b>scroll</b> cocks, <b>left click</b> fires, <b>F</b> fans, <b>R</b> opens the gate to reload.';
const IDLE_HINT_QUICK = '<b>Enter</b> starts the duel. Practise on the barrels: <b>C</b> or <b>scroll</b> cocks, <b>left click</b> fires, <b>F</b> fans, <b>R</b> reloads.';

const HEARTBEAT = { gain: 1.6 };

/**
 * How one duel is fought, from the hand on the holster to the man in the dirt. Modes built on it
 * decide who steps out (`cast`), what a result is worth (`roundOver`), what follows it
 * (`nextRound`) and what the boards and captions say. The constructor calls none of those, since
 * a subclass has no fields yet: end its own constructor with `this.enterPhase('idle')`.
 */
export class HighNoonDuel implements GameMode {
  protected readonly context: ModeContext;
  protected readonly rules: DuelRules;
  /** The man in the street. */
  protected rival: Archetype = OUTLAWS[0]!;
  /** Multiplies his delays; below 1 he is quicker. */
  protected haste = 1;
  /** Any hit, on either side, ends the round. */
  protected readonly oneShot: boolean = false;
  /** A caption that speaks twice has reached its second part. */
  protected late = false;
  private readonly brain = new OutlawBrain(OUTLAWS[0]!);
  private readonly outlaw: OutlawModel;
  private readonly player = new PlayerTarget();
  private readonly playerVitals = new Vitals();
  private readonly gun: GunHandler;
  private readonly ballistics: Ballistics;
  /** Where the outlaw believes the player is: a beat behind, so stepping aside works. */
  private readonly tracked = new THREE.Vector3(0, PLAYER.eyeHeight, 0);
  private readonly ruleInput = { handAtHolster: false, gunDrawn: false };
  /** What the outlaw can see. One zone is re-checked per frame: a line of sight costs a sweep of the town. */
  private readonly senses = {
    visible: { head: true, heart: true, gut: true, gunHand: true, leg: true } as Record<PlayerZone, boolean>,
    playerSpeed: 0,
  };
  private nextLook = 0;
  private readonly lastHead = new THREE.Vector3(0, PLAYER.eyeHeight, 0);
  private ending: Ending = 'heart';
  private playerEnding: Ending = 'heart';
  private sinceBeat = 0;
  private sinceDrip = 0;
  private source: InputFrame['source'] = 'desktop';

  constructor(context: ModeContext) {
    this.context = context;
    this.rules = new DuelRules({
      onPhase: (phase) => this.enterPhase(phase), onCue: () => this.ringBell(), onNext: () => this.nextRound(),
    });
    this.outlaw = new OutlawModel(context.materials);
    this.outlaw.body.position.z = -DUEL.distance;
    this.outlaw.onLand = (item, at) => {
      if (item === 'gun') context.audio.play('clatter', at, { gain: 3 });
      else context.audio.play('thudDirt', at, { gain: 0.6, rate: 1.6 });
    };
    this.ballistics = new Ballistics(context.stage.colliders, {
      onTarget: (target, zone, point, direction) => this.onTargetHit(target, zone, point, direction),
      onSurface: (kind, point, normal) => this.onSurfaceHit(kind, point, normal),
    });
    this.gun = new GunHandler(
      context.materials, context.audio, context.particles, context.input, context.settings,
      (from, direction) => {
        this.ballistics.fire(from, direction, REVOLVER.muzzleVelocity, this.outlaw);
        this.rules.shotFired();
      },
    );
    this.brain.onShoot = (zone, error) => this.outlawShoots(zone, error);
    this.brain.onCock = () => {
      context.audio.play('cock', this.outlaw.handPosition(scratch), { gain: 4.5, rate: 0.86 });
    };
    this.brain.onTell = (tell) => context.audio.play('leather', this.outlaw.handPosition(scratch), TELL_SOUNDS[tell]);
    this.brain.onCollapse = () => this.outlawFalls('bled');
    context.scene.add(this.outlaw.stage, this.gun.group);
  }

  get menuAvailable(): boolean {
    return this.rules.phase !== 'steady' && this.rules.phase !== 'draw';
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
    const { phase } = this.rules;
    const { quickReload } = this.context.settings;
    if (this.gun.revolver.gateOpen && !quickReload) {
      return '<b>X</b> ejects, <b>V</b> loads, <b>C</b> or <b>scroll</b> turns the cylinder. <b>R</b> snaps it shut.';
    }
    switch (phase) {
      case 'idle':
        return quickReload ? IDLE_HINT_QUICK : IDLE_HINT;
      case 'ready':
        return 'Hold <b>right mouse</b> or <b>H</b> to rest your hand on the holster.';
      case 'steady':
        return 'Keep holding. Watch his hands and shoulders. Let go when the bell rings.';
      case 'draw':
        return '<b>C</b> cocks, <b>left click</b> fires, <b>F</b> fans. <b>Space</b> ducks, <b>Q E</b> lean.';
      case 'foul':
        return 'Wait for the bell before you let go.';
      case 'result':
        return 'Hold <b>right mouse</b> or <b>H</b> for the next round.';
    }
  }

  primaryAction(): void {
    const { phase } = this.rules;
    if (phase === 'idle') this.rules.start();
    else if (phase === 'result' && this.rules.time > 0.6) this.nextRound();
    else if (phase === 'ready') this.rules.standDown();
  }

  suspend(): void {
    this.rules.standDown();
  }

  option(_id: string): void {}

  /** Sets `rival` and `haste` for the round about to be fought. */
  protected cast(): void {}

  /** Before the boards and captions change. A foul ends a round too. */
  protected roundOver(_outcome: DuelOutcome | 'foul'): void {}

  /** The player is ready for more after a result. May be asked every frame until it happens. */
  protected nextRound(): void {
    this.rules.start();
  }

  /** Fills in the chalkboard. The shell repaints it afterwards. */
  protected chalk(): void {
    this.context.menu.title = 'HIGH NOON';
    this.context.menu.primary = DUEL_LABELS[this.rules.phase];
  }

  protected repaint(): void {
    this.chalk();
    this.context.refreshMenu();
    this.describe();
  }

  /** Meets the rival somewhere else. The player lands `ready` for him, or idle. */
  protected moveTo(venue: VenueId, ready: boolean): void {
    const { stage, travel } = this.context;
    travel(venue, () => {
      this.ballistics.setColliders(stage.colliders);
      this.gun.clearBrass();
      this.tracked.set(0, PLAYER.eyeHeight, 0);
      this.lastHead.copy(this.tracked);
      this.senses.playerSpeed = 0;
      // Anyone who stood down on the way over stays stood down.
      if (this.rules.phase === 'idle') this.enterPhase('idle');
      else if (ready) this.rules.start(LADDER.arrivalTime);
      else this.rules.standDown();
    });
  }

  dispose(): void {
    disposeTree(this.outlaw.stage);
    disposeTree(this.gun.group);
  }

  update(frame: InputFrame, dt: number, triggerIsClick: boolean): void {
    if (frame.source !== this.source) {
      this.source = frame.source;
      this.describe();
    }
    this.player.follow(frame, this.gun.drawn);
    this.tracked.lerp(frame.headPosition, 1 - Math.exp(-this.rival.tracking * dt));
    this.look(frame, dt);
    this.gun.update(frame, dt, triggerIsClick);
    this.ruleInput.handAtHolster = frame.handAtHolster;
    this.ruleInput.gunDrawn = this.gun.drawn;
    if (!this.context.travelling) {
      this.rules.update(dt, this.ruleInput);
      const { phase, time } = this.rules;
      if ((phase === 'result' || phase === 'ready') && !this.late && time > DUEL.verdictTime) {
        this.late = true;
        this.describe();
      }
    }
    this.bleed(dt);
    this.brain.update(dt, this.senses);
    this.outlaw.update(this.brain.expression, dt, this.tracked.x, this.tracked.z);
    this.ballistics.update(dt);
  }

  /** Refreshes one line of sight from the outlaw to the player, and his read on their movement. */
  private look(frame: InputFrame, dt: number): void {
    const { senses, player } = this;
    if (dt > 0) {
      const speed = Math.min(4, this.lastHead.distanceTo(frame.headPosition) / dt);
      senses.playerSpeed += (speed - senses.playerSpeed) * (1 - Math.exp(-8 * dt));
      this.lastHead.copy(frame.headPosition);
    }
    const zone = PLAYER_ZONES[this.nextLook]!;
    this.nextLook = (this.nextLook + 1) % PLAYER_ZONES.length;
    if (zone === 'gunHand' && !player.gunOut) senses.visible.gunHand = false;
    else {
      const { x, kneel } = this.brain.expression;
      origin.set(x, 1.45 - kneel * 0.45, -DUEL.distance + 0.5);
      senses.visible[zone] = this.ballistics.sightline(origin, player.centre(zone, aim));
    }
    this.gun.sheltered = !senses.visible.head && !senses.visible.heart;
  }

  /** Blood loss on both sides: the light fades and the heart pounds for the player, he just drips. */
  private bleed(dt: number): void {
    const { audio, input, particles, stage } = this.context;
    const mine = this.playerVitals;
    if (this.rules.phase === 'draw' && mine.bleeding) {
      const gone = mine.update(dt);
      stage.daylight(0.4 + 0.6 * mine.blood);
      this.sinceBeat += dt;
      if (this.sinceBeat > WOUNDS.heartbeat * (0.6 + 0.4 * mine.blood)) {
        this.sinceBeat = 0;
        audio.play('heartbeat', this.player.head, HEARTBEAT);
        input.pulse('off', 0.35, 40);
      }
      // Last: falling sets its own light.
      if (gone) this.playerFalls('bled');
    }
    this.sinceDrip += dt;
    if (this.brain.vitals.bleeding && this.brain.vitals.blood > 0 && this.sinceDrip > 0.45) {
      this.sinceDrip = 0;
      particles.dust(this.outlaw.bellyPosition(scratch), DOWN, 0.22, 0.03, 0.02, 2);
    }
  }

  protected enterPhase(phase: DuelPhase): void {
    const { input } = this.context;
    this.late = false;
    switch (phase) {
      case 'idle':
      case 'ready':
        // Also the landing point after a foul or a finished round: both start fresh.
        this.cast();
        this.brain.become(this.rival, this.haste);
        this.brain.reset();
        this.outlaw.dress(this.rival.outfit);
        this.outlaw.reset();
        this.playerVitals.reset();
        this.context.input.pace = 1;
        this.context.stage.daylight(1);
        this.ballistics.clear();
        this.gun.reset();
        break;
      case 'steady':
        this.brain.beginCount(this.rules.cueAt);
        input.pulse('gun', 0.3, 40);
        break;
      case 'draw':
        this.brain.bell();
        break;
      case 'foul':
        this.brain.relax();
        input.pulse('gun', 0.6, 160);
        this.context.audio.play('dryFire', this.player.head, { gain: 0.8, rate: 0.6 });
        this.roundOver('foul');
        break;
      case 'result':
        this.settle();
        break;
    }
    input.targetFov =
      phase === 'steady' ? DESKTOP.fov.steady : phase === 'draw' || phase === 'result' ? DESKTOP.fov.duel : DESKTOP.fov.idle;
    this.repaint();
  }

  private settle(): void {
    this.playerVitals.reset();
    this.context.input.pace = 1;
    if (this.rules.outcome === 'win') {
      this.context.stage.daylight(1);
    } else if (this.rules.outcome === 'lose') {
      this.context.stage.daylight(0.55);
      this.brain.win();
      this.context.input.pulse('gun', 1, 350);
      this.context.input.pulse('off', 1, 350);
    } else {
      this.context.stage.daylight(1);
      this.brain.win();
    }
    this.roundOver(this.rules.outcome!);
  }

  /** Tells the player how to start the count or the next round. */
  protected get how(): string {
    return this.source === 'xr' ? 'Hand to holster' : 'Hold right mouse or H';
  }

  /** Tells the player how to begin, before anyone has stepped up. */
  protected get press(): string {
    return this.source === 'xr' ? 'Press B or Y' : 'Press Enter';
  }

  protected describe(): void {
    const { caption } = this.context;
    const { rules, rival } = this;
    switch (rules.phase) {
      case 'idle':
        caption.set('HIGH NOON', `${this.press} to call out ${rival.name}`);
        break;
      case 'ready':
        caption.set(rival.name.toUpperCase(), `${rival.title}. ${this.how}`);
        break;
      case 'steady':
        caption.set('STEADY', 'Draw on the bell');
        break;
      case 'draw':
        if (this.playerVitals.bleeding) caption.set('YOU ARE HIT', 'Finish him before you bleed out');
        else caption.set('');
        break;
      case 'foul':
        caption.set('FALSE START', rules.foul === 'earlyShot' ? 'You fired before the bell' : 'You drew before the bell');
        break;
      case 'result':
        if (rules.outcome === 'win') {
          caption.set(`${rules.decidedAt.toFixed(2)} SECONDS`, this.late ? `${this.how} for the next round` : WIN_LINES[this.ending]);
        } else if (rules.outcome === 'lose') {
          caption.set(this.playerEnding === 'bled' ? 'YOU BLED OUT' : 'HE WAS FASTER', `${this.how} for a rematch`);
        } else caption.set('NOBODY FELL', `${this.how} for a rematch`);
        break;
    }
  }

  private ringBell(): void {
    this.context.audio.play('bell', this.context.stage.bell, { gain: 7, echo: 0.12 });
    this.context.input.pulse('gun', 0.8, 60);
    this.context.input.pulse('off', 0.8, 60);
  }

  private outlawShoots(zone: PlayerZone, error: number): void {
    const { audio, particles } = this.context;
    this.outlaw.muzzle.getWorldPosition(origin);
    // He aims where he thinks the player is, a beat behind, and strays anywhere inside `error`.
    this.player.centre(zone, aim).add(this.tracked).sub(this.player.head);
    const stray = error * Math.sqrt(Math.random());
    const around = Math.random() * Math.PI * 2;
    aim.x += Math.cos(around) * stray;
    aim.y += Math.sin(around) * stray;
    // Allow for the drop over sixteen metres.
    const flight = origin.distanceTo(aim) / REVOLVER.muzzleVelocity;
    aim.y += 0.5 * BALLISTICS.gravity * flight * flight;
    aim.sub(origin).normalize();
    this.ballistics.fire(origin, aim, REVOLVER.muzzleVelocity, this.player);
    particles.muzzle(origin, aim);
    audio.play('gunshot', origin, { gain: 3.4, echo: 0.5, rate: 0.88 + Math.random() * 0.06 });
    audio.play('echo', origin, { gain: 1.4, delay: 0.1, rate: 0.85 });

    // Heard going past, if nothing solid takes it first.
    scratch.copy(aim).multiplyScalar(DUEL.distance * 1.5);
    if (this.player.intersect(origin, scratch, passing)) return;
    scratch.copy(aim).multiplyScalar(this.player.head.z - origin.z).divideScalar(aim.z).add(origin);
    if (scratch.distanceTo(this.player.head) > NERVE.nearMissRange || !this.ballistics.sightline(origin, scratch)) return;
    audio.play('whizz', scratch, { gain: 1.3, delay: 0.05 });
    this.gun.nerve.startle();
  }

  private outlawFalls(ending: Ending): void {
    this.ending = ending;
    if (ending !== 'disarm' && ending !== 'yield') this.context.audio.play('bodyFall', this.outlaw.body.position, { gain: 3, delay: 0.55 });
    this.rules.outlawDown();
  }

  private playerFalls(ending: Ending): void {
    this.playerEnding = ending;
    this.rules.playerDown();
  }

  private playerHit(zone: HitZone, point: THREE.Vector3): void {
    const { audio, input, particles } = this.context;
    if (this.rules.phase !== 'draw') return;
    audio.play('thudBody', point, { gain: 1.4 });
    if (this.oneShot || zone === 'head' || zone === 'heart') {
      this.playerFalls('heart');
      return;
    }
    input.pulse('gun', 1, 160);
    input.pulse('off', 1, 160);
    const wound = zone === 'gut' ? 'gut' : zone === 'leg' ? 'leg' : 'arm';
    this.playerVitals.wound(WOUNDS.playerBleed[wound]);
    if (wound === 'leg') input.pace = WOUNDS.limp;
    else this.gun.wounded = true;
    if (zone === 'gunHand') {
      this.gun.jolt();
      spray.set(0, 0.5, -1).normalize();
      particles.sparks(point, spray, 10);
      audio.play('ricochet', point, { gain: 1.6 });
    }
    this.describe();
  }

  private onTargetHit(target: Target, zone: HitZone, point: THREE.Vector3, direction: THREE.Vector3): void {
    const { audio, particles } = this.context;
    if (target.name === 'player') {
      this.playerHit(zone, point);
      return;
    }
    spray.copy(direction).negate();
    if (zone === 'hat') {
      this.outlaw.shootHat(direction);
      particles.dust(point, spray, 0.35, 0.24, 0.16, 6);
      audio.play('thudBody', point, { gain: 1.2, rate: 1.7 });
    } else {
      particles.dust(point, spray, 0.5, 0.36, 0.24, 8);
      audio.play('thudBody', point, { gain: 2.4 });
    }
    // Outside the draw he can't be hurt: the shot itself was a foul, or just practice.
    if (this.rules.phase !== 'draw') {
      if (this.rules.phase === 'idle') this.brain.startle();
      return;
    }
    const result = this.oneShot ? this.brain.hitOnce(zone) : this.brain.hit(zone);
    if (result === 'yield') {
      if (this.brain.expression.gun === 'loose') this.outlaw.disarm(direction);
      this.outlawFalls('yield');
    } else if (result === 'disarm') {
      this.outlaw.disarm(direction);
      particles.sparks(point, spray, 14);
      audio.play('ricochet', point, { gain: 2 });
      this.outlawFalls('disarm');
    } else if (result === 'fatal') this.outlawFalls(zone === 'head' || zone === 'heart' ? zone : 'down');
  }

  private onSurfaceHit(kind: SurfaceKind, point: THREE.Vector3, normal: THREE.Vector3): void {
    const { audio, particles } = this.context;
    const [r, g, b] = DUST[kind];
    particles.dust(point, normal, r, g, b, kind === 'dirt' ? 14 : 9);
    if (Math.random() < BALLISTICS.ricochetChance[kind]) {
      particles.sparks(point, normal);
      audio.play('ricochet', point, { gain: 2.2, rate: 0.85 + Math.random() * 0.35, echo: 0.25 });
    }
    audio.play(kind === 'wood' ? 'thudWood' : 'thudDirt', point, { gain: 2 });
  }
}
