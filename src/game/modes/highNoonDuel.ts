import * as THREE from 'three';
import { disposeTree } from '../../engine/geometry.ts';
import type { InputFrame } from '../../engine/input.ts';
import type { SurfaceKind } from '../../world/colliders.ts';
import { OutlawBrain } from '../ai/outlawBrain.ts';
import { OutlawModel } from '../ai/outlawModel.ts';
import { Ballistics } from '../ballistics.ts';
import type { HitZone, Target, TargetHit } from '../ballistics.ts';
import { BALLISTICS, DESKTOP, DUEL, NERVE, OUTLAW, OUTLAWS, PLAYER, REVOLVER, WOUNDS } from '../config.ts';
import type { Archetype, PlayerZone, TellKind } from '../config.ts';
import { DuelRules } from '../duel/duelRules.ts';
import type { DuelPhase } from '../duel/duelRules.ts';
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

type Ending = 'head' | 'heart' | 'disarm' | 'bled';

const WIN_LINES: Record<Ending, string> = {
  head: 'Clean through the hat band',
  heart: 'Square in the chest',
  disarm: 'Shot the iron from his hand',
  bled: 'He bled out',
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

export class HighNoonDuel implements GameMode {
  private readonly context: ModeContext;
  private readonly rules: DuelRules;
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
  /** Climbs by one per win; wraps round the outlaws, who return quicker each lap. */
  private rung = 0;
  /** The outlaw's place on the ladder while he is on the street. */
  private facing = 0;
  private wins = 0;
  private losses = 0;
  private sinceBeat = 0;
  private sinceDrip = 0;
  private verdictShown = false;
  private source: InputFrame['source'] = 'desktop';

  constructor(context: ModeContext) {
    this.context = context;
    this.rules = new DuelRules({ onPhase: (phase) => this.enterPhase(phase), onCue: () => this.ringBell() });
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
    this.enterPhase('idle');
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
    if (phase === 'idle' || (phase === 'result' && this.rules.time > 0.6)) this.rules.start();
    else if (phase === 'ready') this.rules.standDown();
  }

  suspend(): void {
    this.rules.standDown();
  }

  option(): void {
    this.rung = (this.rung + 1) % OUTLAWS.length;
    const { phase } = this.rules;
    if (phase === 'idle' || phase === 'ready') this.enterPhase(phase);
    else this.showRival(); // steps in once this round is cleared away
  }

  private get rival(): Archetype {
    return OUTLAWS[this.facing % OUTLAWS.length]!;
  }

  private showRival(): void {
    const { menu, records } = this.context;
    menu.title = 'HIGH NOON';
    menu.options = [{ id: 'rival', label: OUTLAWS[this.rung % OUTLAWS.length]!.name }];
    menu.lines = [`Won ${this.wins}    Lost ${this.losses}`, `Fastest win ${records.time('ladder.draw')}`];
    this.context.refreshMenu();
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
    this.rules.update(dt, this.ruleInput);
    if (this.rules.phase === 'result' && !this.verdictShown && this.rules.time > DUEL.verdictTime) {
      this.verdictShown = true;
      this.describe();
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
      if (mine.update(dt)) this.playerFalls('bled');
      stage.daylight(0.4 + 0.6 * mine.blood);
      this.sinceBeat += dt;
      if (this.sinceBeat > WOUNDS.heartbeat * (0.6 + 0.4 * mine.blood)) {
        this.sinceBeat = 0;
        audio.play('heartbeat', this.player.head, HEARTBEAT);
        input.pulse('off', 0.35, 40);
      }
    }
    this.sinceDrip += dt;
    if (this.brain.vitals.bleeding && this.brain.vitals.blood > 0 && this.sinceDrip > 0.45) {
      this.sinceDrip = 0;
      particles.dust(this.outlaw.bellyPosition(scratch), DOWN, 0.22, 0.03, 0.02, 2);
    }
  }

  private enterPhase(phase: DuelPhase): void {
    const { input, menu, refreshMenu } = this.context;
    this.verdictShown = false;
    switch (phase) {
      case 'idle':
      case 'ready':
        // Also the landing point after a foul or a finished round: both start fresh.
        this.facing = this.rung;
        this.brain.become(this.rival, OUTLAW.gauntletSpeedup ** Math.floor(this.facing / OUTLAWS.length));
        this.brain.reset();
        this.outlaw.dress(this.rival.outfit);
        this.outlaw.reset();
        this.playerVitals.reset();
        this.context.input.pace = 1;
        this.context.stage.daylight(1);
        this.showRival();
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
        break;
      case 'result':
        this.settle();
        break;
    }
    input.targetFov =
      phase === 'steady' ? DESKTOP.fov.steady : phase === 'draw' || phase === 'result' ? DESKTOP.fov.duel : DESKTOP.fov.idle;
    menu.primary = DUEL_LABELS[phase];
    refreshMenu();
    this.describe();
  }

  private settle(): void {
    this.playerVitals.reset();
    this.context.input.pace = 1;
    if (this.rules.outcome === 'win') {
      this.context.stage.daylight(1);
      this.wins++;
      this.rung = this.facing + 1;
      this.context.records.submit('ladder.draw', this.rules.decidedAt);
      this.showRival();
    } else if (this.rules.outcome === 'lose') {
      this.context.stage.daylight(0.55);
      this.losses++;
      this.brain.win();
      this.context.input.pulse('gun', 1, 350);
      this.context.input.pulse('off', 1, 350);
    } else {
      this.context.stage.daylight(1);
      this.brain.win();
    }
  }

  private describe(): void {
    const { caption } = this.context;
    const vr = this.source === 'xr';
    const { rules } = this;
    switch (rules.phase) {
      case 'idle':
        caption.set('HIGH NOON', vr ? 'Press B or Y to call him out' : 'Press Enter to call him out');
        break;
      case 'ready':
        caption.set(this.rival.name.toUpperCase(), `${this.rival.title}. ${vr ? 'Hand on your holster' : 'Hold right mouse or H'}`);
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
      case 'result': {
        const how = vr ? 'Hand to holster' : 'Hold right mouse or H';
        if (rules.outcome === 'win') {
          const next = OUTLAWS[this.rung % OUTLAWS.length]!;
          const lap = this.rung % OUTLAWS.length === 0 ? 'All five are down. They come back quicker' : `Next: ${next.name}, ${next.title}`;
          caption.set(`${rules.decidedAt.toFixed(2)} SECONDS`, this.verdictShown ? `${lap}. ${how}` : WIN_LINES[this.ending]);
        } else if (rules.outcome === 'lose') {
          caption.set(this.playerEnding === 'bled' ? 'YOU BLED OUT' : 'HE WAS FASTER', `${how} for a rematch`);
        } else caption.set('NOBODY FELL', `${how} for a rematch`);
        break;
      }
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
    if (ending !== 'disarm') this.context.audio.play('bodyFall', this.outlaw.body.position, { gain: 3, delay: 0.55 });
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
    if (zone === 'head' || zone === 'heart') {
      this.playerFalls(zone);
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
    const result = this.brain.hit(zone);
    if (result === 'disarm') {
      this.outlaw.disarm(direction);
      particles.sparks(point, spray, 14);
      audio.play('ricochet', point, { gain: 2 });
      this.outlawFalls('disarm');
    } else if (result === 'fatal') this.outlawFalls(zone === 'head' ? 'head' : 'heart');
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
