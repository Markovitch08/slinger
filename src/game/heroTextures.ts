import * as THREE from 'three';
import { crisp, makeCanvas, mixRgb, paintPixels, pixelTexture, scaleRgb, tileNoise } from '../engine/proceduralTexture.ts';
import type { RGB } from '../engine/proceduralTexture.ts';
import { seededRandom } from '../engine/random.ts';

const SIZE = 256;

/** Blued steel: faint mottling, drag scratches and bright holster wear. */
function steel(): THREE.CanvasTexture {
  const mottle = tileNoise(SIZE, 12, 101);
  const fine = tileNoise(SIZE, 96, 102);
  const ctx = makeCanvas(SIZE);
  paintPixels(ctx, 0, 0, SIZE, SIZE, (x, y) =>
    scaleRgb(mixRgb([178, 186, 198], [224, 214, 200], mottle(x, y)), 0.82 + fine(x * 0.3, y) * 0.24),
  );
  const random = seededRandom(103);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = random() > 0.45 ? 'rgba(255,246,228,0.5)' : 'rgba(58,56,60,0.45)';
    ctx.fillRect(Math.floor(random() * SIZE), Math.floor(random() * SIZE), 6 + random() * 34, 1);
  }
  return crisp(new THREE.CanvasTexture(ctx.canvas)) as THREE.CanvasTexture;
}

/** Oiled walnut, figure running up v, with a chequered band where the palm sits. */
function walnut(): THREE.CanvasTexture {
  const figure = tileNoise(SIZE, 10, 111);
  const pore = tileNoise(SIZE, 128, 112);
  return pixelTexture(SIZE, (x, y) => {
    const wave = Math.sin((x + figure(x, y * 0.5) * 46) * 0.34) * 0.5 + 0.5;
    let c = mixRgb([74, 40, 22], [146, 86, 48], wave * 0.7 + figure(x * 2, y) * 0.3);
    c = scaleRgb(c, 0.8 + pore(x, y * 0.15) * 0.34);
    if (y > 78 && y < 190 && ((x + y) % 8 === 0 || (x - y + SIZE) % 8 === 0)) c = scaleRgb(c, 0.6);
    return c;
  });
}

type Rect = readonly [number, number, number, number];

/** The outlaw's 256px sheet, as UV rectangles inset to stop mipmaps bleeding across. */
const INSET = 5 / SIZE;
const rect = (u: number, v: number): Rect => [u + INSET, v + INSET, u + 0.5 - INSET, v + 0.5 - INSET];
export const ATLAS = {
  duster: rect(0, 0.5),
  face: rect(0.5, 0.5),
  leather: rect(0, 0),
  denim: rect(0.5, 0),
} as const;

function outlawSheet(): THREE.CanvasTexture {
  const ctx = makeCanvas(SIZE);
  const half = SIZE / 2;
  const stain = tileNoise(half, 7, 121);
  const weave = tileNoise(half, 64, 122);

  // Duster: heavy canvas, dust caked towards the hem (low v = bottom of the quadrant).
  paintPixels(ctx, 0, 0, half, half, (x, y) => {
    let c: RGB = mixRgb([150, 122, 92], [184, 154, 118], stain(x, y));
    c = mixRgb(c, [200, 162, 118], Math.max(0, (y - 80) / 48) * 0.5);
    const thread = (x % 2 === 0 ? 0.95 : 1.03) * (y % 2 === 0 ? 0.96 : 1.02);
    const seam = x === 32 || x === 96 ? 0.6 : 1;
    return scaleRgb(c, (0.84 + weave(x, y) * 0.24) * thread * seam);
  });

  // Leather: also used for the gun belt, boots, hat and the player's gloves.
  paintPixels(ctx, 0, half, half, half, (x, y) => {
    const crease = Math.abs(stain(x * 2, y * 2) - 0.5) < 0.03 ? 0.84 : 1;
    const stitch = (y === 10 || y === 117) && x % 5 < 3 ? 1.7 : 1;
    return scaleRgb(mixRgb([118, 86, 62], [156, 116, 84], stain(x, y)), (0.82 + weave(x, y) * 0.3) * crease * stitch);
  });

  paintPixels(ctx, half, half, half, half, (x, y) => {
    const twill = (x + y) % 4 === 0 ? 0.82 : 1;
    return scaleRgb(mixRgb([112, 112, 118], [150, 146, 142], stain(x, y)), (0.84 + weave(x, y) * 0.26) * twill);
  });

  // Face: x = 64 is dead ahead, canvas y runs from crown (0) to neck (128).
  paintPixels(ctx, half, 0, half, half, (x, y) => {
    const off = Math.abs(x - 64);
    const skin = mixRgb([176, 118, 82], [204, 146, 104], weave(x, y) * 0.5 + stain(x, y) * 0.5);
    if (off > 25 && y < 74) return scaleRgb([58, 40, 30], 0.75 + weave(x, y) * 0.5); // hair
    if (y > 74 && (off > 13 || y > 92)) return scaleRgb(mixRgb(skin, [92, 66, 50], 0.6), 0.95); // stubble
    return scaleRgb(skin, 1 - off * 0.008);
  });
  const px = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(half + x, y, w, h);
  };
  for (const s of [-1, 1]) {
    const eye = 64 + s * 9;
    px('#5e3826', eye - 6, 49, 12, 9); // deep-set socket
    px('#e8dcc4', eye - 3, 52, 7, 3);
    px('#1c120c', eye - 1, 52, 3, 3);
    px('#3a261b', eye - 7, 45, 14, 4); // brow
    px('#8a5438', 64 + s * 17 - 1, 62, 2, 12); // cheek line
  }
  px('#8f5a3e', 60, 66, 8, 2);
  px('#3a261b', 51, 73, 26, 6); // moustache
  px('#3a261b', 48, 76, 6, 10);
  px('#3a261b', 74, 76, 6, 10);
  px('#6b3528', 58, 81, 12, 2);
  return crisp(new THREE.CanvasTexture(ctx.canvas), false) as THREE.CanvasTexture;
}

/** Striped canvas, faded and rain-stained. The stripes run down v. */
function cloth(): THREE.CanvasTexture {
  const size = 128;
  const weave = tileNoise(size, 64, 121);
  const stain = tileNoise(size, 6, 122);
  return pixelTexture(size, (x, y) => {
    const stripe: RGB = Math.floor(x / 16) % 2 === 0 ? [150, 62, 42] : [214, 192, 150];
    const c = mixRgb(stripe, [140, 112, 82], stain(x, y) * 0.45);
    return scaleRgb(c, (0.86 + weave(x, y) * 0.22) * ((x + y) % 2 === 0 ? 1 : 0.95));
  });
}

export function createHeroTextures() {
  return { steel: steel(), walnut: walnut(), outlaw: outlawSheet(), cloth: cloth() };
}

export type HeroTextures = ReturnType<typeof createHeroTextures>;
