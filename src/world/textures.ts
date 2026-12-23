import * as THREE from 'three';
import {
  crisp, makeCanvas, mixRgb, paintPixels, pixelTexture, scaleRgb, tileNoise,
} from '../engine/proceduralTexture.ts';
import type { RGB } from '../engine/proceduralTexture.ts';
import { seededRandom } from '../engine/random.ts';

const SIZE = 128;

/** Sun-bleached boards, eight to a tile, grain running along u. */
function planks(): THREE.Texture {
  const random = seededRandom(7);
  const rows = 8;
  const rowHeight = SIZE / rows;
  const tone = Array.from({ length: rows }, () => 0.8 + random() * 0.34);
  const seam = Array.from({ length: rows }, () => Math.floor(random() * SIZE));
  const shift = Array.from({ length: rows }, () => Math.floor(random() * SIZE));
  const grain = tileNoise(SIZE, 64, 11);
  const stain = tileNoise(SIZE, 8, 12);
  return pixelTexture(SIZE, (x, y) => {
    const row = Math.floor(y / rowHeight);
    const inRow = y % rowHeight;
    // Stretch the noise along the board so it reads as grain, not speckle.
    const g = grain((x + shift[row]!) * 0.125, y * 2 + row * 5);
    let c: RGB = mixRgb([146, 118, 88], [196, 170, 134], g);
    c = mixRgb(c, [106, 80, 58], stain(x + shift[row]!, y * 2) * 0.5);
    let k = tone[row]!;
    if (inRow === 0) k *= 0.32;
    else if (inRow === 1) k *= 1.14;
    else if (inRow === rowHeight - 1) k *= 0.7;
    const fromSeam = (x - seam[row]! + SIZE) % SIZE;
    if (fromSeam === 0) k *= 0.4;
    // Two rusted nail heads either side of each butt joint.
    if ((fromSeam === 3 || fromSeam === SIZE - 3) && (inRow === 4 || inRow === 11)) return [62, 40, 28];
    return scaleRgb(c, k);
  });
}

function dirt(): THREE.Texture {
  const coarse = tileNoise(SIZE, 8, 21);
  const mid = tileNoise(SIZE, 24, 22);
  const random = seededRandom(23);
  const speck = Float32Array.from({ length: SIZE * SIZE }, () => random());
  return pixelTexture(SIZE, (x, y) => {
    const s = speck[y * SIZE + x]!;
    let c = mixRgb([132, 94, 64], [196, 154, 112], coarse(x, y) * 0.55 + mid(x, y) * 0.45);
    if (s > 0.992) c = [202, 172, 136];
    else if (s < 0.012) c = [112, 80, 56];
    return scaleRgb(c, 0.9 + s * 0.18);
  });
}

function adobe(): THREE.Texture {
  const blotch = tileNoise(SIZE, 6, 31);
  const trowel = tileNoise(SIZE, 32, 32);
  const random = seededRandom(33);
  const ctx = makeCanvas(SIZE);
  paintPixels(ctx, 0, 0, SIZE, SIZE, (x, y) => {
    const c = mixRgb([188, 142, 102], [220, 178, 134], blotch(x, y) * 0.65 + trowel(x, y * 3) * 0.35);
    return scaleRgb(c, 0.95 + random() * 0.07);
  });
  // Plaster cracks, wandering downwards.
  ctx.fillStyle = 'rgba(96, 62, 42, 0.75)';
  for (let i = 0; i < 5; i++) {
    let x = random() * SIZE;
    let y = random() * SIZE;
    const length = 14 + random() * 26;
    for (let step = 0; step < length; step++) {
      ctx.fillRect(Math.floor(x + SIZE) % SIZE, Math.floor(y) % SIZE, 1, 1);
      x += (random() - 0.5) * 2.4;
      y += 0.5 + random();
    }
  }
  return crisp(new THREE.CanvasTexture(ctx.canvas));
}

function shingles(): THREE.Texture {
  const random = seededRandom(41);
  const tone = Array.from({ length: 256 }, () => 0.62 + random() * 0.5);
  const grain = tileNoise(SIZE, 64, 42);
  return pixelTexture(SIZE, (x, y) => {
    const row = Math.floor(y / 16);
    const sx = (x + (row % 2) * 8) % SIZE;
    const k = tone[(row * 8 + Math.floor(sx / 16)) % 256]!;
    const edge = y % 16 === 0 ? 0.42 : sx % 16 === 0 ? 0.55 : 1;
    return scaleRgb(mixRgb([112, 84, 62], [150, 118, 88], grain(x * 2, y * 0.3)), k * edge);
  });
}

/** Staves run up v; four iron hoops cross them. */
function barrel(): THREE.Texture {
  const random = seededRandom(51);
  const tone = Array.from({ length: 16 }, () => 0.78 + random() * 0.36);
  const grain = tileNoise(SIZE, 64, 52);
  const hoops = [12, 38, 86, 112];
  return pixelTexture(SIZE, (x, y) => {
    for (const hoop of hoops) {
      const d = y - hoop;
      if (d >= 0 && d < 6) {
        const c = mixRgb([66, 58, 54], [124, 88, 62], grain(x, y * 4));
        return scaleRgb(c, d === 0 ? 1.5 : d === 5 ? 0.5 : 1);
      }
      if (d === 6) return [48, 32, 22];
    }
    const c = mixRgb([112, 72, 44], [158, 108, 68], grain(x * 2, y * 0.2));
    return scaleRgb(c, tone[Math.floor(x / 8)]! * (x % 8 === 0 ? 0.5 : 1));
  });
}

export const SIGNS = ['SALOON', 'GENERAL STORE', 'SHERIFF', 'HOTEL', 'BANK', 'ASSAY OFFICE', 'UNDERTAKER', 'LIVERY'] as const;
export type SignName = (typeof SIGNS)[number];

/** All shop signs share one sheet: four 128x32 rows stacked in each of two 128px tiles. */
function signs(): THREE.Texture {
  const width = SIZE * 2;
  const rowHeight = SIZE / 4;
  const ctx = makeCanvas(width, SIZE);
  const grain = tileNoise(width, 64, 61);
  paintPixels(ctx, 0, 0, width, SIZE, (x, y) => {
    const dark = Math.floor(y / rowHeight) % 2 === (x < SIZE ? 0 : 1);
    const base: RGB = dark ? [70, 34, 24] : [212, 188, 142];
    return scaleRgb(base, 0.78 + grain(x * 0.5, y * 4) * 0.34);
  });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  SIGNS.forEach((name, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    ctx.strokeStyle = ctx.fillStyle = row % 2 === col ? '#e6bd6a' : '#4a2418';
    ctx.lineWidth = 1;
    ctx.strokeRect(col * SIZE + 3.5, row * rowHeight + 3.5, SIZE - 7, rowHeight - 7);
    ctx.font = `900 ${name.length > 9 ? 15 : 20}px Rockwell, "Roboto Slab", Georgia, serif`;
    ctx.fillText(name, col * SIZE + SIZE / 2, (row + 0.5) * rowHeight + 1, SIZE - 14);
  });
  return crisp(new THREE.CanvasTexture(ctx.canvas), false);
}

export function signRect(name: SignName): [number, number, number, number] {
  const i = SIGNS.indexOf(name);
  const u = (i % 2) / 2;
  const v = 1 - (Math.floor(i / 2) + 1) / 4;
  return [u, v, u + 0.5, v + 0.25];
}

export function createWorldTextures() {
  return {
    planks: planks(),
    dirt: dirt(),
    adobe: adobe(),
    shingles: shingles(),
    barrel: barrel(),
    signs: signs(),
  };
}

export type WorldTextures = ReturnType<typeof createWorldTextures>;
