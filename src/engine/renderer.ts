import * as THREE from 'three';
import { RENDER } from '../game/config.ts';
import type { VisualStyle } from '../game/config.ts';

/**
 * The only place a renderer is constructed. A WebGPU experiment should only need to
 * replace this file and the shader patches in retroMaterial.ts.
 */
export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = RENDER.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.xr.enabled = true;
  return renderer;
}

/**
 * Sizes the desktop buffer: a smaller internal resolution, blown up by CSS with
 * nearest-neighbour sampling. Must not run while an XR session owns the framebuffer.
 */
export function applyDesktopResolution(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  style: VisualStyle,
): void {
  if (renderer.xr.isPresenting) return;
  const ratio = Math.min(window.devicePixelRatio || 1, style.desktopDprCap) * style.desktopScale;
  renderer.setPixelRatio(ratio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.domElement.style.imageRendering = style.desktopScale < 1 ? 'pixelated' : 'auto';
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
}
