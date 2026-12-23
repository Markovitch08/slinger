import * as THREE from 'three';
import { DUEL, PALETTE, RENDER, SUN_DIRECTION } from '../game/config.ts';
import { retroUniforms } from '../engine/retroMaterial.ts';

export function createSun(): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(PALETTE.sun, 6.2);
  const centre = new THREE.Vector3(0, 0, -DUEL.distance * 0.75);
  sun.position.set(...SUN_DIRECTION).normalize().multiplyScalar(70).add(centre);
  sun.target.position.copy(centre);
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

/**
 * Bakes the sky and a dirt floor into a small environment map. It provides all the
 * ambient light, and gives the revolver's steel something golden to reflect.
 */
export function bakeEnvironment(renderer: THREE.WebGLRenderer, sky: THREE.Mesh): THREE.Texture {
  const scene = new THREE.Scene();
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2).translate(0, -2, 0),
    new THREE.MeshBasicMaterial({ color: 0x9a8066, toneMapped: false }),
  );
  const domeForBake = sky.clone();
  scene.add(domeForBake, ground);
  const retro = retroUniforms.uRetroEnabled.value;
  retroUniforms.uRetroEnabled.value = 0;
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.02, 0.1, 100);
  retroUniforms.uRetroEnabled.value = retro;
  generator.dispose();
  ground.geometry.dispose();
  ground.material.dispose();
  return target.texture;
}
