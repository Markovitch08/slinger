import * as THREE from 'three';
import { seededRandom } from './random.ts';

export type RGB = readonly [number, number, number];

/** Crisp texels up close, mipmapped at range so distant boards don't shimmer. */
export function crisp(texture: THREE.Texture, repeat = true): THREE.Texture {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  return texture;
}

export function makeCanvas(width: number, height = width): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is unavailable');
  return ctx;
}

/** Runs `shade` for every texel of a region. Channels are 0-255 and get clamped. */
export function paintPixels(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  width: number,
  height: number,
  shade: (x: number, y: number) => RGB,
): void {
  const image = ctx.createImageData(width, height);
  let i = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = shade(x, y);
      image.data[i++] = c[0];
      image.data[i++] = c[1];
      image.data[i++] = c[2];
      image.data[i++] = 255;
    }
  }
  ctx.putImageData(image, x0, y0);
}

export function pixelTexture(
  size: number,
  shade: (x: number, y: number) => RGB,
  repeat = true,
): THREE.CanvasTexture {
  const ctx = makeCanvas(size);
  paintPixels(ctx, 0, 0, size, size, shade);
  return crisp(new THREE.CanvasTexture(ctx.canvas), repeat) as THREE.CanvasTexture;
}

/** Tileable value noise over a `size` texel square with `cells` lattice cells per side. */
export function tileNoise(size: number, cells: number, seed: number): (x: number, y: number) => number {
  const random = seededRandom(seed);
  const lattice = Float32Array.from({ length: cells * cells }, () => random());
  const at = (x: number, y: number) => lattice[(y % cells) * cells + (x % cells)]!;
  return (px, py) => {
    const fx = ((((px % size) + size) % size) / size) * cells;
    const fy = ((((py % size) + size) % size) / size) * cells;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const tx = fx - x;
    const ty = fy - y;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const top = at(x, y) + (at(x + 1, y) - at(x, y)) * sx;
    const bottom = at(x, y + 1) + (at(x + 1, y + 1) - at(x, y + 1)) * sx;
    return top + (bottom - top) * sy;
  };
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scaleRgb(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k];
}
