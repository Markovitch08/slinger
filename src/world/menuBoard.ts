import * as THREE from 'three';
import { worldBox } from '../engine/geometry.ts';
import type { Settings } from '../engine/settings.ts';
import { VISUAL_STYLES } from '../game/config.ts';
import type { VisualStyleId } from '../game/config.ts';
import { AMBER, CHALK, Chalkboard, FAINT } from './chalkboard.ts';
import type { BoardButton } from './chalkboard.ts';
import type { Collider } from './colliders.ts';

export type MenuAction =
  | { type: 'primary' }
  | { type: 'town' }
  | { type: 'style'; value: VisualStyleId }
  | { type: 'hammer'; value: Settings['hammerMode'] }
  | { type: 'hand'; value: Settings['gunHand'] }
  | { type: 'reload'; quick: boolean }
  | { type: 'option'; index: number };

/** A button that belongs to the running mode. `active` lights it, for toggles. */
export interface MenuOption {
  readonly id: string;
  readonly label: string;
  readonly active?: boolean;
}

export interface MenuState {
  settings: Settings;
  title: string;
  /** The big button. */
  primary: string;
  /** Up to three. */
  options: readonly MenuOption[];
  /** Score lines under the buttons. */
  lines: readonly [string, string];
  /** Away from Main Street, so the board offers the way back. */
  away: boolean;
  /** The new style's resolution can't apply until VR is re-entered. */
  scalePending: boolean;
}

type Button = BoardButton<MenuAction>;

const SIZE = 512;
const WIDTH = 1.04;
const REACH = 4.5;
const HALF = WIDTH / 2;

const FIXED: readonly Button[] = [
  { x: 96, y: 74, w: 320, h: 48, action: { type: 'primary' } },
  ...(Object.keys(VISUAL_STYLES) as VisualStyleId[]).map((value, i) => ({
    x: 24 + i * 157, y: 154, w: 150, h: 38, action: { type: 'style', value } as const,
  })),
  { x: 24, y: 236, w: 104, h: 38, action: { type: 'hammer', value: 'manual' } },
  { x: 134, y: 236, w: 132, h: 38, action: { type: 'hammer', value: 'cockAndFire' } },
  { x: 290, y: 236, w: 96, h: 38, action: { type: 'hand', value: 'left' } },
  { x: 392, y: 236, w: 96, h: 38, action: { type: 'hand', value: 'right' } },
  { x: 24, y: 306, w: 104, h: 38, action: { type: 'reload', quick: false } },
  { x: 134, y: 306, w: 132, h: 38, action: { type: 'reload', quick: true } },
];
const TOWN: Button = { x: 290, y: 306, w: 198, h: 38, action: { type: 'town' } };
const OPTIONS: readonly Button[] = [0, 1, 2].map((index) => ({
  x: 24 + index * 157, y: 366, w: 150, h: 38, action: { type: 'option', index },
}));

/** The settings chalkboard. It stands in every venue, so the way back to town is always in reach. */
export class MenuBoard extends Chalkboard<MenuAction> {
  /** The panel stands at an angle, so a row of thin posts fits it better than a box. */
  readonly colliders: readonly Collider[];
  private readonly state: MenuState;
  private live: readonly Button[] = FIXED;

  constructor(material: THREE.Material, state: MenuState) {
    super(material, WIDTH, SIZE, SIZE, REACH, [
      worldBox(0.1, 2.1, 0.1, 2, true).translate(-HALF - 0.04, -0.46, -0.05),
      worldBox(0.1, 2.1, 0.1, 2, true).translate(HALF + 0.04, -0.46, -0.05),
    ]);
    this.state = state;
    this.stand(-1.58, 1.42, -1.96, 0.68);
    this.colliders = [-0.45, -0.15, 0.15, 0.45].map((along) => {
      const at = this.group.localToWorld(new THREE.Vector3(along, 0, 0));
      return { shape: 'cylinder', kind: 'wood', x: at.x, z: at.z, radius: 0.15, minY: 0.86, maxY: 2.02 };
    });
  }

  override refresh(): void {
    super.refresh();
    const { away, options } = this.state;
    this.live = [...FIXED, ...(away ? [TOWN] : []), ...OPTIONS.slice(0, options.length)];
  }

  protected get buttons(): readonly Button[] {
    return this.live;
  }

  private label(action: MenuAction): string {
    switch (action.type) {
      case 'primary':
        return this.state.primary;
      case 'town':
        return 'Back to Town';
      case 'style':
        return VISUAL_STYLES[action.value].label;
      case 'hammer':
        return action.value === 'manual' ? 'Manual' : 'Cock & Fire';
      case 'hand':
        return action.value === 'left' ? 'Left' : 'Right';
      case 'reload':
        return action.quick ? 'Quick' : 'By Hand';
      case 'option':
        return this.state.options[action.index]!.label;
    }
  }

  private isLit(action: MenuAction): boolean {
    const { settings, options } = this.state;
    switch (action.type) {
      case 'primary':
        return true;
      case 'town':
        return false;
      case 'style':
        return action.value === settings.visualStyle;
      case 'hammer':
        return action.value === settings.hammerMode;
      case 'hand':
        return action.value === settings.gunHand;
      case 'reload':
        return action.quick === settings.quickReload;
      case 'option':
        return options[action.index]!.active ?? false;
    }
  }

  protected draw(ctx: CanvasRenderingContext2D): void {
    const { state } = this;
    this.text(state.title, SIZE / 2, 40, '900 46px', AMBER, 'center', SIZE - 40);
    const heading = (text: string, x: number, y: number) => this.text(text, x, y, '700 20px', CHALK, 'left');
    heading('Visual Style', 24, 140);
    heading('Hammer', 24, 222);
    heading('Gun Hand', 290, 222);
    heading('Reload', 24, 292);

    for (const button of this.live) {
      const ink = this.box(button, this.isLit(button.action));
      const size = button.action.type === 'primary' ? 30 : 21;
      this.text(this.label(button.action), button.x + button.w / 2, button.y + button.h / 2 + 1, `700 ${size}px`, ink, 'center', button.w - 10);
    }
    if (state.scalePending) {
      this.text('Resolution changes when you re-enter VR', 24, 205, 'italic 17px', AMBER, 'left');
    }
    this.text(state.lines[0], SIZE / 2, 428, '700 24px', CHALK, 'center', SIZE - 40);
    this.text(state.lines[1], SIZE / 2, 455, '20px', CHALK, 'center', SIZE - 40);
    ctx.fillStyle = FAINT;
    ctx.font = '16px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`build ${import.meta.env.VITE_BUILD_SHA}  ${import.meta.env.VITE_BUILD_TIME}`, SIZE / 2, 492, SIZE - 30);
  }
}
