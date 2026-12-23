import * as THREE from 'three';
import { retrofy } from '../engine/retroMaterial.ts';
import type { VenuePalette } from '../game/config.ts';
import { loft, merge, place, tint } from '../engine/geometry.ts';
import type { Ring } from '../engine/geometry.ts';
import { seededRandom } from '../engine/random.ts';

const VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  // Rotation only: the dome stays centred on each eye, infinitely far away.
  vec4 clip = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
  gl_Position = clip.xyww;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDirection;
uniform vec3 uHaze;
uniform vec3 uDiscColor;
uniform vec2 uDiscEdge;
uniform float uClouds;
uniform float uStars;
varying vec3 vDirection;
#include <common>
#include <dithering_pars_fragment>

float skyHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float skyNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( skyHash( i ), skyHash( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( skyHash( i + vec2( 0.0, 1.0 ) ), skyHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}

void main() {
  vec3 d = normalize( vDirection );
  float height = max( d.y, 0.0 );
  float toSun = max( dot( d, uSunDirection ), 0.0 );

  vec3 color = mix( uHorizon, uZenith, 1.0 - exp( -height * 3.1 ) );
  // Dusty amber band hugging the horizon, strongest on the sun's side.
  color = mix( color, uHorizon * uHaze, exp( -height * 9.0 ) * ( 0.35 + 0.65 * toSun ) );

  if ( uStars > 0.0 ) {
    // One star at most per cell of a grid wrapped round the dome, hidden by haze near the skyline.
    vec2 grid = vec2( atan( d.x, d.z ) * 40.0, d.y * 62.0 );
    vec2 cell = floor( grid );
    float seed = skyHash( cell );
    vec2 off = fract( grid ) - 0.3 - 0.4 * vec2( fract( seed * 57.0 ), fract( seed * 113.0 ) );
    float star = step( 0.93, seed ) * smoothstep( 0.2, 0.05, length( off ) );
    color += vec3( 0.85, 0.9, 1.0 ) * ( star * ( 0.3 + 0.7 * fract( seed * 391.0 ) ) * smoothstep( 0.06, 0.4, height ) * uStars );
  }

  // Long wind-drawn cirrus lit from below.
  vec2 cloudUv = d.xz / ( height + 0.16 );
  float cloud = skyNoise( cloudUv * vec2( 0.7, 2.6 ) ) * 0.6 + skyNoise( cloudUv * vec2( 1.9, 7.0 ) + 7.0 ) * 0.4;
  cloud = smoothstep( 0.52, 0.86, cloud ) * smoothstep( 0.03, 0.2, height ) * 0.55 * uClouds;
  color = mix( color, uSunColor * 0.95, cloud * ( 0.4 + 0.6 * toSun ) );

  color += uSunColor * ( pow( toSun, 9.0 ) * 0.2 + pow( toSun, 90.0 ) * 0.42 );
  color = mix( color, uDiscColor, smoothstep( uDiscEdge.x, uDiscEdge.y, toSun ) );

  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
  #include <dithering_fragment>
}`;

/** The dome is built once; each venue only repaints it. */
export class Sky {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDirection: { value: new THREE.Vector3() },
    uHaze: { value: new THREE.Vector3() },
    uDiscColor: { value: new THREE.Vector3() },
    /** Cosines of the disc's soft rim. */
    uDiscEdge: { value: new THREE.Vector2() },
    uClouds: { value: 1 },
    uStars: { value: 0 },
  };

  constructor() {
    const material = retrofy(
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: this.uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
      }),
      'sky',
    );
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), material);
    this.mesh.frustumCulled = false;
    // After all opaque geometry, so only uncovered pixels pay for it.
    this.mesh.renderOrder = 10;
  }

  paint(palette: VenuePalette): void {
    const u = this.uniforms;
    const spread = palette.disc.size ** 2;
    u.uZenith.value.set(palette.zenith);
    u.uHorizon.value.set(palette.horizon);
    u.uSunColor.value.set(palette.sun);
    u.uSunDirection.value.set(...palette.sunDirection).normalize();
    u.uHaze.value.set(...palette.haze);
    u.uDiscColor.value.set(...palette.disc.color);
    u.uDiscEdge.value.set(1 - spread * 0.00075, 1 - spread * 0.00035);
    u.uClouds.value = palette.clouds;
    u.uStars.value = palette.stars;
  }
}

/** Sandstone buttes: flat silhouettes hazed by hand, beyond the reach of scene fog. */
export function createMesas(material: THREE.Material, palette: VenuePalette): THREE.Mesh {
  const random = seededRandom(91);
  const near = new THREE.Color(palette.mesa);
  const far = new THREE.Color(palette.horizon);
  const shade = new THREE.Color();
  const parts: THREE.BufferGeometry[] = [];
  const buttes = [
    [-150, -420, 60, 74], [-60, -520, 38, 58], [40, -560, 52, 40], [215, -430, 70, 82],
    [320, -300, 80, 60], [-330, -260, 90, 70], [-400, 40, 110, 64], [390, 60, 100, 58],
    [150, 400, 120, 50], [-190, 390, 130, 62], [115, -500, 26, 66],
  ] as const;
  for (const [x, z, radius, height] of buttes) {
    const jitter = () => 0.9 + random() * 0.2;
    const rings: Ring[] = [
      { y: -4, rx: radius * 1.9, rz: radius * 1.6 },
      { y: height * 0.34, rx: radius * 1.22 * jitter(), rz: radius * 1.1 },
      { y: height * 0.42, rx: radius * 1.02, rz: radius * 0.95 },
      { y: height * 0.92, rx: radius * 0.93 * jitter(), rz: radius * 0.9 },
      { y: height, rx: radius * 0.84, rz: radius * 0.8 },
    ];
    const butte = loft(rings, { segments: 14, power: 2.7, capTop: true });
    const haze = THREE.MathUtils.clamp(Math.hypot(x, z) / 700, 0.35, 0.86);
    tint(butte, 0xffffff);
    const color = butte.getAttribute('color');
    const position = butte.getAttribute('position');
    for (let i = 0; i < color.count; i++) {
      const lift = THREE.MathUtils.clamp(position.getY(i) / height, 0, 1);
      shade.copy(far).lerp(near, (1 - haze) * (0.25 + 0.75 * lift));
      // Strata.
      if (Math.floor(lift * 9) % 2) shade.multiplyScalar(0.965);
      color.setXYZ(i, shade.r, shade.g, shade.b);
    }
    parts.push(place(butte, x, 0, z, 0, random() * 3));
  }
  const mesh = new THREE.Mesh(merge(parts), material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
