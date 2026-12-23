import * as THREE from 'three';
import { retroUniforms } from '../engine/retroMaterial.ts';
import { DUEL, RENDER } from '../game/config.ts';
import type { VenuePalette } from '../game/config.ts';

export function createSun(): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight();
  sun.target.position.set(0, 0, -DUEL.distance * 0.75);
  sun.target.updateMatrixWorld();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(RENDER.shadowMapSize);
  const box = sun.shadow.camera;
  box.left = -21;
  box.right = 21;
  box.top = 17;
  box.bottom = -14;
  box.near = 10;
  box.far = 120;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  // Hard edges: a low desert sun has almost no penumbra at this scale.
  sun.shadow.radius = 0.8;
  return sun;
}

export function aimSun(sun: THREE.DirectionalLight, palette: VenuePalette): void {
  sun.color.set(palette.sun);
  sun.intensity = palette.sunIntensity;
  sun.position.set(...palette.sunDirection).normalize().multiplyScalar(70).add(sun.target.position);
}

/**
 * Bakes the sky and a patch of ground into a small environment map. It provides all the
 * ambient light, and gives the revolver's steel something golden to reflect.
 */
export class EnvironmentBaker {
  private readonly scene = new THREE.Scene();
  private readonly ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2).translate(0, -2, 0),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
  );
  /** Kept for the session, so a change of venue doesn't recompile its blur shaders. */
  private readonly generator: THREE.PMREMGenerator;
  /** One small map per palette. Re-baking on every visit would stall the headset for nothing. */
  private readonly baked = new Map<VenuePalette, THREE.Texture>();

  constructor(renderer: THREE.WebGLRenderer, sky: THREE.Mesh) {
    this.generator = new THREE.PMREMGenerator(renderer);
    this.scene.add(sky.clone(), this.ground);
  }

  for(palette: VenuePalette): THREE.Texture {
    const known = this.baked.get(palette);
    if (known) return known;
    this.ground.material.color.set(palette.bounce);
    const retro = retroUniforms.uRetroEnabled.value;
    retroUniforms.uRetroEnabled.value = 0;
    const { texture } = this.generator.fromScene(this.scene, 0.02, 0.1, 100);
    retroUniforms.uRetroEnabled.value = retro;
    this.baked.set(palette, texture);
    return texture;
  }
}
