import * as THREE from 'three';
import { XR } from '../game/config.ts';
import type { HandPose, InputFrame } from './input.ts';
import type { GunHand } from './settings.ts';

// xr-standard gamepad mapping.
const TRIGGER = 0;
const SQUEEZE = 1;
const LOWER_BUTTON = 4; // A / X
const UPPER_BUTTON = 5; // B / Y
const STICK_X = 2;
const STICK_Y = 3;
const STICK_DEADZONE = 0.18;

interface Hand {
  readonly ray: THREE.Object3D;
  readonly grip: THREE.Object3D;
  source: XRInputSource | null;
  trigger: boolean;
  squeeze: boolean;
  stickDown: boolean;
  upper: boolean;
  lower: boolean;
}

type Pulse = { pulse?: (strength: number, milliseconds: number) => Promise<unknown> };

/** Schmitt trigger: a half-pulled button doesn't chatter. */
function latch(was: boolean, value: number, on: number, off: number): boolean {
  return was ? value > off : value > on;
}

const gunPitch = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  THREE.MathUtils.degToRad(XR.gunPitchDeg),
);
const scratchScale = new THREE.Vector3();
const scratchPosition = new THREE.Vector3();

export class XrInput {
  private readonly hands: Hand[] = [];

  constructor(renderer: THREE.WebGLRenderer, rig: THREE.Object3D) {
    for (let i = 0; i < 2; i++) {
      const ray = renderer.xr.getController(i);
      const hand: Hand = {
        ray,
        grip: renderer.xr.getControllerGrip(i),
        source: null,
        trigger: false,
        squeeze: false,
        stickDown: false,
        upper: false,
        lower: false,
      };
      ray.addEventListener('connected', (event) => (hand.source = event.data));
      ray.addEventListener('disconnected', () => (hand.source = null));
      rig.add(hand.ray, hand.grip);
      this.hands.push(hand);
    }
  }

  private find(handedness: XRHandedness): Hand | null {
    for (const hand of this.hands) {
      if (hand.source?.gamepad && hand.source.handedness === handedness) return hand;
    }
    return null;
  }

  pulse(handedness: XRHandedness, strength: number, milliseconds: number): void {
    const gamepad = this.find(handedness)?.source?.gamepad as
      | (Gamepad & { hapticActuators?: readonly Pulse[] })
      | undefined;
    // Haptics are cosmetic: a rejected pulse on a sleeping controller is fine.
    gamepad?.hapticActuators?.[0]?.pulse?.(strength, milliseconds)?.catch(() => {});
  }

  poll(frame: InputFrame, gunHand: GunHand): void {
    const gun = this.find(gunHand);
    const off = this.find(gunHand === 'right' ? 'left' : 'right');
    frame.grip = false;
    frame.triggerHeld = frame.offGrip = false;
    frame.moveX = frame.moveZ = 0;

    const pad = gun?.source?.gamepad;
    if (gun && pad) {
      const trigger = latch(gun.trigger, pad.buttons[TRIGGER]?.value ?? 0, 0.6, 0.35);
      const stickDown = latch(gun.stickDown, pad.axes[STICK_Y] ?? 0, 0.65, 0.35);
      const upper = pad.buttons[UPPER_BUTTON]?.pressed ?? false;
      gun.squeeze = latch(gun.squeeze, pad.buttons[SQUEEZE]?.value ?? 0, 0.5, 0.25);
      frame.trigger = trigger && !gun.trigger;
      frame.cock = stickDown && !gun.stickDown;
      frame.confirm = upper && !gun.upper;
      const lower = pad.buttons[LOWER_BUTTON]?.pressed ?? false;
      frame.reload = lower && !gun.lower;
      gun.lower = lower;
      frame.triggerHeld = trigger;
      frame.grip = gun.squeeze;
      gun.trigger = trigger;
      gun.stickDown = stickDown;
      gun.upper = upper;
    }
    const offPad = off?.source?.gamepad;
    if (off && offPad) {
      // Trigger or grip: people pinch a cartridge with one and grab the rod with the other.
      const closed = Math.max(offPad.buttons[SQUEEZE]?.value ?? 0, offPad.buttons[TRIGGER]?.value ?? 0);
      off.squeeze = latch(off.squeeze, closed, 0.5, 0.25);
      frame.offGrip = off.squeeze;
      const x = offPad.axes[STICK_X] ?? 0;
      const y = offPad.axes[STICK_Y] ?? 0;
      if (Math.hypot(x, y) > STICK_DEADZONE) {
        frame.moveX = x;
        frame.moveZ = -y;
      }
    }
  }

  readPoses(frame: InputFrame, gunHand: GunHand): void {
    this.readPose(this.find(gunHand), frame.gunHand);
    if (frame.gunHand.tracked) frame.gunHand.quaternion.multiply(gunPitch);
    this.readPose(this.find(gunHand === 'right' ? 'left' : 'right'), frame.offHand);
  }

  /** Palm position from the grip space, barrel direction from the pointing ray. */
  private readPose(hand: Hand | null, out: HandPose): void {
    out.tracked = hand !== null && hand.ray.visible;
    if (!hand || !out.tracked) return;
    hand.ray.matrixWorld.decompose(out.position, out.quaternion, scratchScale);
    if (hand.grip.visible) out.position.copy(scratchPosition.setFromMatrixPosition(hand.grip.matrixWorld));
  }
}
