import type * as THREE from 'three';
import { AMBER, CHALK, Chalkboard, FAINT } from './chalkboard.ts';
import type { BoardButton } from './chalkboard.ts';
import { boxCollider } from './colliders.ts';

export interface ModeEntry {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  /** Personal bests, read again on every repaint. */
  record(): string;
}

const WIDTH = 2.06;
const PIXELS = { w: 768, h: 512 } as const;
/** Hung between the saloon's first two porch posts, turned to the street. */
const AT = { x: -5.12, y: 1.72, z: -1.99 } as const;

/** Main Street includes this among its colliders. */
export const MODE_BOARD_COLLIDER = boxCollider('wood', 0.1, 1.5, WIDTH + 0.2, AT.x, AT.y, AT.z);

/** The saloon's bill of fare: what to play tonight, and your best at each. */
export class ModeBoard extends Chalkboard<string> {
  protected readonly buttons: readonly BoardButton<string>[];
  private readonly entries: readonly ModeEntry[];
  private current = '';
  private shown = '';

  constructor(material: THREE.Material, entries: readonly ModeEntry[]) {
    super(material, WIDTH, PIXELS.w, PIXELS.h, 9, []);
    this.entries = entries;
    this.buttons = entries.map(({ id }, i) => ({ x: 24, y: 92 + i * 103, w: PIXELS.w - 48, h: 92, action: id }));
    this.stand(AT.x, AT.y, AT.z, Math.PI / 2);
  }

  setCurrent(id: string): void {
    // Called on every phase of a duel, the bell included: no moment to upload an unchanged board.
    const shown = id + this.entries.map((entry) => entry.record()).join();
    if (shown === this.shown) return;
    this.shown = shown;
    this.current = id;
    this.refresh();
  }

  protected draw(): void {
    this.text('PICK YOUR TROUBLE', PIXELS.w / 2, 48, '900 52px', AMBER, 'center');
    this.entries.forEach((entry, i) => {
      const button = this.buttons[i]!;
      const lit = entry.id === this.current;
      const ink = this.box(button, lit);
      this.text(entry.name, button.x + 18, button.y + 31, '900 36px', ink, 'left', 400);
      this.text(entry.blurb, button.x + 18, button.y + 68, '25px', lit ? ink : FAINT, 'left', button.w - 36);
      this.text(entry.record(), button.x + button.w - 18, button.y + 31, '700 25px', lit ? ink : CHALK, 'right', 300);
    });
  }
}
