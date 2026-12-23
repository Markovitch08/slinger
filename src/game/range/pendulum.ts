import { RANGE } from '../config.ts';

const GRAVITY = 9.81;
/** Below this much energy it is as good as still. */
const REST = 1e-4;

/** A plate on two chains: it swings to and fro as a pendulum and twists about its own hang. */
export class Pendulum {
  /** Angle, speed, twist, twist speed. Packed so that stepping it boxes no numbers. */
  readonly state = new Float64Array(4);
  resting = true;
  private readonly pull: number;

  constructor(length: number) {
    this.pull = GRAVITY / length;
  }

  strike(speed: number, twistSpeed: number): void {
    const { state } = this;
    const { maxSpeed } = RANGE.swing;
    state[1] = Math.max(-maxSpeed, Math.min(maxSpeed, state[1]! + speed));
    state[3]! += twistSpeed;
    this.resting = false;
  }

  still(): void {
    this.state.fill(0);
    this.resting = true;
  }

  /** Per unit of moment of inertia: motion plus height, for the swing and the twist. */
  get energy(): number {
    const [angle, speed, twist, twistSpeed] = this.state as unknown as [number, number, number, number];
    return speed * speed / 2 + this.pull * (1 - Math.cos(angle))
      + twistSpeed * twistSpeed / 2 + RANGE.swing.twistStiffness * twist * twist / 2;
  }

  update(dt: number): void {
    if (this.resting) return;
    const s = this.state;
    const { damping, twistStiffness, twistDamping } = RANGE.swing;
    // Speed first, then angle: this order never gains energy.
    s[1] = (s[1]! - this.pull * Math.sin(s[0]!) * dt) * Math.exp(-damping * dt);
    s[0]! += s[1]! * dt;
    s[3] = (s[3]! - twistStiffness * s[2]! * dt) * Math.exp(-twistDamping * dt);
    s[2]! += s[3]! * dt;
    if (Math.abs(s[0]!) + Math.abs(s[1]!) + Math.abs(s[2]!) + Math.abs(s[3]!) < 0.03 && this.energy < REST) this.still();
  }
}
