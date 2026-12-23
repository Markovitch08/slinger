import { NERVE } from '../config.ts';

/**
 * How steady the gun arm is. Calm breathing barely moves the front blade; keeping the gun
 * raised too long brings on a tremor, which passes once it is lowered or behind cover.
 */
export class Nerve {
  /** Sway to apply to the barrel this frame, in radians. */
  pitch = 0;
  yaw = 0;
  /** 0 calm .. 1 arm shaking from being held up. */
  fatigue = 0;
  /** Fright from near misses, fading by itself. */
  private fright = 0;
  private held = 0;
  private clock = 0;

  reset(): void {
    this.fatigue = this.fright = this.held = this.pitch = this.yaw = 0;
  }

  startle(): void {
    this.fright = Math.min(1, this.fright + NERVE.nearMissStress);
  }

  /** `raised`: the gun is up and on aim. `sheltered`: solid cover between the two men. */
  update(dt: number, raised: boolean, sheltered: boolean, wounded: boolean): void {
    this.clock += dt;
    const limit = NERVE.steadyTime + NERVE.buildTime;
    if (raised && !sheltered) this.held = Math.min(limit, this.held + dt);
    else this.held = Math.max(0, this.held - (limit / NERVE.recoverTime) * dt);
    const k = Math.max(0, this.held - NERVE.steadyTime) / NERVE.buildTime;
    this.fatigue = k * k * (3 - 2 * k);
    this.fright = Math.max(0, this.fright - NERVE.stressDecay * dt);

    const t = this.clock;
    const breath = (t * Math.PI * 2) / NERVE.breathPeriod;
    const shake = NERVE.tremor * Math.min(1, this.fatigue + this.fright + (wounded ? NERVE.woundStress : 0));
    // Two fast, unrelated frequencies per axis read as muscle, not as a pattern.
    this.pitch = Math.sin(breath) * NERVE.breathSway + shake * (Math.sin(t * 47) * 0.6 + Math.sin(t * 71 + 1.3) * 0.4);
    this.yaw =
      Math.sin(breath * 0.5 + 0.8) * NERVE.breathSway * 0.6 +
      shake * (Math.sin(t * 41 + 2.1) * 0.6 + Math.sin(t * 67) * 0.4);
  }
}
