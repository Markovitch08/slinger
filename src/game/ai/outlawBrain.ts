import { OUTLAW, REVOLVER, WOUNDS } from '../config.ts';
import type { Archetype, PlayerZone, TellKind } from '../config.ts';
import type { HitZone } from '../ballistics.ts';
import { Vitals } from '../vitals.ts';

type State = 'waiting' | 'counting' | 'reacting' | 'drawing' | 'fighting' | 'disarmed' | 'down' | 'victorious';
type Wound = keyof typeof WOUNDS.bleed;
export type HitResult = 'graze' | 'wound' | 'disarm' | 'fatal';

/** What he can see of the player. Kept up to date by the duel. */
export interface Senses {
  readonly visible: Record<PlayerZone, boolean>;
  /** Metres per second. */
  playerSpeed: number;
}

/** Everything OutlawModel needs to pose him, each 0..1 unless noted. */
export interface OutlawExpression {
  breath: number;
  shoulder: number;
  /** Finger curl added right now, in radians. */
  twitch: number;
  bow: number;
  rock: number;
  grab: number;
  aim: number;
  /** Shoots from the hip. */
  hip: boolean;
  flinch: number;
  kneel: number;
  duck: number;
  /** Off hand pressed to a belly wound. */
  clutch: number;
  surrender: number;
  /** 0 standing .. 1 flat on his back. */
  fall: number;
  gun: 'holster' | 'hand' | 'loose';
  recoil: number;
  /** Position across the street, in metres, and how fast he is moving along it. */
  x: number;
  stride: number;
}

const ANY_ZONE: readonly PlayerZone[] = ['heart', 'gut', 'head', 'leg', 'gunHand'];

function smooth(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

function approach(value: number, goal: number, rate: number, dt: number): number {
  return value + (goal - value) * (1 - Math.exp(-rate * dt));
}

/**
 * Decides what the outlaw does and when; OutlawModel turns the result into a pose.
 *
 * Who he is comes entirely from an Archetype. Real tells start on a schedule and hold until
 * the bell; feints use the same movements but let go again. Once the shooting starts he picks
 * a zone he can see, steadies on it and fires. Each shot is a real bullet that strays from its
 * mark by his current aim error: nothing here ever decides that a shot hits.
 */
export class OutlawBrain {
  readonly expression: OutlawExpression = {
    breath: 0, shoulder: 0, twitch: 0, bow: 0, rock: 0, grab: 0, aim: 0, hip: false, flinch: 0, kneel: 0,
    duck: 0, clutch: 0, surrender: 0, fall: 0, gun: 'holster', recoil: 0, x: 0, stride: 0,
  };
  readonly vitals = new Vitals();
  onTell: (tell: TellKind) => void = () => {};
  /** His hammer comes back: a shot follows OUTLAW.cockLead later. */
  onCock: () => void = () => {};
  /** Fires at a zone, straying up to `error` metres from its centre. */
  onShoot: (zone: PlayerZone, error: number) => void = () => {};
  /** He has bled out. */
  onCollapse: () => void = () => {};
  private rival: Archetype;
  /** Multiplies his delays; below 1 he is quicker. */
  private haste = 1;
  private state: State = 'waiting';
  private timer = 0;
  private clock = 0;
  private readonly feintAt: number[] = [];
  private readonly feintKind: TellKind[] = [];
  private readonly showing: Record<TellKind, boolean> = { breath: false, twitch: false, shoulder: false, bow: false, rock: false };
  private readonly wanted: Record<TellKind, boolean> = { breath: false, twitch: false, shoulder: false, bow: false, rock: false };

  private stagger = 0;
  private aimPenalty = 0;
  private lame = false;
  private gutshot = false;
  /** Time spent steadying on the target since he last lost it. */
  private steadied = 0;
  private nextShot = 0;
  private burstLeft = 0;
  private rounds: number = REVOLVER.chambers;
  private shots = 0;
  private reloading = 0;
  private hiding = 0;
  private blocked = 0;
  private goalX = 0;
  private readonly random: () => number;

  constructor(rival: Archetype, random: () => number = Math.random) {
    this.rival = rival;
    this.random = random;
  }

  /** Takes effect from the next reset. */
  become(rival: Archetype, haste: number): void {
    this.rival = rival;
    this.haste = haste;
    this.expression.hip = rival.stance === 'hip';
  }

  private delay(seconds: number): number {
    return seconds * this.haste * (1 + (this.random() * 2 - 1) * OUTLAW.jitter);
  }

  /** Radius in metres that his next shot can stray from its mark, before the player moves. */
  get aimError(): number {
    const { start, best, settle } = this.rival.aim;
    return best + (start - best) * Math.exp(-settle * this.steadied) + this.aimPenalty;
  }

  reset(): void {
    this.state = 'waiting';
    this.vitals.reset();
    this.stagger = this.aimPenalty = this.steadied = this.shots = 0;
    this.reloading = this.hiding = this.blocked = this.goalX = 0;
    this.rounds = REVOLVER.chambers;
    this.burstLeft = this.rival.burst;
    this.lame = this.gutshot = false;
    const e = this.expression;
    e.fall = e.kneel = e.clutch = e.surrender = e.duck = e.x = e.stride = 0;
    e.gun = 'holster';
  }

  /** The count has begun; the bell rings `cueIn` seconds from now. */
  beginCount(cueIn: number): void {
    this.state = 'counting';
    this.timer = cueIn;
    this.feintAt.length = this.feintKind.length = 0;
    const { feints, maxFeints, tells } = this.rival;
    // Feints go between the start of the count and his first honest tell, evenly shared out.
    let latest = 0;
    for (const tell of tells) latest = Math.max(latest, tell.at);
    const first = cueIn - 0.5;
    const room = first - (latest + OUTLAW.feintTime + 0.25);
    const count = Math.min(maxFeints, Math.floor(room / 0.8), Math.round(this.random() * maxFeints + 0.4));
    for (let i = 0; i < count; i++) {
      this.feintAt.push(first - (room * (i + this.random() * 0.6)) / count);
      this.feintKind.push(feints[Math.floor(this.random() * feints.length)]!);
    }
  }

  /** The count was called off. */
  relax(): void {
    if (this.state === 'counting') this.state = 'waiting';
  }

  bell(): void {
    this.state = 'reacting';
    this.timer = this.delay(this.rival.reaction);
  }

  win(): void {
    if (this.state !== 'down' && this.state !== 'disarmed') this.state = 'victorious';
    this.timer = 1.1;
  }

  /** A shot during practice: he only jerks. */
  startle(): void {
    this.stagger = WOUNDS.staggerTime.hat;
  }

  hit(zone: HitZone): HitResult {
    if (zone === 'head' || zone === 'heart') {
      this.fall();
      return 'fatal';
    }
    if (zone === 'hat') {
      this.shake(WOUNDS.staggerTime.hat);
      return 'graze';
    }
    if (zone === 'gunHand' && this.expression.gun === 'hand') {
      this.state = 'disarmed';
      this.stagger = WOUNDS.staggerTime.arm;
      this.expression.gun = 'loose';
      return 'disarm';
    }
    const wound: Wound = zone === 'gut' ? 'gut' : zone === 'leg' ? 'leg' : 'arm';
    this.vitals.wound(WOUNDS.bleed[wound]);
    this.aimPenalty += WOUNDS.aimPenalty[wound];
    if (wound === 'leg') {
      this.lame = true;
      this.goalX = this.expression.x;
    }
    if (wound === 'gut') this.gutshot = true;
    this.shake(WOUNDS.staggerTime[wound]);
    return 'wound';
  }

  /** Where one shot decides: he drops, or throws up his hands if it only took his hat or his gun. */
  hitOnce(zone: HitZone): 'fatal' | 'disarm' | 'yield' {
    if (zone !== 'hat' && zone !== 'gunHand') {
      this.fall();
      return 'fatal';
    }
    this.state = 'disarmed';
    this.stagger = WOUNDS.staggerTime.arm;
    if (this.expression.gun !== 'hand') return 'yield';
    this.expression.gun = 'loose';
    return zone === 'hat' ? 'yield' : 'disarm';
  }

  private shake(seconds: number): void {
    this.stagger = Math.max(this.stagger, seconds);
    this.steadied = 0;
    this.burstLeft = this.rival.burst;
    this.nextShot = Math.max(this.nextShot, OUTLAW.reacquire);
  }

  private fall(): void {
    this.state = 'down';
    this.timer = 0;
  }

  update(dt: number, senses: Senses): void {
    const e = this.expression;
    const { wanted } = this;
    this.clock += dt;
    this.stagger = Math.max(0, this.stagger - dt);
    const staggered = this.stagger > 0;
    wanted.breath = wanted.twitch = wanted.shoulder = wanted.bow = wanted.rock = false;
    let grab = 0;
    let aim = 0;
    let duck = 0;
    let stride = 0;

    switch (this.state) {
      case 'waiting':
        break;
      case 'counting':
        this.timer -= dt;
        this.showTells();
        break;
      case 'reacting':
        this.showTells();
        if (!staggered) this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'drawing';
          this.timer = this.rival.draw * this.haste;
        }
        break;
      case 'drawing':
        // First half: hand to the butt. Second half: clear leather and swing up.
        if (!staggered) this.timer -= dt;
        grab = 1;
        if (this.timer < this.rival.draw * this.haste * 0.55) {
          e.gun = 'hand';
          aim = 1;
        }
        if (this.timer <= 0) {
          this.state = 'fighting';
          this.nextShot = this.delay(this.rival.firstAim);
        }
        break;
      case 'fighting':
        grab = 1;
        aim = 1;
        if (staggered) {
          aim = 0.45;
          break;
        }
        stride = this.walk(dt);
        if (this.reloading > 0) {
          this.reloading -= dt;
          aim = 0;
          duck = this.rival.usesCover && stride === 0 ? 1 : 0;
          if (this.reloading <= 0) this.rounds = REVOLVER.chambers;
        } else if (stride !== 0) aim = 0.8;
        else if (this.hiding > 0) {
          this.hiding -= dt;
          aim = 0;
          duck = 1;
          if (this.hiding <= 0) this.nextShot = this.delay(this.rival.firstAim);
        } else this.fight(dt, senses);
        break;
      case 'disarmed':
        break;
      case 'victorious':
        // Holds the aim a moment, then lets the gun hang.
        this.timer -= dt;
        grab = e.gun === 'hand' ? 0.7 : 0;
        aim = this.timer > 0 && e.gun === 'hand' ? 1 : 0;
        break;
      case 'down':
        this.timer += dt;
        e.fall = smooth(this.timer / OUTLAW.fallTime);
        grab = aim = Math.max(0, 1 - this.timer * 5) * (e.gun === 'hand' ? 1 : 0);
        break;
    }

    const standing = this.state !== 'down';
    if (standing && this.state !== 'disarmed' && this.state !== 'victorious' && this.vitals.update(dt)) {
      this.fall();
      this.onCollapse();
    }

    e.breath = approach(e.breath, wanted.breath ? 1 : 0, wanted.breath ? 4 : 7, dt);
    e.shoulder = approach(e.shoulder, wanted.shoulder ? 1 : 0, 13, dt);
    e.bow = approach(e.bow, wanted.bow ? 1 : 0, 6, dt);
    e.rock = approach(e.rock, wanted.rock ? 1 : 0, 6, dt);
    // A fast uneven flutter, big enough to catch at sixteen metres.
    const flutter = Math.sin(this.clock * 34) * 0.62 + Math.sin(this.clock * 21) * 0.38;
    e.twitch = approach(e.twitch, wanted.twitch ? flutter * 1.15 : 0, 40, dt);
    e.grab = approach(e.grab, grab, 24, dt);
    e.aim = approach(e.aim, aim, 15, dt);
    e.duck = approach(e.duck, duck, 10, dt);
    e.kneel = approach(e.kneel, standing && (this.lame || (this.gutshot && staggered)) ? 1 : 0, 11, dt);
    e.clutch = approach(e.clutch, standing && this.gutshot ? 1 : 0, 9, dt);
    e.surrender = approach(e.surrender, this.state === 'disarmed' && !staggered ? 1 : 0, 6, dt);
    e.flinch = approach(e.flinch, staggered && standing ? 1 : 0, 16, dt);
    e.recoil = approach(e.recoil, 0, 9, dt);
    e.stride = approach(e.stride, stride, 12, dt);
  }

  private showTells(): void {
    const { wanted, showing } = this;
    const counting = this.state === 'counting';
    for (const tell of this.rival.tells) if (!counting || this.timer < tell.at) wanted[tell.kind] = true;
    if (counting) {
      for (let i = 0; i < this.feintAt.length; i++) {
        const at = this.feintAt[i]!;
        if (this.timer < at && this.timer > at - OUTLAW.feintTime) wanted[this.feintKind[i]!] = true;
      }
    }
    for (const kind in wanted) {
      const tell = kind as TellKind;
      if (wanted[tell] && !showing[tell]) this.onTell(tell);
      showing[tell] = wanted[tell];
    }
  }

  /** Sidesteps towards goalX. Returns the signed speed. */
  private walk(dt: number): number {
    const e = this.expression;
    const gap = this.goalX - e.x;
    if (this.lame || Math.abs(gap) < 0.01) return 0;
    const step = Math.sign(gap) * Math.min(Math.abs(gap), OUTLAW.strafeSpeed * dt);
    e.x += step;
    return step / dt;
  }

  private fight(dt: number, senses: Senses): void {
    const { rival } = this;
    let mark: PlayerZone | null = null;
    for (let i = 0; i < rival.prefers.length && !mark; i++) {
      const zone = rival.prefers[(this.shots + i) % rival.prefers.length]!;
      if (senses.visible[zone]) mark = zone;
    }
    for (let i = 0; i < ANY_ZONE.length && !mark; i++) if (senses.visible[ANY_ZONE[i]!]) mark = ANY_ZONE[i]!;

    if (mark) {
      if (this.blocked > 0.1) {
        // The player has just come out of cover: he has to find them again.
        this.nextShot = Math.max(this.nextShot, OUTLAW.reacquire * this.haste);
        this.steadied *= 0.5;
      }
      this.blocked = 0;
      this.steadied += dt;
    } else {
      this.blocked += dt;
      if (this.blocked < OUTLAW.patience) return;
      mark = rival.prefers[0]!; // out of patience: put one into the cover
    }

    const before = this.nextShot;
    this.nextShot -= dt;
    if (before > OUTLAW.cockLead && this.nextShot <= OUTLAW.cockLead) this.onCock();
    if (this.nextShot > 0) return;

    const pinned = this.blocked > 0;
    this.shots++;
    this.rounds--;
    this.burstLeft--;
    this.expression.recoil = 1;
    this.onShoot(mark, this.aimError + senses.playerSpeed * OUTLAW.movingTarget);
    this.steadied *= OUTLAW.burstSettle;
    this.nextShot = this.burstLeft > 0 ? this.delay(rival.burstGap) : this.delay(rival.pause);
    if (this.burstLeft <= 0) {
      this.burstLeft = rival.burst;
      if (rival.usesCover) {
        this.goalX = OUTLAW.cover.x;
        this.hiding = OUTLAW.cover.dwell;
      }
    }
    if (pinned) {
      this.blocked = 0;
      // Shift his ground, so he isn't where the player last saw him when they pop up.
      if (!rival.usesCover) this.goalX = this.goalX === 0 ? -OUTLAW.cover.x : 0;
    }
    if (this.rounds <= 0) {
      this.reloading = OUTLAW.reloadTime;
      this.nextShot = this.delay(rival.firstAim);
    }
  }
}
