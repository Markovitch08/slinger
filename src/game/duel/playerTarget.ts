import * as THREE from 'three';
import type { InputFrame } from '../../engine/input.ts';
import { segmentCapsule, segmentSphere } from '../ballistics.ts';
import type { HitZone, Target, TargetHit } from '../ballistics.ts';
import { BALLISTICS, PLAYER, PLAYER_BODY } from '../config.ts';
import type { PlayerZone } from '../config.ts';

export const PLAYER_ZONES: readonly PlayerZone[] = ['head', 'heart', 'gut', 'gunHand', 'leg'];

/** Distance below the eyes, and how far down the bend from head to hips that is. */
const depth = (below: number) => ({ below, share: Math.min(1, below / PLAYER_BODY.hipDepth) });
const DEPTHS = {
  heartTop: depth(PLAYER_BODY.heart.from),
  heartLow: depth(PLAYER_BODY.heart.to),
  gutTop: depth(PLAYER_BODY.gut.from),
  gutLow: depth(PLAYER_BODY.gut.to),
  hip: depth(PLAYER_BODY.hipDepth),
} as const;

/** The player as seen by a bullet. The torso hangs from the head and bends at the hips with a lean. */
export class PlayerTarget implements Target {
  readonly name = 'player';
  readonly head = new THREE.Vector3(0, PLAYER.eyeHeight, 0);
  /** Set while the gun is out in front, where it can be hit. */
  gunOut = false;
  private readonly hand = new THREE.Vector3();
  private readonly heartTop = new THREE.Vector3();
  private readonly heartLow = new THREE.Vector3();
  private readonly gutTop = new THREE.Vector3();
  private readonly gutLow = new THREE.Vector3();
  private readonly hip = new THREE.Vector3();
  private readonly sole = new THREE.Vector3();

  follow(frame: InputFrame, gunOut: boolean): void {
    this.head.copy(frame.headPosition);
    this.hand.copy(frame.gunHand.position);
    this.gunOut = gunOut;
    this.sole.copy(frame.feet);
    this.hang(DEPTHS.heartTop, this.heartTop);
    this.hang(DEPTHS.heartLow, this.heartLow);
    this.hang(DEPTHS.gutTop, this.gutTop);
    this.hang(DEPTHS.gutLow, this.gutLow);
    this.hang(DEPTHS.hip, this.hip);
  }

  private hang(depth: { readonly below: number; readonly share: number }, out: THREE.Vector3): void {
    const { head, sole } = this;
    // Ducking folds the body up, so everything sits closer under the eyes.
    const fold = Math.max(0.3, Math.min(1.15, (head.y - sole.y) / PLAYER.eyeHeight));
    out.x = head.x + (sole.x - head.x) * depth.share;
    out.y = head.y - depth.below * fold;
    out.z = head.z + (sole.z - head.z) * depth.share;
  }

  /** Middle of a zone: where someone aiming for it would point. */
  centre(zone: PlayerZone, out: THREE.Vector3): THREE.Vector3 {
    switch (zone) {
      case 'head':
        return out.copy(this.head);
      case 'heart':
        return out.lerpVectors(this.heartTop, this.heartLow, 0.5);
      case 'gut':
        return out.lerpVectors(this.gutTop, this.gutLow, 0.5);
      case 'gunHand':
        return out.copy(this.hand);
      case 'leg':
        return out.lerpVectors(this.hip, this.sole, 0.4);
    }
  }

  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean {
    out.t = 2;
    const { headRadius, heart, gut, legRadius, gunHandRadius } = PLAYER_BODY;
    nearest(out, segmentSphere(a, d, this.head, headRadius), 'head');
    nearest(out, segmentCapsule(a, d, this.heartTop, this.heartLow, heart.radius), 'heart');
    nearest(out, segmentCapsule(a, d, this.gutTop, this.gutLow, gut.radius), 'gut');
    nearest(out, segmentCapsule(a, d, this.hip, this.sole, legRadius), 'leg');
    if (this.gunOut) nearest(out, segmentSphere(a, d, this.hand, gunHandRadius + BALLISTICS.bulletRadius), 'gunHand');
    return out.t <= 1;
  }
}

function nearest(out: TargetHit, t: number, zone: HitZone): void {
  if (t < 0 || t >= out.t) return;
  out.t = t;
  out.zone = zone;
}
