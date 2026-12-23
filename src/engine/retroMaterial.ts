import * as THREE from 'three';
import { DEFAULT_VISUAL_STYLE, RETRO, RIM, VISUAL_STYLES } from '../game/config.ts';
import type { VisualStyle } from '../game/config.ts';

/**
 * Uniform objects shared by reference across every patched material, so switching
 * style is a handful of number writes and never a recompile.
 */
export const retroUniforms = {
  uRetroEnabled: { value: 1 },
  uQuantLevels: { value: 32 },
  uDitherStrength: { value: 0.28 },
  uSkyDitherStrength: { value: 0.38 },
};

let skyDither = VISUAL_STYLES[DEFAULT_VISUAL_STYLE].skyDither;
let skyDitherScale = 1;

/** Dark or steep skies band sooner than a golden one, so each venue scales the style's sky dither. */
export function setSkyDitherScale(scale: number): void {
  skyDitherScale = scale;
  retroUniforms.uSkyDitherStrength.value = skyDither * scale;
}

export function applyRetroStyle(style: VisualStyle): void {
  retroUniforms.uRetroEnabled.value = style.retroEnabled ? 1 : 0;
  retroUniforms.uQuantLevels.value = style.quantLevels;
  retroUniforms.uDitherStrength.value = style.dither;
  skyDither = style.skyDither;
  setSkyDitherScale(skyDitherScale);
}

const RETRO_PARS = /* glsl */ `
uniform float uRetroEnabled;
uniform float uQuantLevels;
uniform float uDitherStrength;

float retroBayer2( vec2 a ) {
  a = mod( floor( a ), 2.0 ); // keep the square small enough to stay exact on tall framebuffers
  return fract( a.x * 0.5 + a.y * a.y * 0.75 );
}
// Ordered 4x4 Bayer threshold, centred on zero: (-0.5, 0.5).
float retroBayer4( vec2 a ) {
  return retroBayer2( 0.5 * a ) * 0.25 + retroBayer2( a ) + 0.03125 - 0.5;
}
vec3 retroQuantize( vec3 color, vec2 fragCoord ) {
  float steps = uQuantLevels - 1.0;
  float offset = retroBayer4( fragCoord ) * uDitherStrength * ${RETRO.ditherSpread.toFixed(3)};
  vec3 scaled = clamp( color, 0.0, 1.0 ) * steps + offset;
  vec3 base = floor( scaled );
  vec3 snapped = base + smoothstep( 0.5 - ${RETRO.softness.toFixed(3)}, 0.5 + ${RETRO.softness.toFixed(3)}, scaled - base );
  return clamp( snapped / steps, 0.0, 1.0 );
}
`;

/** dithering_fragment is the last chunk: colour is already tonemapped, sRGB and fogged. */
const RETRO_APPLY = /* glsl */ `
#include <dithering_fragment>
if ( uRetroEnabled > 0.5 ) gl_FragColor.rgb = retroQuantize( gl_FragColor.rgb, gl_FragCoord.xy );
`;

export type RetroVariant = 'world' | 'sky' | 'rim';

type ShaderLike = {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
};

const rimUniforms = {
  uRimColor: { value: new THREE.Color() },
  uRimStrength: { value: RIM.strength },
  uTellColor: { value: new THREE.Color() },
  uTellStrength: { value: RIM.tell },
  uRimSun: { value: new THREE.Vector3(0, 0, -1) },
};

/** Matches the backlight on figures to the light they stand in. */
export function setBacklight(
  rim: number, tell: number, sunDirection: readonly [number, number, number],
): void {
  rimUniforms.uRimColor.value.set(rim);
  rimUniforms.uTellColor.value.set(tell);
  rimUniforms.uRimSun.value.set(...sunDirection).normalize();
}

function patch(shader: ShaderLike, variant: RetroVariant): void {
  shader.uniforms.uRetroEnabled = retroUniforms.uRetroEnabled;
  shader.uniforms.uQuantLevels = retroUniforms.uQuantLevels;
  shader.uniforms.uDitherStrength =
    variant === 'sky' ? retroUniforms.uSkyDitherStrength : retroUniforms.uDitherStrength;

  let fragment = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${RETRO_PARS}`)
    .replace('#include <dithering_fragment>', RETRO_APPLY);

  if (variant === 'rim') {
    // Backlight that keeps a silhouette legible against a hazy horizon at duel range.
    Object.assign(shader.uniforms, rimUniforms);
    fragment = fragment
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform vec3 uRimSun;\nuniform vec3 uTellColor;\nuniform float uTellStrength;\nvarying float vTell;',
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        float rimFacing = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
        float rimSun = clamp( dot( normal, normalize( ( viewMatrix * vec4( uRimSun, 0.0 ) ).xyz ) ) * 0.8 + 0.35, 0.0, 1.0 );
        outgoingLight += uRimColor * ( uRimStrength * rimSun * pow( rimFacing, 3.5 ) );
        // Hands and gun barrel: a tighter glint on every edge, not just the sunlit side.
        outgoingLight += uTellColor * ( vTell * uTellStrength * pow( rimFacing, 2.2 ) );
        #include <opaque_fragment>`,
      );
    // aTell marks those vertices. Geometry without the attribute reads it as zero.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTell;\nvarying float vTell;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTell = aTell;');
  }
  shader.fragmentShader = fragment;
}

/**
 * Adds dither and quantisation to any material whose shader includes the `common`
 * and `dithering_fragment` chunks. The cache key is stable per variant, so three.js
 * shares one compiled program between all materials with the same features.
 */
export function retrofy<T extends THREE.Material>(material: T, variant: RetroVariant = 'world'): T {
  material.onBeforeCompile = (shader) => patch(shader, variant);
  material.customProgramCacheKey = () => `retro-${variant}-v2`;
  return material;
}

export function retroStandard(
  params: THREE.MeshStandardMaterialParameters,
  variant: RetroVariant = 'world',
): THREE.MeshStandardMaterial {
  return retrofy(new THREE.MeshStandardMaterial(params), variant);
}
