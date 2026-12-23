import * as THREE from 'three';
import { loft, merge } from '../engine/geometry.ts';
import { seededRandom } from '../engine/random.ts';
import { retroStandard, retrofy } from '../engine/retroMaterial.ts';
import type { Collider } from './colliders.ts';
import type { WorldTextures } from './textures.ts';

const BARREL_HEIGHT = 0.92;
const BARREL_RADIUS = 0.34;

/** x, y, z, turn. */
const BARRELS = [
  // Cover: one either side of the player's mark, and one the Regulator ducks behind.
  [-1.15, 0, -0.6, 0.9], [1.3, 0, -0.75, 2.2], [1.64, 0, -15.4, 0.6],
  [-4.45, 0, -1.9, 0.4], [-6.3, 0.18, -10.4, 1.3], [-5.6, 0.18, -10.55, 2.6],
  [4.5, 0, -2.6, 2.0], [4.35, 0, -11.9, 0.9], [4.9, 0, -12.55, 2.9],
  [-4.5, 0, -12.1, 1.9], [-4.4, 0, -20.8, 0.2], [4.6, 0, -20.6, 1.5], [4.5, 0, -32.5, 0.7],
] as const;

export function createBarrels(textures: WorldTextures): { mesh: THREE.InstancedMesh; colliders: Collider[] } {
  const r = BARREL_RADIUS;
  const geometry = loft(
    [
      { y: 0, rx: r * 0.82, rz: r * 0.82 },
      { y: BARREL_HEIGHT * 0.25, rx: r * 0.96, rz: r * 0.96 },
      { y: BARREL_HEIGHT * 0.5, rx: r, rz: r },
      { y: BARREL_HEIGHT * 0.75, rx: r * 0.96, rz: r * 0.96 },
      { y: BARREL_HEIGHT, rx: r * 0.82, rz: r * 0.82 },
    ],
    { segments: 16, capTop: true },
  );
  const mesh = new THREE.InstancedMesh(geometry, retroStandard({ map: textures.barrel, roughness: 0.8 }), BARRELS.length);
  const matrix = new THREE.Matrix4();
  const colliders: Collider[] = BARRELS.map(([x, y, z, turn], i) => {
    mesh.setMatrixAt(i, matrix.makeRotationY(turn).setPosition(x, y, z));
    return { shape: 'cylinder', kind: 'wood', x, z, radius: r, minY: y, maxY: y + BARREL_HEIGHT };
  });
  mesh.computeBoundingSphere();
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return { mesh, colliders };
}

const matrix = new THREE.Matrix4();
const position = new THREE.Vector3();
const spin = new THREE.Quaternion();
const step = new THREE.Quaternion();
const unit = new THREE.Vector3(1, 1, 1);
const axis = new THREE.Vector3();

/** A few brittle tangles that blow across the street, then wait out of sight. */
export class Tumbleweeds {
  readonly mesh: THREE.InstancedMesh;
  private readonly weeds = [0, 1, 2].map((i) => ({
    x: -40, z: -8 - i * 11, vx: 0, vz: 0, phase: i * 2.1, wait: 3 + i * 9,
    turn: new THREE.Quaternion(),
  }));

  constructor() {
    const random = seededRandom(15);
    const twigs: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 24; i++) {
      const twig = new THREE.TorusGeometry(0.2 + random() * 0.12, 0.007, 3, 9, 2.4 + random() * 2.6);
      twig.rotateX(random() * 6.28).rotateY(random() * 6.28);
      twig.translate((random() - 0.5) * 0.12, (random() - 0.5) * 0.12, (random() - 0.5) * 0.12);
      twigs.push(twig);
    }
    this.mesh = new THREE.InstancedMesh(
      merge(twigs), retroStandard({ color: 0xa5814f, roughness: 1 }), this.weeds.length,
    );
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  update(dt: number): void {
    for (let i = 0; i < this.weeds.length; i++) {
      const weed = this.weeds[i]!;
      if (weed.wait > 0) {
        weed.wait -= dt;
        if (weed.wait <= 0) {
          weed.x = -4.3;
          weed.z = [-11.8, -21, -30.8][i]! + Math.random() * 0.4;
          weed.vx = 1.5 + Math.random() * 1.2;
          weed.vz = (Math.random() - 0.35) * 0.6;
        }
      } else {
        weed.phase += dt * 4.2;
        const gust = 0.75 + 0.35 * Math.sin(weed.phase * 0.31);
        weed.x += weed.vx * gust * dt;
        weed.z += weed.vz * gust * dt;
        const speed = weed.vx * gust;
        step.setFromAxisAngle(axis.set(weed.vz, 0, -weed.vx).normalize(), (speed * dt) / 0.3);
        weed.turn.premultiply(step);
        if (weed.x > 4.4) weed.wait = 12 + Math.random() * 20;
      }
      const hidden = weed.wait > 0;
      position.set(weed.x, hidden ? -5 : 0.3 + Math.abs(Math.sin(weed.phase)) * 0.16, weed.z);
      this.mesh.setMatrixAt(i, matrix.compose(position, spin.copy(weed.turn), unit));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const MOTE_VERTEX = /* glsl */ `
attribute vec4 aSeed; // xyz in the unit cube, w = phase
uniform float uTime;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = position.xy * 2.0;
  vec3 drift = vec3( uTime * 0.035, sin( uTime * 0.21 + aSeed.w * 6.28 ) * 0.03, uTime * 0.012 );
  vec3 p = fract( aSeed.xyz + drift ) * vec3( 11.0, 4.2, 20.0 ) - vec3( 5.5, 0.0, 17.5 );
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  float size = 0.008 + 0.012 * fract( aSeed.w * 7.0 );
  mv.xy += position.xy * size;
  // Fade in past the lens so nothing pops in front of the player's eyes.
  vAlpha = smoothstep( 0.35, 1.4, - mv.z ) * ( 0.35 + 0.65 * fract( aSeed.w * 13.0 ) )
    * ( 0.6 + 0.4 * sin( uTime * 1.3 + aSeed.w * 40.0 ) );
  gl_Position = projectionMatrix * mv;
}`;

const MOTE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
#include <common>
#include <dithering_pars_fragment>
void main() {
  if ( dot( vUv, vUv ) > 1.0 ) discard;
  gl_FragColor = vec4( vec3( 1.0, 0.78, 0.45 ), vAlpha * 0.6 );
  #include <colorspace_fragment>
  #include <dithering_fragment>
}`;

/** Sunlit dust. Animated entirely on the GPU: one draw call, one float per frame. */
export class DustMotes {
  readonly mesh: THREE.Mesh;
  private readonly time = { value: 0 };

  constructor(count = 260) {
    const random = seededRandom(99);
    const quad = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    const seeds = Float32Array.from({ length: count * 4 }, () => random());
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    geometry.instanceCount = count;
    this.mesh = new THREE.Mesh(
      geometry,
      retrofy(
        new THREE.ShaderMaterial({
          vertexShader: MOTE_VERTEX,
          fragmentShader: MOTE_FRAGMENT,
          uniforms: { uTime: this.time },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
  }

  update(dt: number): void {
    this.time.value += dt;
  }
}
