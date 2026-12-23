import { DUEL, OUTLAW } from '../config.ts';
import type { OutlawExpression } from './outlawModel.ts';

type State = 'waiting' | 'counting' | 'reacting' | 'drawing' | 'aiming' | 'down' | 'victorious';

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
 * His tells run on a clock hidden from the player: a held breath, then twitching
 * fingers, then the gun shoulder drops just before the bell. Now and then the fingers
 * twitch early to bait a false start, but never with the breath, so a careful eye can
 * tell the difference.
 */
export class OutlawBrain {
  readonly expression: OutlawExpression = {
    breath: 0, shoulder: 0, twitch: 0, grab: 0, aim: 0, flinch: 0, fall: 0, gunInHand: false, recoil: 0,
  };
  /** The player's consecutive wins, which sharpen him. */
  streak = 0;
  /** Called when his hammer falls, with the chance that this shot is on target. */
  onShoot: (accuracy: number) => void = () => {};
  onTell: (tell: 'breath' | 'shoulder') => void = () => {};
  private state: State = 'waiting';
  private timer = 0;
  private clock = 0;
  private bluffAt = -1;
  private wounds = 0;
  private flinching = 0;
  private shots = 0;
  private toldBreath = false;
  private toldShoulder = false;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  private between(min: number, max: number): number {
    return min + this.random() * (max - min);
  }

  private get level(): number {
    return Math.min(this.streak, OUTLAW.maxStreakScaling);
  }

  reset(): void {
    this.state = 'waiting';
    this.wounds = this.flinching = this.shots = 0;
    this.expression.fall = 0;
    this.expression.gunInHand = false;
    this.toldBreath = this.toldShoulder = false;
  }

  /** The count has begun; the bell rings `cueIn` seconds from now. */
  beginCount(cueIn: number): void {
    this.state = 'counting';
    this.timer = cueIn;
    this.toldBreath = this.toldShoulder = false;
    const room = cueIn - OUTLAW.tells.breath - 0.6;
    this.bluffAt =
      room > 0.4 && this.random() < OUTLAW.bluffChance ? cueIn - this.between(0.3, room) : -1;
  }

  /** The count was called off. */
  relax(): void {
    if (this.state === 'counting') this.state = 'waiting';
  }

  bell(): void {
    this.state = 'reacting';
    this.timer = this.between(OUTLAW.reactionMin, OUTLAW.reactionMax) - this.level * OUTLAW.reactionPerWin;
  }

  win(): void {
    if (this.state !== 'down') this.state = 'victorious';
    this.timer = 1.1;
  }

  /** Returns true if this hit puts him out of the fight. */
  hit(zone: 'head' | 'hat' | 'torso' | 'gunHand' | 'limb'): boolean {
    this.flinching = OUTLAW.flinchTime;
    if (zone === 'limb') this.wounds++;
    const finished = zone === 'head' || zone === 'torso' || zone === 'gunHand' || this.wounds >= OUTLAW.woundsToFall;
    if (finished) {
      this.state = 'down';
      this.timer = 0;
    }
    return finished;
  }

  update(dt: number): void {
    const e = this.expression;
    this.clock += dt;
    this.flinching = Math.max(0, this.flinching - dt);
    let breath = 0;
    let shoulder = 0;
    let twitch = 0;
    let grab = 0;
    let aim = 0;

    switch (this.state) {
      case 'waiting':
        break;
      case 'counting': {
        this.timer -= dt;
        const { tells } = OUTLAW;
        const bluffing = this.bluffAt > 0 && this.timer < this.bluffAt && this.timer > this.bluffAt - 0.32;
        if (this.timer < tells.breath) {
          breath = 1;
          if (!this.toldBreath) {
            this.toldBreath = true;
            this.onTell('breath');
          }
        }
        if (this.timer < tells.twitch || bluffing) twitch = 1;
        if (this.timer < tells.shoulder) {
          shoulder = 1;
          if (!this.toldShoulder) {
            this.toldShoulder = true;
            this.onTell('shoulder');
          }
        }
        break;
      }
      case 'reacting':
        breath = shoulder = 1;
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'drawing';
          this.timer = OUTLAW.drawTime;
        }
        break;
      case 'drawing':
        // First half: hand to the butt. Second half: clear leather and swing up.
        if (this.flinching === 0) this.timer -= dt;
        grab = 1;
        shoulder = 0.5;
        if (this.timer < OUTLAW.drawTime * 0.55) {
          e.gunInHand = true;
          aim = 1;
        }
        if (this.timer <= 0) {
          this.state = 'aiming';
          this.timer = OUTLAW.aimTime;
        }
        break;
      case 'aiming':
        grab = 1;
        aim = 1;
        if (this.flinching === 0) this.timer -= dt;
        if (this.timer <= 0) {
          const base = this.shots === 0 ? OUTLAW.firstShotAccuracy : OUTLAW.laterShotAccuracy;
          this.shots++;
          this.timer = this.shots < 6 ? this.between(OUTLAW.refireMin, OUTLAW.refireMax) : DUEL.timeLimit;
          e.recoil = 1;
          this.onShoot(Math.min(0.92, base + this.level * OUTLAW.accuracyPerWin));
        }
        break;
      case 'victorious':
        // Holds the aim a moment, then lets the gun hang.
        this.timer -= dt;
        grab = e.gunInHand ? 0.7 : 0;
        aim = this.timer > 0 && e.gunInHand ? 1 : 0;
        break;
      case 'down':
        this.timer += dt;
        e.fall = smooth(this.timer / 0.95);
        breath = 0;
        grab = aim = Math.max(0, 1 - this.timer * 5) * (e.gunInHand ? 1 : 0);
        break;
    }

    e.breath = approach(e.breath, breath, breath > e.breath ? 4 : 7, dt);
    e.shoulder = approach(e.shoulder, shoulder, 13, dt);
    // A fast uneven flutter, big enough to catch at sixteen metres.
    const flutter = Math.sin(this.clock * 34) * 0.62 + Math.sin(this.clock * 21) * 0.38;
    e.twitch = approach(e.twitch, twitch * flutter * 1.15, 40, dt);
    e.grab = approach(e.grab, grab, 24, dt);
    e.aim = approach(e.aim, aim, 15, dt);
    e.flinch = approach(e.flinch, this.flinching > 0 && this.state !== 'down' ? 1 : 0, 16, dt);
    e.recoil = approach(e.recoil, 0, 9, dt);
  }
}
