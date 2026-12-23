import * as THREE from 'three';
import { retrofy } from './retroMaterial.ts';

const VERTEX = /* glsl */ `
attribute vec4 aCentre; // xyz, size
attribute vec4 aColor;  // rgb, opacity
attribute float aGlow;  // 1 = additive
varying vec2 vUv;
varying vec4 vColor;
varying float vGlow;
#include <common>
void main() {
  vUv = position.xy * 2.0;
  vColor = aColor;
  vGlow = aGlow;
  // Expanding in view space faces each eye correctly in stereo.
  vec4 mv = viewMatrix * vec4( aCentre.xyz, 1.0 );
  mv.xy += position.xy * aCentre.w;
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vGlow;
#include <common>
#include <dithering_pars_fragment>
void main() {
  float d = dot( vUv, vUv );
  if ( d > 1.0 ) discard;
  float alpha = vColor.a * mix( 1.0 - d, 1.0 - d * d, vGlow );
  gl_FragColor = vec4( vColor.rgb, 1.0 );
  #include <colorspace_fragment>
  #include <dithering_fragment>
  // Premultiplied output: one draw call covers both soft dust and additive sparks.
  gl_FragColor = vec4( gl_FragColor.rgb * alpha, alpha * ( 1.0 - vGlow ) );
}`;

const CAPACITY = 320;

/** Fixed-size pool of camera-facing puffs and sparks in a single draw call. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly centre = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly color = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly glow = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1);
  private readonly velocity = new Float32Array(CAPACITY * 3);
  private readonly life = new Float32Array(CAPACITY);
  private readonly maxLife = new Float32Array(CAPACITY);
  private readonly growth = new Float32Array(CAPACITY);
  private readonly gravity = new Float32Array(CAPACITY);
  private readonly drag = new Float32Array(CAPACITY);
  private readonly opacity = new Float32Array(CAPACITY);
  private next = 0;
  private alive = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.centre.setUsage(THREE.DynamicDrawUsage);
    this.color.setUsage(THREE.DynamicDrawUsage);
    this.glow.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aCentre', this.centre);
    this.geometry.setAttribute('aColor', this.color);
    this.geometry.setAttribute('aGlow', this.glow);
    this.geometry.instanceCount = CAPACITY;
    const material = retrofy(
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  private spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    size: number, growth: number, life: number,
    gravity: number, drag: number,
    r: number, g: number, b: number, opacity: number, glow: number,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % CAPACITY;
    if (this.life[i]! <= 0) this.alive++;
    this.centre.setXYZW(i, x, y, z, size);
    this.color.setXYZW(i, r, g, b, glow > 0.5 ? opacity : 0);
    this.glow.setX(i, glow);
    this.velocity[i * 3] = vx;
    this.velocity[i * 3 + 1] = vy;
    this.velocity[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life;
    this.growth[i] = growth;
    this.gravity[i] = gravity;
    this.drag[i] = drag;
    this.opacity[i] = opacity;
  }

  /** Dust knocked off a surface, thrown along its normal. */
  dust(p: THREE.Vector3, n: THREE.Vector3, r: number, g: number, b: number, count = 9): void {
    for (let i = 0; i < count; i++) {
      const speed = 0.5 + Math.random() * 1.7;
      this.spawn(
        p.x, p.y, p.z,
        n.x * speed + (Math.random() - 0.5) * 1.1,
        n.y * speed + Math.random() * 0.9,
        n.z * speed + (Math.random() - 0.5) * 1.1,
        0.08 + Math.random() * 0.1, 0.55 + Math.random() * 0.5, 0.7 + Math.random() * 0.8,
        0.25, 2.4, r, g, b, 0.55, 0,
      );
    }
  }

  sparks(p: THREE.Vector3, n: THREE.Vector3, count = 14): void {
    for (let i = 0; i < count; i++) {
      const speed = 2 + Math.random() * 5;
      this.spawn(
        p.x, p.y, p.z,
        n.x * speed + (Math.random() - 0.5) * 5,
        n.y * speed + Math.random() * 3,
        n.z * speed + (Math.random() - 0.5) * 5,
        0.02 + Math.random() * 0.03, -0.03, 0.18 + Math.random() * 0.35,
        9.8, 1.2, 1, 0.72, 0.28, 1, 1,
      );
    }
  }

  muzzle(p: THREE.Vector3, d: THREE.Vector3): void {
    for (let i = 0; i < 5; i++) {
      const k = i / 4;
      this.spawn(
        p.x + d.x * k * 0.16, p.y + d.y * k * 0.16, p.z + d.z * k * 0.16,
        d.x * 2, d.y * 2, d.z * 2,
        0.13 - k * 0.07, 0.3, 0.075, 0, 0, 1, 0.78 - k * 0.22, 0.36 - k * 0.2, 0.85, 1,
      );
    }
    for (let i = 0; i < 12; i++) {
      const speed = 0.6 + Math.random() * 3.2;
      this.spawn(
        p.x, p.y, p.z,
        d.x * speed + (Math.random() - 0.5) * 0.5,
        d.y * speed + (Math.random() - 0.2) * 0.5,
        d.z * speed + (Math.random() - 0.5) * 0.5,
        0.05 + Math.random() * 0.05, 0.35 + Math.random() * 0.3, 0.6 + Math.random() * 0.9,
        -0.35, 3.2, 0.62, 0.55, 0.47, 0.34, 0,
      );
    }
  }

  /** Drops every puff and spark at once. */
  clear(): void {
    this.life.fill(0);
    (this.centre.array as Float32Array).fill(0);
    this.centre.needsUpdate = true;
    this.next = this.alive = 0;
    this.mesh.visible = false;
  }

  update(dt: number): void {
    if (this.alive === 0) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    const centre = this.centre.array as Float32Array;
    const color = this.color.array as Float32Array;
    const glow = this.glow.array as Float32Array;
    for (let i = 0; i < CAPACITY; i++) {
      if (this.life[i]! <= 0) continue;
      const left = (this.life[i]! -= dt);
      const c = i * 4;
      if (left <= 0) {
        centre[c + 3] = 0;
        this.alive--;
        continue;
      }
      const v = i * 3;
      const damp = Math.exp(-this.drag[i]! * dt);
      this.velocity[v]! *= damp;
      this.velocity[v + 1] = this.velocity[v + 1]! * damp - this.gravity[i]! * dt;
      this.velocity[v + 2]! *= damp;
      centre[c]! += this.velocity[v]! * dt;
      centre[c + 1] = Math.max(0.01, centre[c + 1]! + this.velocity[v + 1]! * dt);
      centre[c + 2]! += this.velocity[v + 2]! * dt;
      centre[c + 3] = Math.max(0.004, centre[c + 3]! + this.growth[i]! * dt);
      // Smoke and dust bloom in over a few frames, so they never grey out the flash.
      const age = this.maxLife[i]! - left;
      const bloom = glow[i]! > 0.5 ? 1 : Math.min(1, Math.max(0, age - 0.05) * 9);
      color[c + 3] = this.opacity[i]! * bloom * (left / this.maxLife[i]!);
    }
    this.centre.needsUpdate = true;
    this.color.needsUpdate = true;
    this.glow.needsUpdate = true;
  }
}
