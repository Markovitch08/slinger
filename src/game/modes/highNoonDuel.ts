import * as THREE from 'three';
import type { InputFrame } from '../../engine/input.ts';
import { BELL_POSITION } from '../../world/street.ts';
import type { SurfaceKind } from '../../world/colliders.ts';
import { OutlawBrain } from '../ai/outlawBrain.ts';
import { OutlawModel } from '../ai/outlawModel.ts';
import { Ballistics, segmentCapsule, segmentSphere } from '../ballistics.ts';
import type { HitZone, Target, TargetHit } from '../ballistics.ts';
import { BALLISTICS, DESKTOP, DUEL, PLAYER, REVOLVER } from '../config.ts';
import { DuelRules } from '../duel/duelRules.ts';
import type { DuelPhase } from '../duel/duelRules.ts';
import { GunHandler } from '../weapons/gunHandler.ts';
import type { GameMode, ModeContext } from './registry.ts';

const chest = new THREE.Vector3();
const hips = new THREE.Vector3();
const origin = new THREE.Vector3();
const aim = new THREE.Vector3();
const scratch = new THREE.Vector3();

/** The player as seen by a bullet: a head, and a torso hanging beneath it. */
class PlayerTarget implements Target {
  readonly name = 'player';
  readonly head = new THREE.Vector3();

  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean {
    const head = segmentSphere(a, d, this.head, PLAYER.headRadius);
    chest.copy(this.head).y -= 0.36;
    hips.copy(this.head).y -= 0.78;
    const torso = segmentCapsule(a, d, chest, hips, PLAYER.torsoRadius);
    if (head < 0 && torso < 0) return false;
    const headFirst = head >= 0 && (torso < 0 || head <= torso);
    out.t = headFirst ? head : torso;
    out.zone = headFirst ? 'head' : 'torso';
    return true;
  }
}

const DUST: Record<SurfaceKind, readonly [number, number, number]> = {
  dirt: [0.52, 0.33, 0.18],
  stone: [0.6, 0.4, 0.25],
  wood: [0.42, 0.3, 0.19],
  metal: [0.4, 0.33, 0.28],
};

const DUEL_LABELS: Record<DuelPhase, string> = {
  idle: 'Start Duel', ready: 'Stand Down', steady: 'Duel On', draw: 'Duel On', foul: 'Foul', result: 'Rematch',
};

const ZONE_NAMES: Record<HitZone, string> = {
  head: 'Clean through the hat band',
  torso: 'Square in the chest',
  gunHand: 'Shot the iron from his hand',
  limb: 'Winged him till he dropped',
  hat: '',
};

export class HighNoonDuel implements GameMode {
  private readonly context: ModeContext;
  private readonly rules: DuelRules;
  private readonly brain = new OutlawBrain();
  private readonly outlaw: OutlawModel;
  private readonly player = new PlayerTarget();
  private readonly gun: GunHandler;
  private readonly ballistics: Ballistics;
  /** Where the outlaw believes the player is: a beat behind, so stepping aside works. */
  private readonly tracked = new THREE.Vector3(0, PLAYER.eyeHeight, 0);
  private readonly ruleInput = { handAtHolster: false, gunDrawn: false };
  private winningZone: HitZone = 'torso';
  /** The player's consecutive wins. */
  private streak = 0;
  private verdictShown = false;
  private source: InputFrame['source'] = 'desktop';

  constructor(context: ModeContext) {
    this.context = context;
    this.rules = new DuelRules({ onPhase: (phase) => this.enterPhase(phase), onCue: () => this.ringBell() });
    this.outlaw = new OutlawModel(context.textures);
    this.outlaw.group.position.set(0, 0, -DUEL.distance);
    this.ballistics = new Ballistics(context.colliders, {
      onTarget: (target, zone, point, direction) => this.onTargetHit(target, zone, point, direction),
      onSurface: (kind, point, normal) => this.onSurfaceHit(kind, point, normal),
    });
    this.gun = new GunHandler(
      context.textures, context.audio, context.particles, context.input, context.settings,
      (from, direction) => {
        this.ballistics.fire(from, direction, REVOLVER.muzzleVelocity, this.outlaw);
        this.rules.shotFired();
      },
    );
    this.brain.onShoot = (accuracy) => this.outlawShoots(accuracy);
    this.brain.onTell = (tell) => {
      this.outlaw.handPosition(scratch);
      context.audio.play('leather', scratch, tell === 'shoulder' ? { gain: 2.2, rate: 0.8 } : { gain: 1, rate: 0.55 });
    };
    context.scene.add(this.outlaw.group, this.gun.group);
    this.enterPhase('idle');
  }

  get menuAvailable(): boolean {
    return this.rules.phase !== 'steady' && this.rules.phase !== 'draw';
  }

  get chambers(): readonly string[] {
    return this.gun.revolver.chambers;
  }

  get currentChamber(): number {
    return this.gun.revolver.current;
  }

  get gunRaised(): boolean {
    return this.gun.drawn;
  }

  get hint(): string {
    switch (this.rules.phase) {
      case 'idle':
        return '<b>Enter</b> starts the duel. The chalkboard on your left has settings. Practise on the barrels: <b>C</b> or <b>scroll</b> cocks, <b>left click</b> fires, <b>R</b> reloads.';
      case 'ready':
        return 'Hold <b>right mouse</b> or <b>H</b> to rest your hand on the holster.';
      case 'steady':
        return 'Keep holding. Watch his hand and shoulder. Let go when the bell rings.';
      case 'draw':
        return 'Cock with <b>C</b> or <b>scroll</b>, then <b>left click</b>. <b>A D Q E</b> to dodge.';
      case 'foul':
        return 'Wait for the bell before you let go.';
      case 'result':
        return 'Hold <b>right mouse</b> or <b>H</b> for a rematch.';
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

  update(frame: InputFrame, dt: number, triggerIsClick: boolean): void {
    if (frame.source !== this.source) {
      this.source = frame.source;
      this.describe();
    }
    this.player.head.copy(frame.headPosition);
    this.tracked.lerp(frame.headPosition, 1 - Math.exp(-7 * dt));
    this.gun.update(frame, dt, triggerIsClick);
    this.ruleInput.handAtHolster = frame.handAtHolster;
    this.ruleInput.gunDrawn = this.gun.drawn;
    this.rules.update(dt, this.ruleInput);
    if (this.rules.phase === 'result' && !this.verdictShown && this.rules.time > DUEL.verdictTime) {
      this.verdictShown = true;
      this.describe();
    }
    this.brain.update(dt);
    this.outlaw.update(this.brain.expression, dt);
    this.ballistics.update(dt);
  }

  private enterPhase(phase: DuelPhase): void {
    const { input, menu, refreshMenu } = this.context;
    this.verdictShown = false;
    switch (phase) {
      case 'idle':
      case 'ready':
        // Also the landing point after a foul or a finished round: both start fresh.
        this.brain.reset();
        this.brain.streak = this.streak;
        this.outlaw.reset();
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
    menu.duelLabel = DUEL_LABELS[phase];
    refreshMenu();
    this.describe();
  }

  private settle(): void {
    const { menu } = this.context;
    if (this.rules.outcome === 'win') {
      menu.wins++;
      this.streak++;
      menu.bestDraw = Math.min(menu.bestDraw ?? Infinity, this.rules.decidedAt);
    } else if (this.rules.outcome === 'lose') {
      menu.losses++;
      this.streak = 0;
      this.brain.win();
      this.context.input.pulse('gun', 1, 350);
      this.context.input.pulse('off', 1, 350);
    } else this.brain.win();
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
        caption.set('HAND ON YOUR HOLSTER', vr ? 'Rest it there and wait' : 'Hold right mouse or H');
        break;
      case 'steady':
        caption.set('STEADY', 'Draw on the bell');
        break;
      case 'draw':
        caption.set('');
        break;
      case 'foul':
        caption.set('FALSE START', rules.foul === 'earlyShot' ? 'You fired before the bell' : 'You drew before the bell');
        break;
      case 'result': {
        const again = vr ? 'Hand to holster for a rematch' : 'Hold right mouse or H for a rematch';
        if (rules.outcome === 'win') {
          caption.set(`${rules.decidedAt.toFixed(2)} SECONDS`, this.verdictShown ? again : ZONE_NAMES[this.winningZone]);
        } else if (rules.outcome === 'lose') caption.set('HE WAS FASTER', again);
        else caption.set('NOBODY FELL', again);
        break;
      }
    }
  }

  private ringBell(): void {
    this.context.audio.play('bell', BELL_POSITION, { gain: 7, echo: 0.12 });
    this.context.input.pulse('gun', 0.8, 60);
    this.context.input.pulse('off', 0.8, 60);
  }

  private outlawShoots(accuracy: number): void {
    const { audio, particles } = this.context;
    this.outlaw.muzzle.getWorldPosition(origin);
    aim.copy(this.tracked);
    if (Math.random() < accuracy) {
      aim.y -= 0.42 + (Math.random() - 0.5) * 0.3;
      aim.x += (Math.random() - 0.5) * 0.14;
    } else {
      // Close enough to hear it pass.
      const side = Math.random() < 0.5 ? -1 : 1;
      aim.x += side * (0.42 + Math.random() * 0.5);
      aim.y += (Math.random() - 0.5) * 0.7;
      scratch.copy(this.tracked);
      scratch.x += side * 0.4;
      audio.play('whizz', scratch, { gain: 1.3, delay: 0.05 });
    }
    // Allow for the drop over sixteen metres.
    const flight = origin.distanceTo(aim) / REVOLVER.muzzleVelocity;
    aim.y += 0.5 * BALLISTICS.gravity * flight * flight;
    aim.sub(origin).normalize();
    this.ballistics.fire(origin, aim, REVOLVER.muzzleVelocity, this.player);
    particles.muzzle(origin, aim);
    audio.play('gunshot', origin, { gain: 3.4, echo: 0.5, rate: 0.88 + Math.random() * 0.06 });
    audio.play('echo', origin, { gain: 1.4, delay: 0.1, rate: 0.85 });
  }

  private onTargetHit(target: Target, zone: HitZone, point: THREE.Vector3, direction: THREE.Vector3): void {
    const { audio, particles } = this.context;
    if (target.name === 'player') {
      if (this.rules.phase !== 'draw') return;
      audio.play('thudBody', point, { gain: 1.4 });
      this.rules.playerDown();
      return;
    }
    scratch.copy(direction).negate();
    if (zone === 'hat') {
      this.outlaw.shootHat(direction);
      particles.dust(point, scratch, 0.35, 0.24, 0.16, 6);
      audio.play('thudBody', point, { gain: 1.2, rate: 1.7 });
    } else {
      particles.dust(point, scratch, 0.5, 0.36, 0.24, 8);
      if (zone === 'gunHand') {
        particles.sparks(point, scratch, 12);
        audio.play('ricochet', point, { gain: 2 });
      }
      audio.play('thudBody', point, { gain: 2.4 });
    }
    // Outside the draw he can't be put down: the shot itself was a foul, or just practice.
    if (this.rules.phase !== 'draw') return;
    if (this.brain.hit(zone)) {
      this.winningZone = zone;
      audio.play('bodyFall', this.outlaw.group.position, { gain: 3, delay: 0.55 });
      this.rules.outlawDown();
    }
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
