import type * as THREE from 'three';
import { worldBox } from '../../engine/geometry.ts';
import { AMBER, CHALK, Chalkboard, FAINT } from '../../world/chalkboard.ts';
import { RANGE } from '../config.ts';

const W = 512;
const H = 288;

/** What is chalked up. The mode changes it and calls refresh. */
export interface Slate {
  title: string;
  /** Large, on the left and right. */
  left: string;
  right: string;
  leftLabel: string;
  rightLabel: string;
  note: string;
  reload: string;
  /** The reload line is a new best. */
  proud: boolean;
}

let kept: Readout | null = null;

/** The scorekeeper's board down range. One is kept for the session, so its texture and materials are never remade. */
export class Readout extends Chalkboard<never> {
  readonly slate: Slate = {
    title: '', left: '', right: '', leftLabel: '', rightLabel: '', note: '', reload: '', proud: false,
  };
  protected readonly buttons = [];

  static open(material: THREE.Material): Readout {
    return (kept ??= new Readout(material));
  }

  private constructor(material: THREE.Material) {
    const { x, y, z, turn, width } = RANGE.board;
    const post = (side: number) => worldBox(0.12, 2.9, 0.12, 2, true).translate(side * (width / 2 + 0.05), -0.55, -0.06);
    super(material, width, W, H, 1, [post(-1), post(1)]);
    this.stand(x, y, z, turn);
  }

  protected draw(): void {
    const { slate } = this;
    this.text(slate.title, W / 2, 36, '900 40px', AMBER, 'center', W - 40);
    this.text(slate.leftLabel, W * 0.27, 76, '700 24px', FAINT, 'center');
    this.text(slate.rightLabel, W * 0.73, 76, '700 24px', FAINT, 'center');
    this.text(slate.left, W * 0.27, 126, '900 72px', CHALK, 'center', W * 0.46);
    this.text(slate.right, W * 0.73, 126, '900 72px', CHALK, 'center', W * 0.46);
    this.text(slate.note, W / 2, 195, '700 34px', AMBER, 'center', W - 30);
    this.text(slate.reload, W / 2, 250, '700 28px', slate.proud ? AMBER : CHALK, 'center', W - 30);
  }
}
