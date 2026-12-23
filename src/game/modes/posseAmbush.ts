import * as THREE from 'three';
import { disposeTree } from '../../engine/geometry.ts';
import type { InputFrame } from '../../engine/input.ts';
import type { SurfaceKind } from '../../world/colliders.ts';
import { FLANKS, galleryFloorAt, POSTS } from '../../world/venues/ambush.ts';
import { OutlawModel } from '../ai/outlawModel.ts';
import { Ballistics, TargetSet } from '../ballistics.ts';
import type { HitZone, Target, TargetHit } from '../ballistics.ts';
import { BALLISTICS, DESKTOP, NERVE, OUTLAWS, POSSE, REVOLVER, WOUNDS } from '../config.ts';
import type { PlayerZone } from '../config.ts';
import { PlayerTarget } from '../duel/playerTarget.ts';
import { Posse } from '../posse/posse.ts';
import type { Gunman } from '../posse/posse.ts';
import { Vitals } from '../vitals.ts';
import { GunHandler } from '../weapons/gunHandler.ts';
import type { GameMode, ModeContext } from './registry.ts';

const origin = new THREE.Vector3();
const aim = new THREE.Vector3();
const scratch = new THREE.Vector3();
const spray = new THREE.Vector3();
const passing: TargetHit = { t: 0, zone: 'heart' };

const DUST: Record<SurfaceKind, readonly [number, number, number]> = {
  dirt: [0.5, 0.3, 0.18], stone: [0.6, 0.4, 0.25], wood: [0.62, 0.44, 0.27], metal: [0.4, 0.33, 0.28],
};
/** What he shoots for, in order of preference. */
const MARKS: readonly PlayerZone[] = ['heart', 'gut', 'head', 'leg'];
const HEARTBEAT = { gain: 1.6 };

const IDLE_HINT = '<b>Enter</b> starts the ambush. Duck behind the crates with <b>Space</b>. <b>R</b> reloads from your belt, and the belt runs out.';
const HAND_HINT = '<b>X</b> ejects, <b>V</b> loads, <b>C</b> or <b>scroll</b> turns the cylinder. <b>R</b> snaps it shut.';

type Phase = 'idle' | 'breather' | 'fight' | 'over';
const LABELS: Record<Phase, string> = { idle: 'Hold the Street', breather: 'Reload', fight: 'Hold On', over: 'Try Again' };

/** Survival: gunmen by the wave, a barricade, and a belt that empties. */
export class PosseAmbush implements GameMode {
  private readonly context: ModeContext;
  private readonly posse: Posse;
  private readonly models: OutlawModel[];
  private readonly targets = new TargetSet();
  private readonly player = new PlayerTarget();
  private readonly vitals = new Vitals();
  private readonly gun: GunHandler;
  private readonly ballistics: Ballistics;
  /** Whether each man has the player's head or chest in sight. One is checked per frame. */
  private readonly sees = [false, false, false, false];
  private nextLook = 0;
  private phase: Phase = 'idle';
  private wave = 0;
  private score = 0;
  private clock = 0;
  private sinceBeat = 0;
  private sinceDrip = 0;
  /** What the chalkboard and page hint last showed, and time until they may change again. */
  private shownSpare = -1;
  private stale = false;
  private untilChalk = 0;
  private boots = 0;
  private bootsAt: Gunman | null = null;
  private line = IDLE_HINT;
  private source: InputFrame['source'] = 'desktop';

  constructor(context: ModeContext) {
    this.context = context;
    const { audio, scene, stage } = context;
    this.posse = new Posse(POSTS, FLANKS, {
      onPost: (man) => this.takePost(man),
      onTell: (man) => this.showTell(man),
      onFire: (man) => this.manShoots(man),
      onFlank: (man) => this.warnFlank(man),
      onDown: (man) => this.manDown(man),
      onAway: (man) => {
        const model = this.models[man.index]!;
        model.stage.visible = false;
        this.targets.remove(model);
      },
      onCleared: () => this.waveCleared(),
    });
    this.models = this.posse.men.map(() => {
      const model = new OutlawModel(context.materials);
      model.stage.visible = false;
      model.onLand = (item, at) => {
        if (item === 'gun') audio.play('clatter', at, { gain: 3 });
        else audio.play('thudDirt', at, { gain: 0.6, rate: 1.6 });
      };
      scene.add(model.stage);
      return model;
    });
    this.ballistics = new Ballistics(stage.colliders, {
      onTarget: (target, zone, point, direction) => this.onTargetHit(target, zone, point, direction),
      onSurface: (kind, point, normal) => this.onSurfaceHit(kind, point, normal),
    }, 16);
    this.gun = new GunHandler(
      context.materials, audio, context.particles, context.input, context.settings,
      (from, direction) => this.ballistics.fire(from, direction, REVOLVER.muzzleVelocity, this.targets),
    );
    scene.add(this.gun.group);
    context.menu.title = 'POSSE AMBUSH';
    this.enterPhase('idle');
  }

  get menuAvailable(): boolean {
    return this.phase === 'idle' || this.phase === 'over';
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
    return this.gun.revolver.gateOpen && !this.context.settings.quickReload ? HAND_HINT : this.line;
  }

  primaryAction(): void {
    if (this.phase !== 'idle' && !(this.phase === 'over' && this.clock > 1)) return;
    this.freshStart();
    this.gun.spare = POSSE.brass.belt;
    this.enterPhase('breather');
  }

  option(): void {}

  suspend(): void {
    if (this.phase === 'idle') return;
    if (this.phase !== 'over') this.file();
    this.enterPhase('idle');
  }

  dispose(): void {
    this.posse.clear();
    for (const model of this.models) disposeTree(model.stage);
    disposeTree(this.gun.group);
  }

  update(frame: InputFrame, dt: number, triggerIsClick: boolean): void {
    if (frame.source !== this.source) {
      this.source = frame.source;
      this.describe();
    }
    const { gun, player, posse } = this;
    this.clock += dt;
    player.follow(frame, gun.drawn);
    this.look();
    gun.update(frame, dt, triggerIsClick);
    if (this.phase === 'breather' && this.clock > (this.wave === 0 ? POSSE.wave.firstWait : POSSE.wave.breather)) {
      this.wave++;
      this.enterPhase('fight');
      posse.start(this.wave);
    }
    posse.update(dt, player.head, gun.sheltered || player.head.y - frame.feet.y < POSSE.camp.low);
    this.poseMen(dt);
    this.bleed(dt);
    this.ballistics.update(dt);
    this.chalkUp(dt);
  }

  /** Refreshes what one man can see of the player. */
  private look(): void {
    const { men } = this.posse;
    const at = this.nextLook;
    this.nextLook = (at + 1) % men.length;
    const man = men[at]!;
    if (!man.alive || man.up < 0.5) this.sees[at] = false;
    else {
      this.eyes(man, origin);
      this.sees[at] =
        this.ballistics.sightline(origin, this.player.centre('head', aim)) ||
        this.ballistics.sightline(origin, this.player.centre('heart', aim));
    }
    this.gun.sheltered = true;
    for (let i = 0; i < this.sees.length; i++) if (this.sees[i]) this.gun.sheltered = false;
  }

  private eyes(man: Gunman, out: THREE.Vector3): THREE.Vector3 {
    const { at } = man.post!;
    return out.set(man.expression.x, at.y + 1.5, at.z);
  }

  private poseMen(dt: number): void {
    const { head } = this.player;
    const { men } = this.posse;
    for (let i = 0; i < men.length; i++) {
      const man = men[i]!;
      if (man.state === 'away') continue;
      const model = this.models[i]!;
      const { at, fallYaw } = man.post!;
      const { fall } = man.expression;
      model.tilt = Math.atan2(at.y + 1.42 - (head.y - 0.35), Math.hypot(head.x - at.x, head.z - at.z));
      // Spun by the shot, so he drops along the floor he is on and not through a wall.
      if (fall > 0 && fall < 1) model.body.rotation.y += (fallYaw - model.body.rotation.y) * (1 - Math.exp(-6 * dt));
      if (man.state === 'sinking') model.stage.position.y = -POSSE.sink.depth * (1 - Math.max(0, man.timer) / POSSE.sink.time);
      model.update(man.expression, dt, head.x, head.z);
    }
    if (this.bootsAt && (this.boots -= dt) <= 0) {
      this.boots = 0.24;
      if (this.bootsAt.state === 'moving') this.context.audio.play('thudWood', this.bootsAt.post!.at, { gain: 2.4, rate: 0.7 });
      else this.bootsAt = null;
    }
  }

  private takePost(man: Gunman): void {
    const model = this.models[man.index]!;
    model.reset();
    // Never two alike on the street: four coats, five outfits.
    model.dress(OUTLAWS[(this.wave + man.index) % OUTLAWS.length]!.outfit);
    model.stage.position.y = 0;
    model.stage.visible = true;
    model.stand(man.post!.at, this.player.head, man.post!.raised ? galleryFloorAt : undefined);
    this.targets.add(model);
  }

  private showTell(man: Gunman): void {
    scratch.copy(man.post!.at).setY(man.post!.at.y + 1.2);
    this.context.audio.play('cock', scratch, POSSE.tellSound);
    if (man.flanking) this.context.audio.play('leather', scratch, { gain: 3, rate: 0.8 });
  }

  private warnFlank(man: Gunman): void {
    this.bootsAt = man;
    this.boots = 0;
    this.context.caption.set('ON YOUR FLANK', man.post!.at.x < 0 ? 'Boots on the saloon gallery, left' : 'Boots on the hotel gallery, right');
    this.clock = 0;
  }

  private manShoots(man: Gunman): void {
    const { audio, particles } = this.context;
    const { player, ballistics } = this;
    this.models[man.index]!.muzzle.getWorldPosition(origin);
    // The widest part he can see. If that is nothing, he shoots at the cover.
    let mark: PlayerZone = 'heart';
    for (const zone of MARKS) {
      if (!ballistics.sightline(origin, player.centre(zone, aim))) continue;
      mark = zone;
      break;
    }
    player.centre(mark, aim);
    const stray = (this.posse.plan.stray + (man.vitals.bleeding ? WOUNDS.aimPenalty.arm : 0)) * Math.sqrt(Math.random());
    const around = Math.random() * Math.PI * 2;
    // Across his line of fire, whichever side he is on.
    spray.set(origin.z - aim.z, 0, aim.x - origin.x).normalize();
    aim.addScaledVector(spray, Math.cos(around) * stray);
    aim.y += Math.sin(around) * stray;
    const flight = origin.distanceTo(aim) / REVOLVER.muzzleVelocity;
    aim.y += 0.5 * BALLISTICS.gravity * flight * flight;
    aim.sub(origin).normalize();
    ballistics.fire(origin, aim, REVOLVER.muzzleVelocity, player);
    particles.muzzle(origin, aim);
    audio.play('gunshot', origin, { gain: 3.2, echo: 0.5, rate: 0.86 + Math.random() * 0.1 });

    // Heard going past, if nothing solid takes it first.
    scratch.copy(aim).multiplyScalar(40);
    if (player.intersect(origin, scratch, passing)) return;
    scratch.copy(aim).multiplyScalar(aim.dot(spray.subVectors(player.head, origin))).add(origin);
    if (scratch.distanceTo(player.head) > NERVE.nearMissRange || !ballistics.sightline(origin, scratch)) return;
    audio.play('whizz', scratch, { gain: 1.3, delay: 0.04 });
    this.gun.nerve.startle();
  }

  private manDown(man: Gunman): void {
    const { score } = POSSE;
    const { at } = man.post!;
    this.context.audio.play('bodyFall', at, { gain: 3, delay: 0.55 });
    // He may outlive the player and still bleed out. The score is already filed.
    if (this.phase !== 'fight') return;
    const distance = Math.hypot(at.x - this.player.head.x, at.z - this.player.head.z);
    const speed = man.showing > 0 ? Math.max(0, 1 - man.showing / score.speedWithin) : 0;
    let points: number = man.vitals.blood === 0 ? score.bled : score.heart;
    if (this.headshot) {
      points = score.head;
      this.gun.spare += POSSE.brass.headshot;
    }
    this.score += Math.round(points + score.range * Math.min(1, distance / score.rangeAt) + score.speed * speed);
    this.stale = true;
  }

  /** Set while a head shot is being dealt out. */
  private headshot = false;

  private waveCleared(): void {
    const { context, gun } = this;
    this.score += POSSE.score.wave * this.wave;
    gun.spare += POSSE.brass.wave;
    this.vitals.staunch();
    gun.wounded = false;
    context.input.pace = 1;
    context.audio.play('bell', context.stage.bell, { gain: 4, echo: 0.12 });
    this.file();
    this.enterPhase('breather');
  }

  private file(): void {
    const { records } = this.context;
    // A wave counts once it is beaten.
    const beaten = this.phase === 'fight' && this.posse.left > 0 ? this.wave - 1 : this.wave;
    if (beaten > 0) records.submit('posse.wave', beaten);
    if (this.score > 0) records.submit('posse.score', this.score);
  }

  private freshStart(): void {
    const { input, stage } = this.context;
    this.wave = this.score = 0;
    this.bootsAt = null;
    this.posse.clear();
    this.ballistics.clear();
    this.vitals.reset();
    this.gun.reset();
    this.gun.spare = Infinity; // practice is free
    input.pace = 1;
    stage.daylight(1);
  }

  private enterPhase(phase: Phase): void {
    this.phase = phase;
    this.clock = 0;
    if (phase === 'idle') this.freshStart();
    this.context.input.targetFov = phase === 'idle' ? DESKTOP.fov.idle : (DESKTOP.fov.idle + DESKTOP.fov.duel) / 2;
    this.context.menu.primary = LABELS[phase];
    this.describe();
    this.chalk();
  }

  private describe(): void {
    const { caption } = this.context;
    const vr = this.source === 'xr';
    switch (this.phase) {
      case 'idle':
        caption.set('POSSE AMBUSH', vr ? 'Press B or Y to hold the street' : 'Press Enter to hold the street');
        break;
      case 'breather':
        if (this.wave === 0) caption.set('THEY ARE COMING', 'Stay low. Count your cartridges');
        else caption.set(`WAVE ${this.wave} DOWN`, `${POSSE.brass.wave} more cartridges. Load up`);
        break;
      case 'fight':
        caption.set(`WAVE ${this.wave}`, `${this.posse.plan.men === 1 ? 'One gun' : 'Watch the rails, the wagons and the alleys'}`);
        break;
      case 'over':
        caption.set(this.wave > 1 ? `YOU HELD ${this.wave - 1} ${this.wave === 2 ? 'WAVE' : 'WAVES'}` : 'THEY GOT YOU', `Score ${this.score}. ${vr ? 'B or Y' : 'Enter'} to try again`);
        break;
    }
  }

  /** Redraws the numbers when they have changed, but not on every cartridge of a fast reload. */
  private chalkUp(dt: number): void {
    this.untilChalk -= dt;
    if (this.phase === 'fight' && this.clock > 2.2) this.context.caption.set('');
    if (this.untilChalk > 0 || !(this.stale || this.gun.spare !== this.shownSpare)) return;
    this.chalk();
  }

  private chalk(): void {
    const { context, gun, wave, score } = this;
    this.stale = false;
    this.untilChalk = POSSE.chalk;
    this.shownSpare = gun.spare;
    const { records } = context;
    if (this.phase === 'idle') {
      context.menu.lines = [`Best wave ${records.count('posse.wave')}`, `Best score ${records.count('posse.score')}`];
      this.line = IDLE_HINT;
    } else {
      context.menu.lines = [`Wave ${wave}    Belt ${gun.spare}`, `Score ${score}    Best ${records.count('posse.score')}`];
      this.line = this.phase === 'over'
        ? `Wave <b>${wave}</b>, score <b>${score}</b>, best <b>${records.count('posse.score')}</b>. <b>Enter</b> tries again.`
        : `Wave <b>${wave}</b>  Belt <b>${gun.spare}</b>  Score <b>${score}</b>. <b>Space</b> ducks, <b>R</b> reloads.`;
    }
    context.refreshMenu();
  }

  private bleed(dt: number): void {
    const { audio, input, stage, particles } = this.context;
    const mine = this.vitals;
    if (this.phase === 'fight' && mine.bleeding) {
      const gone = mine.update(dt);
      stage.daylight(0.4 + 0.6 * mine.blood);
      this.sinceBeat += dt;
      if (this.sinceBeat > WOUNDS.heartbeat * (0.6 + 0.4 * mine.blood)) {
        this.sinceBeat = 0;
        audio.play('heartbeat', this.player.head, HEARTBEAT);
        input.pulse('off', 0.35, 40);
      }
      if (gone) this.playerFalls();
    }
    this.sinceDrip += dt;
    if (this.sinceDrip < 0.45) return;
    this.sinceDrip = 0;
    for (let i = 0; i < this.models.length; i++) {
      const man = this.posse.men[i]!;
      if (man.alive && man.vitals.bleeding) particles.dust(this.models[i]!.bellyPosition(scratch), spray.set(0, -1, 0), 0.22, 0.03, 0.02, 2);
    }
  }

  private playerFalls(): void {
    const { input, stage } = this.context;
    this.file();
    this.posse.standDown();
    stage.daylight(0.5);
    input.pace = 1;
    input.pulse('gun', 1, 350);
    input.pulse('off', 1, 350);
    this.enterPhase('over');
  }

  private playerHit(zone: HitZone, point: THREE.Vector3): void {
    const { audio, caption, input, particles } = this.context;
    if (this.phase !== 'fight') return;
    audio.play('thudBody', point, { gain: 1.4 });
    if (zone === 'head' || zone === 'heart') {
      this.playerFalls();
      return;
    }
    input.pulse('gun', 1, 160);
    input.pulse('off', 1, 160);
    const wound = zone === 'gut' ? 'gut' : zone === 'leg' ? 'leg' : 'arm';
    this.vitals.wound(WOUNDS.playerBleed[wound] * POSSE.bleed);
    if (wound === 'leg') input.pace = WOUNDS.limp;
    else this.gun.wounded = true;
    if (zone === 'gunHand') {
      this.gun.jolt();
      particles.sparks(point, spray.set(0, 0.5, -1).normalize(), 10);
      audio.play('ricochet', point, { gain: 1.6 });
    }
    caption.set('YOU ARE HIT', 'Clear the wave before you bleed out');
    this.clock = 0;
  }

  private onTargetHit(target: Target, zone: HitZone, point: THREE.Vector3, direction: THREE.Vector3): void {
    if (target.name === 'player') {
      this.playerHit(zone, point);
      return;
    }
    const { audio, particles } = this.context;
    const model = this.targets.struck as OutlawModel;
    const man = this.posse.men[this.models.indexOf(model)]!;
    spray.copy(direction).negate();
    if (zone === 'hat') model.shootHat(direction);
    particles.dust(point, spray, 0.5, 0.36, 0.24, 8);
    audio.play('thudBody', point, zone === 'hat' ? { gain: 1.2, rate: 1.7 } : { gain: 2.4 });
    this.headshot = zone === 'head';
    if (this.posse.hit(man, zone) === 'fatal' && zone === 'head') model.shootHat(direction);
    this.headshot = false;
  }

  private onSurfaceHit(kind: SurfaceKind, point: THREE.Vector3, normal: THREE.Vector3): void {
    const { audio, particles } = this.context;
    const [r, g, b] = DUST[kind];
    // Cover close by throws splinters in the player's face.
    const near = kind === 'wood' && point.distanceTo(this.player.head) < 2;
    particles.dust(point, normal, r, g, b, near ? 26 : 11);
    if (near) particles.dust(point, spray.set(0, 1, 0), 0.8, 0.62, 0.4, 12);
    if (Math.random() < BALLISTICS.ricochetChance[kind]) {
      particles.sparks(point, normal);
      audio.play('ricochet', point, { gain: 2.2, rate: 0.85 + Math.random() * 0.35, echo: 0.25 });
    }
    audio.play(kind === 'wood' ? 'thudWood' : 'thudDirt', point, { gain: near ? 3.2 : 2 });
  }
}
