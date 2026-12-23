import * as THREE from 'three';
import { DESKTOP, DUEL, HOLSTER, PLAYER, REVOLVER } from '../game/config.ts';
import type { Collider } from '../world/colliders.ts';
import type { GunHand } from './settings.ts';
import { DesktopInput } from './desktopInput.ts';
import { XrInput } from './xrInput.ts';

export interface HandPose {
  tracked: boolean;
  /** Holds the last known pose while tracking is lost. */
  readonly position: THREE.Vector3;
  /** -z runs down the barrel / pointing ray. */
  readonly quaternion: THREE.Quaternion;
}

/**
 * One frame of player intent. Desktop and XR both fill in this same structure, and
 * the game reads nothing else, so it never needs to know which device is in use.
 * A single instance is reused forever. All poses are in world space.
 */
export interface InputFrame {
  source: 'desktop' | 'xr';
  /** False while a desktop player hasn't captured the mouse (menus, alt-tab). */
  engaged: boolean;
  /** Strafe and forward, -1..1. */
  moveX: number;
  moveZ: number;
  /** -1 (left) .. 1 (right). XR players lean for real, so this stays 0. */
  lean: number;
  /** Desktop duck. XR players crouch for real, so this stays false. */
  crouch: boolean;
  /** Ground under the hips. Stays put when the player leans. */
  readonly feet: THREE.Vector3;
  readonly headPosition: THREE.Vector3;
  readonly headForward: THREE.Vector3;
  readonly gunHand: HandPose;
  readonly offHand: HandPose;
  /** Where the holstered gun hangs on the player's hip. */
  readonly holster: HandPose;
  /** The cartridge pouch on the belt. */
  readonly pouch: HandPose;
  readonly pointerOrigin: THREE.Vector3;
  readonly pointerDirection: THREE.Vector3;
  /** The gun hand is resting on the holster. */
  handAtHolster: boolean;
  /** The gun hand is closed around whatever it is touching. */
  grip: boolean;
  /** 0 = at the hip, 1 = fully presented. Always 1 in XR, where the hand is real. */
  presented: number;
  /** Edge-triggered: true for one frame per press. */
  trigger: boolean;
  cock: boolean;
  confirm: boolean;
  /** Opens or shuts the loading gate, or runs the Quick Reload assist. */
  reload: boolean;
  /** Desktop stand-ins for the off hand: work the ejector rod, thumb in a cartridge. */
  eject: boolean;
  load: boolean;
  /** Level: held down. */
  triggerHeld: boolean;
  /** Desktop: fanning the hammer. XR fans by swiping the off hand. */
  fan: boolean;
  /** XR: the off hand is closed on something. */
  offGrip: boolean;
}

/** What the player can bump into and stand on. */
export interface Terrain {
  readonly colliders: readonly Collider[];
  readonly bounds?: { readonly x: number; readonly zMin: number; readonly zMax: number };
  floorAt(x: number, z: number): number;
}

function handPose(): HandPose {
  return { tracked: false, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
}

export function createInputFrame(): InputFrame {
  return {
    source: 'desktop',
    engaged: false,
    moveX: 0,
    moveZ: 0,
    lean: 0,
    crouch: false,
    feet: new THREE.Vector3(),
    headPosition: new THREE.Vector3(),
    headForward: new THREE.Vector3(0, 0, -1),
    gunHand: handPose(),
    offHand: handPose(),
    holster: handPose(),
    pouch: handPose(),
    pointerOrigin: new THREE.Vector3(),
    pointerDirection: new THREE.Vector3(0, 0, -1),
    handAtHolster: false,
    grip: false,
    presented: 1,
    trigger: false,
    cock: false,
    confirm: false,
    reload: false,
    eject: false,
    load: false,
    triggerHeld: false,
    fan: false,
    offGrip: false,
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const move = new THREE.Vector3();
const viewPosition = new THREE.Vector3();
const viewQuaternion = new THREE.Quaternion();
const aimPoint = new THREE.Vector3();
const lookMatrix = new THREE.Matrix4();
const cameraQuaternion = new THREE.Quaternion();
const cameraUp = new THREE.Vector3();

/** Limits a step so walking can't leave [lo, hi], without yanking back someone already outside. */
function limitStep(at: number, step: number, lo: number, hi: number): number {
  return step > 0 ? Math.min(step, Math.max(0, hi - at)) : Math.max(step, Math.min(0, lo - at));
}

/** Owns the player rig, polls the active device and produces the InputFrame. */
export class InputManager {
  readonly frame = createInputFrame();
  readonly rig = new THREE.Group();
  gunHand: GunHand;
  /** Desktop field of view target; the duel narrows it to bring the outlaw closer. */
  targetFov: number = DESKTOP.fov.idle;
  /** Share of normal walking speed, e.g. after a leg wound. */
  pace = 1;
  terrain: Terrain = { colliders: [], floorAt: () => 0 };
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly desktop: DesktopInput;
  private readonly xr: XrInput;
  private bodyYaw = 0;
  private lean = 0;
  private crouch = 0;
  private presented = 0;
  private recentre = false;

  constructor(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, gunHand: GunHand) {
    this.renderer = renderer;
    this.camera = camera;
    this.gunHand = gunHand;
    this.desktop = new DesktopInput(renderer.domElement);
    this.xr = new XrInput(renderer, this.rig);
    this.rig.name = 'player';
    this.rig.add(camera);
    camera.position.set(0, PLAYER.eyeHeight, 0);

    renderer.xr.addEventListener('sessionstart', () => {
      this.recentre = true;
      this.desktop.release();
      renderer.xr.getReferenceSpace()?.addEventListener('reset', () => (this.recentre = true));
    });
    renderer.xr.addEventListener('sessionend', () => {
      this.rig.position.set(0, 0, 0);
      this.rig.rotation.set(0, 0, 0);
      camera.position.set(0, PLAYER.eyeHeight, 0);
      camera.scale.set(1, 1, 1);
    });
  }

  /** Puts the player back on the mark, facing down the street, at a normal walk. */
  toMark(): void {
    this.pace = 1;
    this.targetFov = DESKTOP.fov.idle;
    if (this.renderer.xr.isPresenting) this.recentre = true;
    else {
      this.rig.position.set(0, this.terrain.floorAt(0, 0), 0);
      this.desktop.yaw = this.desktop.pitch = 0;
    }
  }

  /** Buzzes the controller; a no-op on desktop. */
  pulse(hand: 'gun' | 'off', strength: number, milliseconds: number): void {
    const right = (this.gunHand === 'right') === (hand === 'gun');
    this.xr.pulse(right ? 'right' : 'left', strength, milliseconds);
  }

  update(dt: number): InputFrame {
    const frame = this.frame;
    frame.trigger = frame.cock = frame.confirm = frame.reload = frame.eject = frame.load = false;
    if (this.renderer.xr.isPresenting) this.updateXr(dt);
    else this.updateDesktop(dt);
    return frame;
  }

  private updateXr(dt: number): void {
    const { frame, camera, rig } = this;
    frame.source = 'xr';
    // The Quest menu blurs the session; treat that like alt-tabbing away.
    frame.engaged = this.renderer.xr.getSession()?.visibilityState === 'visible';
    frame.presented = 1;
    frame.lean = 0;
    frame.crouch = frame.fan = false;
    // Pull this frame's headset pose now; three would otherwise only do it at render time.
    this.renderer.xr.updateCamera(camera);
    if (this.recentre && camera.position.y > 0.2) {
      this.recentre = false;
      // Whatever way the player faces in their room becomes "down the street".
      euler.setFromQuaternion(camera.quaternion);
      rig.rotation.set(0, -euler.y, 0);
      rig.position.set(camera.position.x, 0, camera.position.z).applyAxisAngle(UP, -euler.y).negate();
      this.bodyYaw = 0;
      frame.feet.set(0, 0, 0);
    }
    this.xr.poll(frame, this.gunHand);
    this.walk(dt);
    rig.updateMatrixWorld(true);
    this.xr.readPoses(frame, this.gunHand);
    this.updateHeadAndHolster(dt);
    // The hips drift after the head, so a quick lean leaves them behind.
    const follow = 1 - Math.exp(-2.5 * dt);
    frame.feet.x += (frame.headPosition.x - frame.feet.x) * follow;
    frame.feet.z += (frame.headPosition.z - frame.feet.z) * follow;
    frame.feet.y = rig.position.y;

    // Headset cameras can lose sight of a hand at the hip. Keep the last answer
    // through a dropout, so it neither drops the gun nor calls off the count.
    if (frame.gunHand.tracked) {
      const distance = frame.gunHand.position.distanceTo(frame.holster.position);
      frame.handAtHolster = distance < (frame.handAtHolster ? HOLSTER.exitRadius : HOLSTER.enterRadius);
    }
    frame.pointerOrigin.copy(frame.gunHand.position);
    frame.pointerDirection.set(0, 0, -1).applyQuaternion(frame.gunHand.quaternion);
  }

  private updateDesktop(dt: number): void {
    const { frame, camera, rig, desktop } = this;
    frame.source = 'desktop';
    desktop.poll(frame);
    this.lean += (frame.lean - this.lean) * (1 - Math.exp(-10 * dt));
    this.crouch += ((frame.crouch ? 1 : 0) - this.crouch) * (1 - Math.exp(-PLAYER.crouchRate * dt));
    camera.rotation.set(desktop.pitch, desktop.yaw, -this.lean * 0.12, 'YXZ');
    camera.position.set(
      Math.cos(desktop.yaw) * this.lean * PLAYER.leanOffset,
      THREE.MathUtils.lerp(PLAYER.eyeHeight, PLAYER.crouchHeight, this.crouch) - Math.abs(this.lean) * 0.07,
      -Math.sin(desktop.yaw) * this.lean * PLAYER.leanOffset,
    );
    if (Math.abs(camera.fov - this.targetFov) > 0.05) {
      camera.fov += (this.targetFov - camera.fov) * (1 - Math.exp(-7 * dt));
      camera.updateProjectionMatrix();
    }
    this.walk(dt);
    frame.feet.copy(rig.position);
    rig.updateMatrixWorld(true);
    this.updateHeadAndHolster(dt);

    const goal = frame.handAtHolster ? 0 : 1;
    const step = dt / DESKTOP.drawTime;
    this.presented += THREE.MathUtils.clamp(goal - this.presented, -step, step);
    frame.presented = this.presented;

    camera.getWorldQuaternion(cameraQuaternion);
    const side = this.gunHand === 'right' ? 1 : -1;
    // Tuck the view model in as the view narrows, so the gun keeps its place on screen.
    const zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(27));
    viewPosition
      .set(0.135 * side * zoom, -0.185 * zoom, -0.5)
      .applyQuaternion(cameraQuaternion)
      .add(frame.headPosition);
    cameraUp.set(0, 1, 0).applyQuaternion(cameraQuaternion);
    // Converge on the crosshair at duelling distance.
    aimPoint
      .copy(frame.headForward)
      .multiplyScalar(DUEL.distance)
      .add(frame.headPosition)
      .addScaledVector(cameraUp, -REVOLVER.boreHeight);
    viewQuaternion.setFromRotationMatrix(lookMatrix.lookAt(viewPosition, aimPoint, cameraUp));

    const eased = this.presented * this.presented * (3 - 2 * this.presented);
    frame.gunHand.tracked = true;
    frame.gunHand.position.lerpVectors(frame.holster.position, viewPosition, eased);
    frame.gunHand.quaternion.slerpQuaternions(frame.holster.quaternion, viewQuaternion, eased);
    frame.offHand.tracked = false;
    frame.pointerOrigin.copy(frame.headPosition);
    frame.pointerDirection.copy(frame.headForward);
  }

  private walk(dt: number): void {
    const { frame, rig, camera } = this;
    // Step up onto the boardwalk smoothly; a hard jump in height is unpleasant in a headset.
    const floor = this.terrain.floorAt(frame.feet.x, frame.feet.z);
    rig.position.y += (floor - rig.position.y) * (1 - Math.exp(-9 * dt));
    if (frame.moveX === 0 && frame.moveZ === 0) return;
    camera.getWorldQuaternion(cameraQuaternion);
    euler.setFromQuaternion(cameraQuaternion);
    move.set(frame.moveX, 0, -frame.moveZ).clampLength(0, 1).applyAxisAngle(UP, euler.y);
    const slow = 1 - this.crouch * (1 - PLAYER.crouchSpeedFactor);
    move.multiplyScalar(PLAYER.walkSpeed * this.pace * slow * dt);
    const { x, zMin, zMax } = this.terrain.bounds ?? PLAYER.bounds;
    move.x = limitStep(frame.headPosition.x, move.x, -x, x);
    move.z = limitStep(frame.headPosition.z, move.z, zMin, zMax);
    this.slide(frame.feet, move, floor);
    rig.position.x += move.x;
    rig.position.z += move.z;
    frame.feet.x += move.x;
    frame.feet.z += move.z;
  }

  /** Shortens a step so the player slides around barrels and posts instead of through them. */
  private slide(at: THREE.Vector3, step: THREE.Vector3, floor: number): void {
    const { colliders } = this.terrain;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i]!;
      if (c.maxY < floor + 0.25 || c.minY > floor + 1.1) continue; // step over it, or walk under
      const x = at.x + step.x;
      const z = at.z + step.z;
      const box = c.shape === 'box';
      const dx = x - (box ? THREE.MathUtils.clamp(x, c.minX, c.maxX) : c.x);
      const dz = z - (box ? THREE.MathUtils.clamp(z, c.minZ, c.maxZ) : c.z);
      const reach = PLAYER.bodyRadius + (box ? 0 : c.radius);
      const distance = Math.hypot(dx, dz);
      if (distance >= reach || distance < 1e-4) continue;
      step.x += (dx / distance) * (reach - distance);
      step.z += (dz / distance) * (reach - distance);
    }
  }

  private updateHeadAndHolster(dt: number): void {
    const { frame, camera } = this;
    camera.getWorldPosition(frame.headPosition);
    camera.getWorldQuaternion(cameraQuaternion);
    frame.headForward.set(0, 0, -1).applyQuaternion(cameraQuaternion);
    euler.setFromQuaternion(cameraQuaternion);
    // The hips follow the head only once it turns well past the shoulders, so
    // glancing down at the holster doesn't drag the holster away.
    const difference = THREE.MathUtils.euclideanModulo(euler.y - this.bodyYaw + Math.PI, Math.PI * 2) - Math.PI;
    const excess = Math.max(0, Math.abs(difference) - 0.6) * Math.sign(difference);
    this.bodyYaw += excess * (1 - Math.exp(-8 * dt));

    const side = this.gunHand === 'right' ? 1 : -1;
    frame.holster.tracked = true;
    frame.holster.position
      .set(HOLSTER.offset.x * side, 0, HOLSTER.offset.z)
      .applyAxisAngle(UP, this.bodyYaw)
      .add(frame.headPosition);
    const ground = this.rig.position.y;
    const height = frame.headPosition.y - ground;
    frame.holster.position.y = ground + height * HOLSTER.heightFraction;
    frame.pouch.tracked = true;
    frame.pouch.position
      .set(HOLSTER.pouch.x * side, 0, HOLSTER.pouch.z)
      .applyAxisAngle(UP, this.bodyYaw)
      .add(frame.headPosition);
    frame.pouch.position.y = ground + height * HOLSTER.pouch.heightFraction;
    frame.pouch.quaternion.setFromAxisAngle(UP, this.bodyYaw);
    // Muzzle down, canted slightly back.
    euler.set(-1.4, this.bodyYaw, 0);
    frame.holster.quaternion.setFromEuler(euler);
  }

  /** Desktop: how many metres wide the aim dot's radius must be to look the same size at any distance. */
  aimDotRadius(distance: number): number {
    const { height } = this.renderer.domElement;
    const pixels = Math.max(DESKTOP.aimDot.pixels, height * DESKTOP.aimDot.height);
    return (pixels * 2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / height;
  }

  get mouse(): DesktopInput {
    return this.desktop;
  }
}
