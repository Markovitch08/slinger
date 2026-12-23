import * as THREE from 'three';
import { atlas, loft, merge, tint } from '../../engine/geometry.ts';
import { retroStandard } from '../../engine/retroMaterial.ts';
import { REVOLVER } from '../config.ts';
import { ATLAS } from '../heroTextures.ts';
import type { HeroTextures } from '../heroTextures.ts';
import type { Revolver } from './revolver.ts';

/*
 * Built in metres around the palm: -z runs down the barrel, +y is up. Profiles are
 * drawn as (forward, up) and extruded sideways. Proportions follow a 5.5" single-action.
 */
const BORE = REVOLVER.boreHeight;
const CHAMBER_RING = 0.0135;
const CYLINDER_AXIS = BORE - CHAMBER_RING;
const CYLINDER_BACK = 0.031;
const CYLINDER_LENGTH = 0.042;
const MUZZLE = 0.219;
const HAMMER_PIVOT = { forward: 0.003, up: 0.062 };
const HAMMER_COCKED = 0.78;

const BLUED = 0x3c4452;
const CASE_COLOR = 0x786d64;
const BRASS = 0xe2ab4c;

/** Where hands work the gun, in its own space. */
export const GUN_POINTS = {
  muzzle: new THREE.Vector3(0, BORE, -MUZZLE - 0.01),
  hammer: new THREE.Vector3(0, 0.1, 0.02),
  rod: new THREE.Vector3(0.0075, BORE - 0.0125, -0.18),
  /** The chamber at the gate sits up and to the right of the cylinder's axis. */
  gate: new THREE.Vector3(CHAMBER_RING * Math.cos(Math.PI / 6), CYLINDER_AXIS + CHAMBER_RING * 0.5, -0.012),
} as const;

type Point = readonly [number, number];

function shapeOf(points: readonly Point[]): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** Extrudes a (forward, up) profile to `width`, centred on the gun's midline. */
function profile(shape: THREE.Shape, width: number, bevel = 0.0012): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 10,
  });
  geometry.translate(0, 0, -(width - bevel * 2) / 2).rotateY(Math.PI / 2);
  return scaleUv(geometry, 9);
}

function scaleUv(geometry: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k, uv.getY(i) * k);
  return geometry;
}

/** Round bar along the barrel axis between two forward distances. */
function rod(
  rBack: number, rFront: number, from: number, to: number, up: number, x = 0, segments = 14,
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rFront, rBack, to - from, segments)
    .rotateX(-Math.PI / 2)
    .translate(x, up, -(from + to) / 2);
}

function tube(points: readonly Point[], radius: number, segments = 14): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([f, u]) => new THREE.Vector3(0, u, -f)));
  return new THREE.TubeGeometry(curve, segments, radius, 7);
}

function steelParts(): THREE.BufferGeometry[] {
  const frame = shapeOf([
    [-0.008, 0.048], [-0.0105, 0.062], [-0.006, 0.072], [0.006, 0.081], [0.0165, 0.0925], [0.074, 0.0925], [0.079, 0.0895],
    [0.079, 0.045], [0.074, 0.038], [0.064, 0.034], [0.006, 0.034],
  ]);
  frame.holes.push(new THREE.Path([
    new THREE.Vector2(0.0295, 0.0415), new THREE.Vector2(0.0295, 0.088),
    new THREE.Vector2(0.0745, 0.088), new THREE.Vector2(0.0745, 0.0415),
  ]));
  const parts = [
    tint(profile(frame, 0.021, 0.002), CASE_COLOR),
    // Recoil shield, kept narrow so the case rims show around its edge.
    tint(rod(0.0135, 0.0165, 0.012, 0.0292, CYLINDER_AXIS, 0, 18), CASE_COLOR),
    tint(rod(0.0098, 0.0086, 0.077, MUZZLE, BORE, 0, 18), BLUED),
    tint(rod(0.0102, 0.0102, 0.077, 0.083, BORE, 0, 18), BLUED),
    tint(rod(0.0063, 0.0063, MUZZLE - 0.001, MUZZLE + 0.0004, BORE, 0, 12), 0x050505),
    // Ejector rod housing and cylinder base pin.
    tint(rod(0.0054, 0.0054, 0.08, 0.176, BORE - 0.0125, 0.0075, 10), BLUED),
    tint(rod(0.0042, 0.0042, 0.079, 0.094, CYLINDER_AXIS, 0, 8), BLUED),
    // Rear notch: two ears on the top strap with daylight between them.
    tint(new THREE.BoxGeometry(0.0055, 0.0042, 0.008).translate(-0.005, 0.0942, -0.0215), 0x33363c),
    tint(new THREE.BoxGeometry(0.0055, 0.0042, 0.008).translate(0.005, 0.0942, -0.0215), 0x33363c),
  ];
  // Blade front sight, ramped at the muzzle end.
  const blade = shapeOf([[0.193, 0.0845], [0.199, 0.0965], [0.207, 0.0965], [0.213, 0.0845]]);
  parts.push(tint(profile(blade, 0.0026, 0), 0x33363c));
  return parts;
}

function brassParts(): THREE.BufferGeometry[] {
  const straps = GRIP_RINGS.map((r) => ({ ...r, rx: r.rx * 1.05, rz: r.rz * 1.06 }));
  const butt = GRIP_RINGS[0]!;
  return [
    tube([[0.057, 0.036], [0.053, 0.02], [0.036, 0.0105], [0.018, 0.0155], [0.009, 0.034]], 0.0027),
    loft(straps, { segments: 4, arcStart: -0.42, arcLength: 0.84 }),
    loft(straps, { segments: 4, arcStart: Math.PI - 0.42, arcLength: 0.84 }),
    loft(
      [{ ...butt, y: butt.y - 0.004, rx: butt.rx * 0.95, rz: butt.rz * 0.95 }, { ...butt, y: butt.y + 0.001, rx: butt.rx * 1.05, rz: butt.rz * 1.06 }],
      { segments: 14, power: 2.4, capBottom: true },
    ),
    // Bead on the front sight: the one bright point the eye needs when aiming.
    new THREE.SphereGeometry(0.0021, 8, 6).translate(0, 0.0958, -0.1975),
  ].map((part) => tint(part, BRASS));
}

/** Plow-handle grip, butt first. */
const GRIP_RINGS = [
  { y: -0.062, z: 0.036, rx: 0.0165, rz: 0.021 },
  { y: -0.045, z: 0.03, rx: 0.0168, rz: 0.0185 },
  { y: -0.022, z: 0.019, rx: 0.0158, rz: 0.016 },
  { y: 0.004, z: 0.009, rx: 0.0145, rz: 0.015 },
  { y: 0.028, z: 0.003, rx: 0.0135, rz: 0.0155 },
  { y: 0.05, z: -0.001, rx: 0.0125, rz: 0.0135 },
];

function gripPart(): THREE.BufferGeometry {
  return loft(GRIP_RINGS, { segments: 16, power: 2.4, uv: [0, 0, 1, 1], capTop: true });
}

/** Fluted cylinder with six real chambers bored through it, centred on its own axis. */
function cylinderPart(): THREE.BufferGeometry {
  const outline: THREE.Vector2[] = [];
  const steps = 72;
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    // Flutes fall midway between chambers; chamber 0 sits at the top.
    const flute = Math.max(0, Math.cos((angle - Math.PI / 2) * 6 + Math.PI));
    const radius = 0.0218 - 0.0032 * flute ** 2;
    outline.push(new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
  }
  const shape = new THREE.Shape(outline);
  for (let i = 0; i < REVOLVER.chambers; i++) {
    const angle = Math.PI / 2 + (i / REVOLVER.chambers) * Math.PI * 2;
    const hole = new THREE.Path();
    hole.absarc(Math.cos(angle) * CHAMBER_RING, Math.sin(angle) * CHAMBER_RING, 0.0056, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: CYLINDER_LENGTH, bevelEnabled: false, curveSegments: 8 });
  return tint(scaleUv(geometry, 12), BLUED);
}

/** Cartridge with its rim at z = 0 and the bullet towards -z. */
export function cartridgeGeometry(withBullet: boolean): THREE.BufferGeometry {
  const parts = [
    tint(rod(0.0062, 0.0062, 0, 0.0016, 0, 0, 12), BRASS),
    tint(rod(0.0054, 0.0054, 0.0016, 0.031, 0, 0, 12), BRASS),
    tint(rod(0.0022, 0.0022, -0.0003, 0.0002, 0, 0, 8), 0xb8743a),
  ];
  if (withBullet) parts.push(tint(rod(0.0052, 0.003, 0.031, 0.0415, 0, 0, 10), 0x8c8a88));
  return merge(parts);
}

function hammerPart(): THREE.BufferGeometry {
  const shape = shapeOf([
    [0.004, -0.008], [0.0085, 0.012], [0.0105, 0.024], [0.0085, 0.031], [-0.002, 0.0335],
    [-0.012, 0.036], [-0.02, 0.043], [-0.0235, 0.0405], [-0.016, 0.03], [-0.008, 0.021], [-0.008, -0.006],
  ]);
  return tint(profile(shape, 0.0085), BLUED);
}

function heroMaterials(textures: HeroTextures) {
  return {
    steel: retroStandard({ map: textures.steel, roughnessMap: textures.steel, vertexColors: true, metalness: 0.92, roughness: 0.42 }),
    brass: retroStandard({ vertexColors: true, metalness: 0.95, roughness: 0.24 }),
    walnut: retroStandard({ map: textures.walnut, roughness: 0.42, metalness: 0 }),
  };
}

const SPENT = new THREE.Color(0.34, 0.25, 0.17);
const LIVE = new THREE.Color(1, 1, 1);
const instance = new THREE.Matrix4();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** The player's revolver: every moving part follows the Revolver state it is given. */
export class RevolverModel {
  readonly group = new THREE.Group();
  /** Where spent cases leave the gun. */
  readonly gate = new THREE.Object3D();
  readonly materials: ReturnType<typeof heroMaterials>;
  private readonly cylinder = new THREE.Group();
  private readonly hammer: THREE.Mesh;
  private readonly trigger: THREE.Mesh;
  private readonly ejector: THREE.Mesh;
  private readonly gateDoor: THREE.Mesh;
  private readonly rounds: THREE.InstancedMesh;
  private turn = 0;
  private hammerAngle = 0;
  private triggerKick = 0;
  private ejectKick = 0;
  /** How far a hand is holding the ejector rod back, in metres. */
  rodPull = 0;
  private gateSwing = 0;

  constructor(textures: HeroTextures) {
    const materials = (this.materials = heroMaterials(textures));
    this.cylinder.position.set(0, CYLINDER_AXIS, -(CYLINDER_BACK + CYLINDER_LENGTH));
    this.cylinder.add(new THREE.Mesh(cylinderPart(), materials.steel));
    this.rounds = new THREE.InstancedMesh(cartridgeGeometry(true), materials.brass, REVOLVER.chambers);
    this.rounds.position.z = CYLINDER_LENGTH + 0.0014;
    this.rounds.frustumCulled = false;
    this.cylinder.add(this.rounds);

    this.hammer = new THREE.Mesh(hammerPart(), materials.steel);
    this.hammer.position.set(0, HAMMER_PIVOT.up, -HAMMER_PIVOT.forward);
    this.trigger = new THREE.Mesh(
      tint(tube([[0, 0.004], [0.001, -0.01], [0.006, -0.0185]], 0.0021, 6), BLUED), materials.steel,
    );
    this.trigger.position.set(0, 0.034, -0.031);
    this.ejector = new THREE.Mesh(
      merge([
        tint(rod(0.0021, 0.0021, 0.09, 0.182, 0, 0, 6), 0xc8c8c8),
        tint(rod(0.0046, 0.0046, 0.176, 0.181, 0, 0, 10), 0xc8c8c8),
      ]),
      materials.steel,
    );
    this.ejector.position.set(0.0075, BORE - 0.0125, 0);
    // The gate hinges at its lower edge on the right of the recoil shield.
    this.gateDoor = new THREE.Mesh(
      tint(new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 12).rotateX(Math.PI / 2).translate(0, 0.0085, 0), CASE_COLOR),
      materials.steel,
    );
    this.gateDoor.position.set(0.0125, CYLINDER_AXIS - 0.012, -0.0235);

    this.gate.position.copy(GUN_POINTS.gate);
    this.group.add(
      new THREE.Mesh(merge(steelParts()), materials.steel),
      new THREE.Mesh(merge(brassParts()), materials.brass),
      new THREE.Mesh(gripPart(), materials.walnut),
      this.cylinder, this.hammer, this.trigger, this.ejector, this.gateDoor, this.gate,
    );
    this.group.traverse((object) => {
      object.castShadow = true;
      object.receiveShadow = true;
    });
  }

  /** Re-reads chamber contents; call whenever the revolver's state changes. */
  sync(revolver: Revolver): void {
    revolver.chambers.forEach((chamber, i) => {
      const angle = Math.PI / 2 + (i / REVOLVER.chambers) * Math.PI * 2;
      if (chamber === 'empty') instance.copy(HIDDEN);
      else {
        // A spent case has lost its bullet: shorten it so the chamber mouth reads as hollow.
        instance.makeScale(1, 1, chamber === 'live' ? 1 : 0.72);
        instance.setPosition(Math.cos(angle) * CHAMBER_RING, Math.sin(angle) * CHAMBER_RING, 0);
      }
      this.rounds.setMatrixAt(i, instance);
      this.rounds.setColorAt(i, chamber === 'live' ? LIVE : SPENT);
    });
    this.rounds.instanceMatrix.needsUpdate = true;
    if (this.rounds.instanceColor) this.rounds.instanceColor.needsUpdate = true;
  }

  kickTrigger(): void {
    this.triggerKick = 1;
  }

  kickEjector(): void {
    this.ejectKick = 1;
  }

  update(revolver: Revolver, dt: number): void {
    const fast = 1 - Math.exp(-38 * dt);
    // Chambers are laid out anticlockwise, so turning clockwise raises the next one.
    const target = (-revolver.current / REVOLVER.chambers) * Math.PI * 2;
    let delta = (target - this.turn) % (Math.PI * 2);
    if (delta > 0.01) delta -= Math.PI * 2; // the pawl only ever turns it one way
    this.turn += delta * fast;
    this.cylinder.rotation.z = this.turn;

    // The hammer comes back under the thumb but falls in an instant.
    const hammerTarget = revolver.cocked ? HAMMER_COCKED : revolver.gateOpen ? HAMMER_COCKED * 0.45 : 0;
    this.hammerAngle += (hammerTarget - this.hammerAngle) * (hammerTarget > this.hammerAngle ? 1 - Math.exp(-26 * dt) : fast);
    this.hammer.rotation.x = this.hammerAngle;

    this.triggerKick = Math.max(0, this.triggerKick - dt * 7);
    this.trigger.rotation.x = -0.38 * this.triggerKick - (revolver.cocked ? 0.12 : 0);
    this.ejectKick = Math.max(0, this.ejectKick - dt * 5.5);
    this.ejector.position.z = Math.max(this.rodPull, 0.03 * Math.sin(this.ejectKick * Math.PI));
    this.gateSwing += ((revolver.gateOpen ? 1.45 : 0) - this.gateSwing) * (1 - Math.exp(-18 * dt));
    this.gateDoor.rotation.z = -this.gateSwing;
  }
}

/** The same gun baked into one mesh, for the outlaw. */
export function bakedRevolver(): THREE.BufferGeometry {
  const cylinder = cylinderPart().translate(0, CYLINDER_AXIS, -(CYLINDER_BACK + CYLINDER_LENGTH));
  const hammer = hammerPart().translate(0, HAMMER_PIVOT.up, -HAMMER_PIVOT.forward);
  return merge([...steelParts(), ...brassParts(), tint(gripPart(), 0x7a4526), cylinder, hammer]);
}

/** Leather glove closed around the grip, with a cuff running back towards the forearm. Right hand. */
export function gloveGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    loft(
      [
        { x: 0.006, y: -0.05, z: 0.044, rx: 0.017, rz: 0.018 },
        { x: 0.008, y: -0.034, z: 0.038, rx: 0.027, rz: 0.025 },
        { x: 0.008, y: 0.0, z: 0.026, rx: 0.029, rz: 0.028 },
        { x: 0.005, y: 0.03, z: 0.02, rx: 0.024, rz: 0.024 },
        { x: 0.002, y: 0.046, z: 0.017, rx: 0.012, rz: 0.014 },
      ],
      { segments: 14, capTop: true, capBottom: true },
    ),
  ];
  const bend = (points: readonly (readonly [number, number, number])[], radius: number) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    parts.push(new THREE.TubeGeometry(curve, 10, radius, 8));
    for (const end of [points[0]!, points[points.length - 1]!]) {
      parts.push(new THREE.SphereGeometry(radius, 8, 6).translate(...end));
    }
  };
  // Middle, ring and little fingers wrap the grip; the index rests in the guard.
  for (const [y, z] of [[0.012, 0.004], [-0.009, 0.012], [-0.029, 0.021]] as const) {
    bend([[0.029, y + 0.004, z + 0.016], [0.026, y, z - 0.014], [0.002, y - 0.002, z - 0.026], [-0.022, y, z - 0.012], [-0.022, y, z + 0.008]], 0.0098);
  }
  bend([[0.028, 0.03, 0.01], [0.023, 0.031, -0.018], [0.008, 0.026, -0.036]], 0.0088);
  bend([[-0.012, 0.03, 0.026], [-0.024, 0.032, 0.004], [-0.022, 0.036, -0.022]], 0.0098);
  const cuff = loft(
    [{ y: 0, rx: 0.028, rz: 0.026 }, { y: 0.05, rx: 0.031, rz: 0.029 }, { y: 0.06, rx: 0.044, rz: 0.042 }, { y: 0.15, rx: 0.052, rz: 0.05 }],
    { segments: 14, capTop: true },
  );
  parts.push(cuff.rotateX(Math.PI / 2 + 0.42).translate(0.008, -0.004, 0.034));
  return tint(atlas(merge(parts), ATLAS.leather), 0xd8b48c);
}

/** Belt pouch with a row of cartridge heads showing. Origin at its mouth, front towards -z. */
export function pouchGeometry(): THREE.BufferGeometry {
  const parts = [
    tint(atlas(loft(
      [{ y: -0.075, rx: 0.042, rz: 0.018 }, { y: -0.05, rx: 0.05, rz: 0.026 }, { y: 0, rx: 0.047, rz: 0.021 }],
      { segments: 14, power: 3, capBottom: true, capTop: true },
    ), ATLAS.leather), 0xb07c50),
  ];
  for (let i = 0; i < 5; i++) {
    parts.push(tint(atlas(new THREE.CylinderGeometry(0.0062, 0.0062, 0.014, 8), [0.72, 0.88, 0.78, 0.89]).translate(-0.032 + i * 0.016, 0.005, 0), 0xffd070));
  }
  return merge(parts);
}

/** Open-topped holster, modelled in the gun's own space so the two always line up. */
export function holsterGeometry(): THREE.BufferGeometry {
  const pouch = loft(
    [
      { y: -0.235, z: -0.07, rx: 0.02, rz: 0.024 }, { y: -0.15, z: -0.07, rx: 0.024, rz: 0.03 },
      { y: -0.08, z: -0.062, rx: 0.031, rz: 0.038 }, { y: -0.034, z: -0.058, rx: 0.033, rz: 0.043 },
    ],
    { segments: 14, capBottom: true },
  ).rotateX(Math.PI / 2);
  const loop = loft(
    [{ y: -0.12, z: -0.062, rx: 0.036, rz: 0.044 }, { y: -0.095, z: -0.062, rx: 0.036, rz: 0.044 }],
    { segments: 14 },
  ).rotateX(Math.PI / 2);
  return merge([
    tint(atlas(pouch, ATLAS.leather), 0xc08a5c),
    tint(atlas(loop, ATLAS.leather), 0x8a5c3a),
  ]);
}
