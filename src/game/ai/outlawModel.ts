import * as THREE from 'three';
import { atlas, loft, merge, tint } from '../../engine/geometry.ts';
import type { Ring } from '../../engine/geometry.ts';
import { retroStandard } from '../../engine/retroMaterial.ts';
import { segmentCapsule, segmentSphere } from '../ballistics.ts';
import type { HitZone, Target, TargetHit } from '../ballistics.ts';
import { BALLISTICS } from '../config.ts';
import { ATLAS } from '../heroTextures.ts';
import type { HeroTextures } from '../heroTextures.ts';
import { bakedRevolver } from '../weapons/revolverModel.ts';

/*
 * He stands 1.82 m in his boots and faces +z, so his right hand is on -x. The whole
 * body is one skinned mesh: smooth joints, one draw call.
 */

// name, parent, bind position
const BONES = [
  ['root', null, 0, 0, 0],
  ['pelvis', 'root', 0, 0.96, 0],
  ['spine', 'pelvis', 0, 1.08, 0],
  ['chest', 'spine', 0, 1.28, 0],
  ['head', 'chest', 0, 1.54, 0.01],
  ['upperArmR', 'chest', -0.205, 1.45, 0],
  ['foreArmR', 'upperArmR', -0.22, 1.175, 0],
  ['handR', 'foreArmR', -0.22, 0.925, 0],
  ['fingersR', 'handR', -0.22, 0.84, 0],
  ['upperArmL', 'chest', 0.205, 1.45, 0],
  ['foreArmL', 'upperArmL', 0.22, 1.175, 0],
  ['handL', 'foreArmL', 0.22, 0.925, 0],
  ['fingersL', 'handL', 0.22, 0.84, 0],
  ['thighR', 'pelvis', -0.1, 0.93, 0],
  ['shinR', 'thighR', -0.105, 0.5, 0],
  ['thighL', 'pelvis', 0.1, 0.93, 0],
  ['shinL', 'thighL', 0.105, 0.5, 0],
  ['coatTail', 'pelvis', 0, 1.0, -0.1],
] as const;

export type BoneName = (typeof BONES)[number][0];
const BONE_INDEX = Object.fromEntries(BONES.map(([name], i) => [name, i])) as Record<BoneName, number>;

type Rotation = readonly [number, number, number];
type Pose = readonly { readonly bone: number; readonly x: number; readonly y: number; readonly z: number }[];
const pose = (parts: Partial<Record<BoneName, Rotation>>): Pose =>
  Object.entries(parts).map(([name, [x, y, z]]) => ({ bone: BONE_INDEX[name as BoneName], x, y, z }));

const POSES = {
  /** Gunfighter's stance: weight low, hand hanging clear of the holster. */
  stand: pose({
    spine: [0.05, 0, 0], head: [0.07, 0, 0],
    upperArmR: [0.2, 0, -0.42], foreArmR: [-0.62, 0, 0.2], handR: [0.1, 0, 0.12], fingersR: [-0.3, 0, 0],
    upperArmL: [0.1, 0, 0.26], foreArmL: [-0.35, 0, -0.1], fingersL: [-0.45, 0, 0],
    thighR: [-0.1, 0, -0.13], shinR: [0.16, 0, 0.03], thighL: [-0.05, 0, 0.13], shinL: [0.1, 0, -0.03],
  }),
  /** Tell 1: a deep breath drawn in and held. */
  breath: pose({
    spine: [-0.04, 0, 0], chest: [-0.13, 0, 0], head: [0.16, 0, 0],
    upperArmR: [0.2, 0, -0.52], upperArmL: [0.1, 0, 0.36],
  }),
  /** Tell 3: gun-side shoulder drops and the knees load. */
  shoulder: pose({
    spine: [0.1, -0.08, 0.1], chest: [0.05, -0.1, 0.17], head: [0.05, 0.1, -0.16],
    upperArmR: [0.34, 0, -0.27], foreArmR: [-0.62, 0, 0.12],
    thighR: [-0.26, 0, -0.14], shinR: [0.42, 0, 0.03], thighL: [-0.18, 0, 0.14], shinL: [0.32, 0, -0.03],
  }),
  grab: pose({
    spine: [0.06, -0.05, 0.05], chest: [0.02, -0.06, 0.1],
    upperArmR: [0.55, 0, -0.16], foreArmR: [-0.86, 0, 0.12], handR: [0.2, 0, 0], fingersR: [-1.2, 0, 0],
  }),
  aim: pose({
    spine: [0.03, 0.1, 0], chest: [0, 0.14, 0], head: [0.04, -0.2, 0],
    upperArmR: [-1.5, 0, -0.24], foreArmR: [-0.07, 0, 0], handR: [0, 0, 0], fingersR: [-1.3, 0, 0],
  }),
  flinch: pose({ spine: [-0.18, 0.2, 0.06], chest: [-0.2, 0.25, 0.1], head: [0.25, 0.1, 0] }),
  collapse: pose({
    spine: [0.12, 0, 0.12], chest: [-0.12, 0.1, 0], head: [-0.35, 0.3, 0.2],
    upperArmR: [-0.5, 0, -1.15], foreArmR: [-0.4, 0, 0], handR: [0, 0, 0], fingersR: [-0.2, 0, 0],
    upperArmL: [-0.3, 0, 1.3], foreArmL: [-0.7, 0, 0], fingersL: [-0.2, 0, 0],
    thighR: [-0.5, 0, -0.2], shinR: [0.95, 0, 0], thighL: [-0.16, 0, 0.25], shinL: [0.3, 0, 0],
  }),
} satisfies Record<string, Pose>;

/** Everything the brain controls, each 0..1 unless noted. */
export interface OutlawExpression {
  breath: number;
  shoulder: number;
  /** Finger curl added right now, in radians. */
  twitch: number;
  grab: number;
  aim: number;
  flinch: number;
  /** 0 standing .. 1 flat on his back. */
  fall: number;
  gunInHand: boolean;
  recoil: number;
}

/** A clear patch of forehead, reused wherever plain skin or a light base is needed. */
const SKIN = [0.7, 0.87, 0.8, 0.9] as const;

type Weigh = (y: number) => readonly [number, number, number];
const rigid = (bone: BoneName): Weigh => {
  const weights = [BONE_INDEX[bone], 0, 1] as const;
  return () => weights;
};
/** Fades from `upper` to `lower` as y drops from `top` to `bottom`. */
const blend = (upper: BoneName, lower: BoneName, top: number, bottom: number): Weigh => (y) => [
  BONE_INDEX[upper], BONE_INDEX[lower], THREE.MathUtils.clamp((y - bottom) / (top - bottom), 0, 1),
];
/** Chooses a weighting by height. */
const above = (split: number, high: Weigh, low: Weigh): Weigh => (y) => (y >= split ? high(y) : low(y));

function skin(geometry: THREE.BufferGeometry, color: number, weigh: Weigh): THREE.BufferGeometry {
  tint(geometry, color);
  const position = geometry.getAttribute('position');
  const indices = new Uint16Array(position.count * 4);
  const weights = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const [a, b, w] = weigh(position.getY(i));
    indices[i * 4] = a;
    indices[i * 4 + 1] = b;
    weights[i * 4] = w;
    weights[i * 4 + 1] = 1 - w;
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  return geometry;
}

const rings = (rows: readonly (readonly [y: number, rx: number, rz: number, x?: number, z?: number])[]): Ring[] =>
  rows.map(([y, rx, rz, x = 0, z = 0]) => ({ y, rx, rz, x, z }));

function bodyGeometry(): THREE.BufferGeometry {
  const DUSTER = 0xb39a80;
  const DARK = 0x6a6470;
  const SHIRT = 0xc9b8a4;
  const parts: THREE.BufferGeometry[] = [];

  for (const [s, side] of [[-1, 'R'], [1, 'L']] as const) {
    const thigh = `thigh${side}` as const;
    const shin = `shin${side}` as const;
    const upper = `upperArm${side}` as const;
    const fore = `foreArm${side}` as const;
    parts.push(
      skin(
        loft(rings([
          [0.1, 0.05, 0.055, s * 0.108, -0.005], [0.34, 0.062, 0.072, s * 0.107, -0.012], [0.46, 0.06, 0.066, s * 0.105, 0.002],
          [0.54, 0.066, 0.073, s * 0.104, 0.004], [0.74, 0.083, 0.092, s * 0.1], [0.97, 0.098, 0.108, s * 0.088],
        ]), { segments: 12, uv: ATLAS.denim }),
        DARK, above(0.7, blend('pelvis', thigh, 1.0, 0.84), blend(thigh, shin, 0.57, 0.43)),
      ),
      // Boot shaft, foot and heel.
      skin(loft(rings([
        [0.07, 0.044, 0.056, s * 0.108, -0.004], [0.14, 0.047, 0.055, s * 0.108, -0.01], [0.3, 0.071, 0.08, s * 0.107, -0.014], [0.37, 0.076, 0.087, s * 0.106, -0.01],
      ]), { segments: 12, uv: ATLAS.leather }), 0x6b4c38, rigid(shin)),
      skin(loft(rings([
        [0.015, 0.045, 0.13, s * 0.113, 0.055], [0.04, 0.048, 0.135, s * 0.113, 0.055], [0.085, 0.044, 0.1, s * 0.112, 0.036], [0.13, 0.036, 0.05, s * 0.109, 0.002],
      ]), { segments: 14, uv: ATLAS.leather, capBottom: true, capTop: true }), 0x5e4030, rigid(shin)),
      skin(atlas(new THREE.BoxGeometry(0.062, 0.03, 0.06), ATLAS.leather).translate(s * 0.112, 0.015, -0.045), 0x3a281e, rigid(shin)),
      // Sleeve: shoulder to cuff.
      skin(loft(rings([
        [0.915, 0.05, 0.056, s * 0.22], [0.96, 0.047, 0.052, s * 0.22], [1.1, 0.052, 0.058, s * 0.22], [1.175, 0.056, 0.063, s * 0.22],
        [1.3, 0.059, 0.068, s * 0.213], [1.42, 0.064, 0.077, s * 0.196], [1.475, 0.056, 0.07, s * 0.172], [1.51, 0.035, 0.05, s * 0.135],
      ]), { segments: 12, uv: ATLAS.duster, capBottom: true, capTop: true }),
      DUSTER, above(1.33, blend('chest', upper, 1.53, 1.41), blend(upper, fore, 1.235, 1.115))),
      // Hand: flat palm, four fingers, thumb. Bare skin, so the twitch reads at range.
      skin(loft(rings([
        [0.835, 0.018, 0.043, s * 0.22], [0.87, 0.02, 0.046, s * 0.22], [0.93, 0.024, 0.031, s * 0.22],
      ]), { segments: 10, uv: SKIN, capBottom: true }), 0xffd9b4, rigid(`hand${side}`)),
      skin(loft(rings([
        [0.785, 0.009, 0.011, s * 0.212, 0.052], [0.83, 0.011, 0.013, s * 0.214, 0.048], [0.885, 0.013, 0.017, s * 0.216, 0.034],
      ]), { segments: 7, uv: SKIN, capBottom: true }), 0xffd9b4, rigid(`hand${side}`)),
    );
    for (let f = 0; f < 4; f++) {
      const z = 0.032 - f * 0.0215;
      const tip = 0.742 + Math.abs(f - 1.3) * 0.009;
      parts.push(skin(loft(rings([
        [tip, 0.007, 0.007, s * 0.218, z], [tip + 0.03, 0.0095, 0.01, s * 0.22, z], [0.845, 0.0115, 0.0115, s * 0.22, z],
      ]), { segments: 7, uv: SKIN, capBottom: true }), 0xffd9b4, rigid(`fingers${side}`)));
    }
  }

  const torso = above(1.2, blend('chest', 'spine', 1.34, 1.22), blend('spine', 'pelvis', 1.12, 1.0));
  parts.push(
    skin(loft(rings([
      [0.86, 0.13, 0.1], [0.93, 0.172, 0.122], [1.02, 0.158, 0.112], [1.14, 0.158, 0.115], [1.3, 0.178, 0.128],
      [1.42, 0.172, 0.118], [1.49, 0.115, 0.085], [1.53, 0.066, 0.064],
    ]), { segments: 18, power: 2.3, uv: ATLAS.denim }), SHIRT, torso),
    // Gun belt riding low on the holster side, with a brass buckle.
    skin(loft(rings([[0.965, 0.186, 0.136], [1.02, 0.176, 0.13]]), { segments: 20, uv: ATLAS.leather }).rotateZ(0.05), 0x6d472e, rigid('pelvis')),
    skin(atlas(new THREE.BoxGeometry(0.065, 0.05, 0.014), SKIN).translate(0, 0.995, 0.137), 0xffe890, rigid('pelvis')),
    // Bandanna: one spot of colour under the chin.
    skin(loft(rings([[1.475, 0.108, 0.1, 0, 0.012], [1.52, 0.085, 0.086, 0, 0.012], [1.57, 0.066, 0.068, 0, 0.008]]), { segments: 14, uv: ATLAS.denim }), 0xb2402c, blend('head', 'chest', 1.58, 1.49)),
    // Duster, open at the front.
    skin(loft(rings([
      [0.97, 0.212, 0.16], [1.14, 0.202, 0.152], [1.32, 0.212, 0.156], [1.42, 0.207, 0.14], [1.485, 0.165, 0.113], [1.527, 0.095, 0.088],
    ]), { segments: 20, power: 2.2, arcStart: 0.42, arcLength: Math.PI * 2 - 0.84, uv: ATLAS.duster }), DUSTER, torso),
    skin(loft(rings([[1.49, 0.112, 0.102], [1.585, 0.107, 0.106, 0, -0.012]]), {
      segments: 14, arcStart: 0.75, arcLength: Math.PI * 2 - 1.5, uv: ATLAS.duster,
    }), 0x9c8268, rigid('chest')),
    // The skirt is swept behind his gun hip, leaving the holster in plain sight.
    skin(loft(rings([
      [0.4, 0.31, 0.29, 0.02, -0.05], [0.62, 0.272, 0.236, 0.01, -0.03], [0.82, 0.236, 0.188], [0.985, 0.214, 0.162],
    ]), { segments: 18, arcStart: 0.5, arcLength: 3.45, uv: ATLAS.duster }), DUSTER, blend('pelvis', 'coatTail', 0.98, 0.7)),
    skin(loft(rings([
      [1.5, 0.058, 0.062, 0, -0.005], [1.6, 0.055, 0.06, 0, 0.004],
    ]), { segments: 12, uv: SKIN }), 0xe0b690, rigid('head')),
    skin(loft(rings([
      [1.566, 0.036, 0.034, 0, 0.046], [1.582, 0.056, 0.064, 0, 0.024], [1.62, 0.071, 0.083, 0, 0.012], [1.67, 0.077, 0.094, 0, 0.004],
      [1.72, 0.08, 0.098], [1.765, 0.078, 0.095, 0, -0.004], [1.8, 0.056, 0.072, 0, -0.006], [1.818, 0.02, 0.026, 0, -0.006],
    ]), { segments: 18, uv: ATLAS.face, capBottom: true, capTop: true }), 0xffffff, rigid('head')),
    skin(loft(rings([
      [1.668, 0.0125, 0.008, 0, 0.1], [1.68, 0.011, 0.016, 0, 0.1], [1.722, 0.006, 0.008, 0, 0.096],
    ]), { segments: 7, uv: [0.73, 0.78, 0.77, 0.8], capBottom: true }), 0xd8b08c, rigid('head')),
    // Empty holster on the right hip; the gun is a separate mesh.
    skin(atlas(loft(rings([
      [0.69, 0.022, 0.03, -0.232, 0.004], [0.8, 0.03, 0.042, -0.224, 0.004], [0.94, 0.034, 0.052, -0.208, 0],
    ]), { segments: 10, capBottom: true }), ATLAS.leather), 0x7a4f32, rigid('pelvis')),
  );
  return merge(parts);
}

/** Flat-brimmed hat with a pinched crown, origin at the head's crown line. */
function hatGeometry(): THREE.BufferGeometry {
  const brim = loft(rings([
    [-0.004, 0.09, 0.11], [-0.006, 0.17, 0.185], [0.0, 0.196, 0.208], [0.007, 0.194, 0.206], [0.004, 0.09, 0.11],
  ]), { segments: 24 });
  const crown = loft(rings([
    [-0.005, 0.093, 0.114], [0.05, 0.087, 0.106], [0.1, 0.077, 0.098], [0.118, 0.06, 0.082], [0.106, 0.012, 0.05],
  ]), { segments: 20, capTop: true });
  const band = loft(rings([[0.002, 0.096, 0.117], [0.026, 0.093, 0.113]]), { segments: 20 });
  const bend = brim.getAttribute('position');
  for (let i = 0; i < bend.count; i++) {
    // Sides rolled up, front dipped over the eyes.
    const x = bend.getX(i) / 0.196;
    const z = bend.getZ(i) / 0.208;
    bend.setY(i, bend.getY(i) + x * x * 0.042 - Math.max(0, z) ** 2 * 0.026);
  }
  brim.computeVertexNormals();
  return merge([
    tint(atlas(brim, ATLAS.leather), 0x7c5c46), tint(atlas(crown, ATLAS.leather), 0x86644c), tint(atlas(band, ATLAS.leather), 0x33211a),
  ]);
}

interface Zone {
  readonly zone: HitZone;
  readonly from: BoneName;
  readonly to: BoneName;
  readonly radius: number;
  /** Offsets in the bones' own frames. */
  readonly fromOffset: Rotation;
  readonly toOffset: Rotation;
}

const NONE: Rotation = [0, 0, 0];
const ZONES: readonly Zone[] = [
  { zone: 'head', from: 'head', to: 'head', radius: 0.105, fromOffset: [0, 0.09, 0.02], toOffset: [0, 0.18, 0] },
  { zone: 'hat', from: 'head', to: 'head', radius: 0.1, fromOffset: [0, 0.29, 0], toOffset: [0, 0.35, 0] },
  { zone: 'torso', from: 'pelvis', to: 'chest', radius: 0.175, fromOffset: [0, 0.02, 0], toOffset: [0, 0.1, 0] },
  { zone: 'gunHand', from: 'handR', to: 'handR', radius: 0.065, fromOffset: NONE, toOffset: [0, -0.11, 0] },
  { zone: 'limb', from: 'upperArmR', to: 'foreArmR', radius: 0.06, fromOffset: [0, -0.08, 0], toOffset: NONE },
  { zone: 'limb', from: 'foreArmR', to: 'handR', radius: 0.05, fromOffset: NONE, toOffset: [0, 0.05, 0] },
  { zone: 'limb', from: 'upperArmL', to: 'foreArmL', radius: 0.06, fromOffset: [0, -0.08, 0], toOffset: NONE },
  { zone: 'limb', from: 'foreArmL', to: 'handL', radius: 0.05, fromOffset: NONE, toOffset: [0, -0.1, 0] },
  { zone: 'limb', from: 'thighR', to: 'shinR', radius: 0.085, fromOffset: [0, -0.06, 0], toOffset: NONE },
  { zone: 'limb', from: 'shinR', to: 'shinR', radius: 0.07, fromOffset: NONE, toOffset: [0, -0.42, 0] },
  { zone: 'limb', from: 'thighL', to: 'shinL', radius: 0.085, fromOffset: [0, -0.06, 0], toOffset: NONE },
  { zone: 'limb', from: 'shinL', to: 'shinL', radius: 0.07, fromOffset: NONE, toOffset: [0, -0.42, 0] },
];

const from = new THREE.Vector3();
const to = new THREE.Vector3();
const euler = new THREE.Euler();
const GRAVITY = 9.81;

export class OutlawModel implements Target {
  readonly name = 'outlaw';
  readonly group = new THREE.Group();
  readonly muzzle = new THREE.Object3D();
  hatOn = true;
  private readonly bones: THREE.Bone[];
  /** Euler angles for each bone, packed xyz. A typed array keeps the per-frame blend allocation-free. */
  private readonly angles = new Float64Array(BONES.length * 3);
  private readonly hat: THREE.Mesh;
  private readonly gun: THREE.Mesh;
  private readonly hatVelocity = new THREE.Vector3();
  private readonly hatSpin = new THREE.Vector3();
  private clock = 0;

  constructor(textures: HeroTextures) {
    const material = retroStandard(
      { map: textures.outlaw, vertexColors: true, roughness: 0.88, side: THREE.DoubleSide }, 'rim',
    );
    this.bones = BONES.map(([name]) => {
      const bone = new THREE.Bone();
      bone.name = name;
      return bone;
    });
    BONES.forEach(([, parent, x, y, z], i) => {
      const bone = this.bones[i]!;
      if (parent === null) return;
      const p = BONES[BONE_INDEX[parent]]!;
      bone.position.set(x - p[2], y - p[3], z - p[4]);
      this.bones[BONE_INDEX[parent]]!.add(bone);
    });
    const body = new THREE.SkinnedMesh(bodyGeometry(), material);
    body.add(this.bones[0]!);
    body.updateMatrixWorld(true);
    body.bind(new THREE.Skeleton(this.bones));
    body.frustumCulled = false;
    body.castShadow = body.receiveShadow = true;

    this.hat = new THREE.Mesh(hatGeometry(), material);
    this.hat.castShadow = true;
    this.gun = new THREE.Mesh(
      bakedRevolver(), retroStandard({ vertexColors: true, map: textures.steel, metalness: 0.75, roughness: 0.36 }, 'rim'),
    );
    this.gun.castShadow = true;
    this.muzzle.position.set(0, 0.078, -0.23);
    this.gun.add(this.muzzle);
    this.group.add(body);
    this.reset();
  }

  private bone(name: BoneName): THREE.Bone {
    return this.bones[BONE_INDEX[name]]!;
  }

  reset(): void {
    this.hatOn = true;
    this.bone('head').add(this.hat);
    this.hat.position.set(0, 0.236, -0.008);
    this.hat.rotation.set(-0.02, 0, 0);
    this.holsterGun();
  }

  private holsterGun(): void {
    this.bone('pelvis').add(this.gun);
    // Muzzle down, grip canted back.
    this.gun.position.set(-0.213, 0.045, -0.055);
    this.gun.rotation.set(-1.62, 0, 0);
  }

  private takeGun(): void {
    this.bone('handR').add(this.gun);
    // The hand's fingers point along -y, so the barrel does too, with sights towards +z.
    this.gun.position.set(0, -0.055, -0.01);
    this.gun.rotation.set(-Math.PI / 2, 0, 0);
  }

  /** Sends the hat spinning off his head. */
  shootHat(direction: THREE.Vector3): void {
    if (!this.hatOn) return;
    this.hatOn = false;
    this.group.attach(this.hat);
    this.hatVelocity.set(direction.x * 2.2 + (Math.random() - 0.5), 2.6, direction.z * 2.6);
    this.hatSpin.set(-6 - Math.random() * 3, 3, Math.random() * 3);
  }

  private apply(layer: Pose, weight: number): void {
    if (weight <= 0) return;
    for (let i = 0; i < layer.length; i++) {
      const joint = layer[i]!;
      const at = joint.bone * 3;
      this.angles[at]! += (joint.x - this.angles[at]!) * weight;
      this.angles[at + 1]! += (joint.y - this.angles[at + 1]!) * weight;
      this.angles[at + 2]! += (joint.z - this.angles[at + 2]!) * weight;
    }
  }

  update(expression: OutlawExpression, dt: number): void {
    this.clock += dt;
    const t = this.clock;
    const alive = 1 - expression.fall;
    const { angles } = this;
    angles.fill(0);
    this.apply(POSES.stand, 1);
    // Slow idle breathing and a shift of weight.
    const calm = alive * (1 - expression.breath);
    angles[BONE_INDEX.chest * 3]! += Math.sin(t * 1.5) * 0.022 * calm;
    angles[BONE_INDEX.spine * 3 + 2]! += Math.sin(t * 0.47) * 0.018 * calm;
    angles[BONE_INDEX.head * 3 + 1]! += Math.sin(t * 0.31) * 0.06 * calm;
    this.apply(POSES.breath, expression.breath);
    this.apply(POSES.shoulder, expression.shoulder);
    angles[BONE_INDEX.fingersR * 3]! += expression.twitch;
    angles[BONE_INDEX.handR * 3 + 2]! -= expression.twitch * 0.3;
    angles[BONE_INDEX.handR * 3]! += expression.twitch * 0.2;
    this.apply(POSES.grab, expression.grab);
    this.apply(POSES.aim, expression.aim);
    angles[BONE_INDEX.upperArmR * 3]! -= expression.recoil * 0.4;
    angles[BONE_INDEX.handR * 3]! -= expression.recoil * 0.3;
    this.apply(POSES.flinch, expression.flinch);
    this.apply(POSES.collapse, Math.min(1, expression.fall * 1.6));
    angles[BONE_INDEX.coatTail * 3]! += (0.05 + Math.sin(t * 2.1) * 0.05 + Math.sin(t * 5.3) * 0.02) * alive;
    angles[BONE_INDEX.coatTail * 3 + 2]! += Math.sin(t * 1.3) * 0.04 * alive;

    for (let i = 0; i < this.bones.length; i++) {
      this.bones[i]!.quaternion.setFromEuler(euler.set(angles[i * 3]!, angles[i * 3 + 1]!, angles[i * 3 + 2]!));
    }
    this.bone('chest').scale.setScalar(1 + expression.breath * 0.045);

    // Feet stay planted: sink by what the bent knees take up, and topple about the heels.
    const root = this.bone('root');
    const topple = expression.fall * expression.fall;
    root.rotation.x = -1.5 * topple;
    root.position.y = topple * 0.14 - (expression.shoulder * 0.022 + 0.008) * alive;
    root.position.z = -topple * 0.1;

    if (expression.gunInHand !== (this.gun.parent === this.bone('handR'))) {
      if (expression.gunInHand) this.takeGun();
      else this.holsterGun();
    }
    if (!this.hatOn && this.hat.position.y > 0.03) {
      this.hatVelocity.y -= GRAVITY * 0.55 * dt; // felt catches the air
      this.hat.position.addScaledVector(this.hatVelocity, dt);
      this.hat.rotation.x += this.hatSpin.x * dt;
      this.hat.rotation.y += this.hatSpin.y * dt;
      this.hat.rotation.z += this.hatSpin.z * dt;
      if (this.hat.position.y <= 0.03) {
        this.hat.position.y = 0.02;
        this.hat.rotation.set(0, this.hat.rotation.y, 0.06);
      }
    }
    this.group.updateMatrixWorld(true);
  }

  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean {
    let best = 2;
    for (const zone of ZONES) {
      if (zone.zone === 'hat' && !this.hatOn) continue;
      from.set(...zone.fromOffset).applyMatrix4(this.bone(zone.from).matrixWorld);
      to.set(...zone.toOffset).applyMatrix4(this.bone(zone.to).matrixWorld);
      const radius = zone.radius + BALLISTICS.bulletRadius;
      const t = segmentCapsule(a, d, from, to, radius);
      if (t >= 0 && t < best) {
        best = t;
        out.t = t;
        out.zone = zone.zone;
      }
    }
    // A bullet that clips the brim on its way into the face is a head shot.
    if (best <= 1 && out.zone === 'hat') {
      from.set(0, 0.13, 0.01).applyMatrix4(this.bone('head').matrixWorld);
      if (segmentSphere(a, d, from, 0.1) >= 0) out.zone = 'head';
    }
    return best <= 1;
  }

  /** World position of his chest, for sound and dust. */
  chestPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.setFromMatrixPosition(this.bone('chest').matrixWorld);
  }

  handPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.setFromMatrixPosition(this.bone('handR').matrixWorld);
  }
}
