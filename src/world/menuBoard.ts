import * as THREE from 'three';
import { merge, tint, worldBox } from '../engine/geometry.ts';
import { crisp, makeCanvas } from '../engine/proceduralTexture.ts';
import { retroStandard, retrofy } from '../engine/retroMaterial.ts';
import type { Settings } from '../engine/settings.ts';
import { VISUAL_STYLES } from '../game/config.ts';
import type { VisualStyleId } from '../game/config.ts';
import type { Collider } from './colliders.ts';
import type { WorldTextures } from './textures.ts';

export type MenuAction =
  | { type: 'duel' }
  | { type: 'style'; value: VisualStyleId }
  | { type: 'hammer'; value: Settings['hammerMode'] }
  | { type: 'hand'; value: Settings['gunHand'] }
  | { type: 'reload'; quick: boolean }
  | { type: 'rival' };

export interface MenuState {
  settings: Settings;
  duelLabel: string;
  /** Next man in the street. */
  rival: string;
  wins: number;
  losses: number;
  bestDraw: number | null;
  /** The new style's resolution can't apply until VR is re-entered. */
  scalePending: boolean;
}

const SIZE = 512;
const WIDTH = 1.04;
const REACH = 4.5;

interface Button {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly action: MenuAction;
}

const STYLES = Object.keys(VISUAL_STYLES) as VisualStyleId[];

const BUTTONS: readonly Button[] = [
  { x: 96, y: 84, w: 320, h: 50, action: { type: 'duel' } },
  ...STYLES.map((value, i) => ({
    x: 24 + i * 157, y: 170, w: 150, h: 38, action: { type: 'style', value } as const,
  })),
  { x: 24, y: 256, w: 104, h: 38, action: { type: 'hammer', value: 'manual' } },
  { x: 134, y: 256, w: 132, h: 38, action: { type: 'hammer', value: 'cockAndFire' } },
  { x: 290, y: 256, w: 96, h: 38, action: { type: 'hand', value: 'left' } },
  { x: 392, y: 256, w: 96, h: 38, action: { type: 'hand', value: 'right' } },
  { x: 24, y: 330, w: 104, h: 38, action: { type: 'reload', quick: false } },
  { x: 134, y: 330, w: 132, h: 38, action: { type: 'reload', quick: true } },
  { x: 290, y: 330, w: 198, h: 38, action: { type: 'rival' } },
];

const CHALK = '#efe6d2';
const AMBER = '#f3bf5f';
const FAINT = '#a89f8d';
const FACE = 'Rockwell, "Roboto Slab", Georgia, serif';

const localOrigin = new THREE.Vector3();
const localDirection = new THREE.Vector3();
const hitPoint = new THREE.Vector3();

/** The saloon's chalkboard: every setting, the score, and the live build stamp. */
export class MenuBoard {
  readonly group = new THREE.Group();
  /** The panel stands at an angle, so a row of thin posts fits it better than a box. */
  readonly colliders: readonly Collider[];
  private readonly ctx = makeCanvas(SIZE);
  private readonly texture: THREE.CanvasTexture;
  private readonly pointerDot: THREE.Mesh;
  private readonly toLocal = new THREE.Matrix4();
  private readonly state: MenuState;
  private hovered: Button | null = null;
  private dirty = true;

  constructor(textures: WorldTextures, state: MenuState) {
    this.state = state;
    this.texture = crisp(new THREE.CanvasTexture(this.ctx.canvas), false) as THREE.CanvasTexture;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(WIDTH, WIDTH).translate(0, 0, 0.026),
      // Self-lit and untonemapped, so it stays legible whichever way the sun falls.
      retrofy(new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false })),
    );

    const half = WIDTH / 2;
    const wood = [
      worldBox(WIDTH + 0.04, WIDTH + 0.04, 0.04),
      worldBox(WIDTH + 0.26, 0.12, 0.09).translate(0, half + 0.05, 0.02),
      worldBox(WIDTH + 0.18, 0.09, 0.09).translate(0, -half - 0.04, 0.02),
      worldBox(0.09, WIDTH, 0.08, 2, true).translate(-half - 0.04, 0, 0.02),
      worldBox(0.09, WIDTH, 0.08, 2, true).translate(half + 0.04, 0, 0.02),
      worldBox(0.1, 2.1, 0.1, 2, true).translate(-half - 0.04, -0.46, -0.05),
      worldBox(0.1, 2.1, 0.1, 2, true).translate(half + 0.04, -0.46, -0.05),
    ].map((part) => tint(part, 0xb99c7e));
    const frame = new THREE.Mesh(
      merge(wood), retroStandard({ map: textures.planks, vertexColors: true, roughness: 0.9 }),
    );
    frame.castShadow = frame.receiveShadow = true;

    this.pointerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.011, 10),
      retrofy(new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false })),
    );
    this.pointerDot.visible = false;

    this.group.add(frame, face, this.pointerDot);
    this.group.position.set(-1.72, 1.42, -1.78);
    this.group.rotation.y = 0.77;
    this.group.updateMatrixWorld(true);
    this.toLocal.copy(this.group.matrixWorld).invert();
    this.colliders = [-0.45, -0.15, 0.15, 0.45].map((along) => {
      const at = this.group.localToWorld(new THREE.Vector3(along, 0, 0));
      return { shape: 'cylinder', kind: 'wood', x: at.x, z: at.z, radius: 0.15, minY: 0.86, maxY: 2.02 };
    });
  }

  /** Call after changing the state object passed to the constructor. */
  refresh(): void {
    this.dirty = true;
  }

  /**
   * Tracks the pointer. Returns whether it is on the board, so the caller can treat
   * the trigger as a click there and not as a shot.
   */
  point(origin: THREE.Vector3, direction: THREE.Vector3): boolean {
    localOrigin.copy(origin).applyMatrix4(this.toLocal);
    localDirection.copy(direction).transformDirection(this.toLocal);
    const t = localDirection.z < -1e-4 ? (0.03 - localOrigin.z) / localDirection.z : -1;
    hitPoint.copy(localOrigin).addScaledVector(localDirection, t);
    const half = WIDTH / 2;
    const on = t > 0 && t < REACH && Math.abs(hitPoint.x) < half && Math.abs(hitPoint.y) < half;
    let hovered: Button | null = null;
    if (on) {
      const px = (hitPoint.x / WIDTH + 0.5) * SIZE;
      const py = (0.5 - hitPoint.y / WIDTH) * SIZE;
      for (const b of BUTTONS) {
        if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) hovered = b;
      }
      this.pointerDot.position.set(hitPoint.x, hitPoint.y, 0.034);
    }
    this.pointerDot.visible = on;
    if (hovered !== this.hovered) {
      this.hovered = hovered;
      this.dirty = true;
    }
    return on;
  }

  clearPointer(): void {
    this.pointerDot.visible = false;
    if (this.hovered) {
      this.hovered = null;
      this.dirty = true;
    }
  }

  get hoveredAction(): MenuAction | null {
    return this.hovered?.action ?? null;
  }

  /** Repaints the chalk only when something changed. */
  update(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
    this.texture.needsUpdate = true;
  }

  private label(action: MenuAction): string {
    switch (action.type) {
      case 'duel':
        return this.state.duelLabel;
      case 'style':
        return VISUAL_STYLES[action.value].label;
      case 'hammer':
        return action.value === 'manual' ? 'Manual' : 'Cock & Fire';
      case 'hand':
        return action.value === 'left' ? 'Left' : 'Right';
      case 'reload':
        return action.quick ? 'Quick' : 'By Hand';
      case 'rival':
        return this.state.rival;
    }
  }

  private isActive(action: MenuAction): boolean {
    const { settings } = this.state;
    return (
      (action.type === 'style' && action.value === settings.visualStyle) ||
      (action.type === 'hammer' && action.value === settings.hammerMode) ||
      (action.type === 'hand' && action.value === settings.gunHand) ||
      (action.type === 'reload' && action.quick === settings.quickReload)
    );
  }

  private draw(): void {
    const { ctx, state } = this;
    ctx.fillStyle = '#26221d';
    ctx.fillRect(0, 0, SIZE, SIZE);
    // Old chalk, half wiped away.
    ctx.fillStyle = 'rgba(239, 230, 210, 0.035)';
    for (let i = 0; i < 26; i++) ctx.fillRect((i * 97) % 430, (i * 61) % SIZE, 60 + ((i * 37) % 90), 5);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = AMBER;
    ctx.font = `900 52px ${FACE}`;
    ctx.fillText('HIGH NOON', SIZE / 2, 45);

    const heading = (text: string, x: number, y: number) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = CHALK;
      ctx.font = `700 21px ${FACE}`;
      ctx.fillText(text, x, y);
    };
    heading('Visual Style', 24, 155);
    heading('Hammer', 24, 241);
    heading('Gun Hand', 290, 241);
    heading('Reload', 24, 315);
    heading('Rival', 290, 315);

    for (const button of BUTTONS) {
      const active = this.isActive(button.action);
      const hover = button === this.hovered;
      const primary = button.action.type === 'duel';
      ctx.fillStyle = active || primary ? AMBER : hover ? '#4b4235' : '#332d25';
      ctx.fillRect(button.x, button.y, button.w, button.h);
      ctx.strokeStyle = hover ? '#fff6df' : active || primary ? AMBER : FAINT;
      ctx.lineWidth = hover ? 5 : 2;
      ctx.strokeRect(button.x, button.y, button.w, button.h);
      ctx.fillStyle = active || primary ? '#26180d' : CHALK;
      ctx.textAlign = 'center';
      ctx.font = `700 ${primary ? 30 : 21}px ${FACE}`;
      ctx.fillText(this.label(button.action), button.x + button.w / 2, button.y + button.h / 2 + 1, button.w - 10);
    }

    if (state.scalePending) {
      ctx.textAlign = 'left';
      ctx.fillStyle = AMBER;
      ctx.font = `italic 17px ${FACE}`;
      ctx.fillText('Resolution changes when you re-enter VR', 24, 221);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = CHALK;
    ctx.font = `700 26px ${FACE}`;
    ctx.fillText(`Won ${state.wins}    Lost ${state.losses}`, SIZE / 2, 398);
    ctx.font = `22px ${FACE}`;
    const best = state.bestDraw === null ? 'No clean win yet' : `Fastest win ${state.bestDraw.toFixed(2)} s`;
    ctx.fillText(best, SIZE / 2, 428);

    ctx.fillStyle = FAINT;
    ctx.font = '17px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`build ${import.meta.env.VITE_BUILD_SHA}`, SIZE / 2, 470);
    ctx.fillText(import.meta.env.VITE_BUILD_TIME, SIZE / 2, 490);
  }
}
