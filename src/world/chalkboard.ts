import * as THREE from 'three';
import { merge, tint, worldBox } from '../engine/geometry.ts';
import { crisp, makeCanvas } from '../engine/proceduralTexture.ts';
import { retrofy } from '../engine/retroMaterial.ts';

export const CHALK = '#efe6d2';
export const AMBER = '#f3bf5f';
export const FAINT = '#a89f8d';
export const FACE = 'Rockwell, "Roboto Slab", Georgia, serif';

export interface BoardButton<Action> {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly action: Action;
}

const localOrigin = new THREE.Vector3();
const localDirection = new THREE.Vector3();
const hitPoint = new THREE.Vector3();

/** A framed blackboard you point at: canvas, frame, pointer dot and hover. Subclasses chalk on it. */
export abstract class Chalkboard<Action> {
  readonly group = new THREE.Group();
  protected readonly ctx: CanvasRenderingContext2D;
  protected hovered: BoardButton<Action> | null = null;
  protected readonly pixelWidth: number;
  protected readonly pixelHeight: number;
  private readonly width: number;
  private readonly height: number;
  private readonly reach: number;
  private readonly texture: THREE.CanvasTexture;
  private readonly pointerDot: THREE.Mesh;
  private readonly toLocal = new THREE.Matrix4();
  private dirty = true;

  /** `width` is in metres, the canvas in pixels; the height follows. */
  constructor(
    material: THREE.Material, width: number, pixelWidth: number, pixelHeight: number,
    reach: number, legs: THREE.BufferGeometry[],
  ) {
    this.width = width;
    this.height = (width * pixelHeight) / pixelWidth;
    this.pixelWidth = pixelWidth;
    this.pixelHeight = pixelHeight;
    this.reach = reach;
    this.ctx = makeCanvas(pixelWidth, pixelHeight);
    this.texture = crisp(new THREE.CanvasTexture(this.ctx.canvas), false) as THREE.CanvasTexture;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(this.width, this.height).translate(0, 0, 0.026),
      // Self-lit and untonemapped, so it stays legible in any light.
      retrofy(new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false, fog: false })),
    );
    const x = this.width / 2;
    const y = this.height / 2;
    const wood = [
      worldBox(this.width + 0.04, this.height + 0.04, 0.04),
      worldBox(this.width + 0.26, 0.12, 0.09).translate(0, y + 0.05, 0.02),
      worldBox(this.width + 0.18, 0.09, 0.09).translate(0, -y - 0.04, 0.02),
      worldBox(0.09, this.height, 0.08, 2, true).translate(-x - 0.04, 0, 0.02),
      worldBox(0.09, this.height, 0.08, 2, true).translate(x + 0.04, 0, 0.02),
      ...legs,
    ].map((part) => tint(part, 0xb99c7e));
    const frame = new THREE.Mesh(merge(wood), material);
    frame.castShadow = frame.receiveShadow = true;
    this.pointerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.0024 * reach, 10),
      retrofy(new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false, fog: false })),
    );
    this.pointerDot.visible = false;
    this.group.add(frame, face, this.pointerDot);
  }

  protected stand(x: number, y: number, z: number, turn: number): void {
    this.group.position.set(x, y, z);
    this.group.rotation.y = turn;
    this.group.updateMatrixWorld(true);
    this.toLocal.copy(this.group.matrixWorld).invert();
  }

  protected abstract get buttons(): readonly BoardButton<Action>[];
  protected abstract draw(ctx: CanvasRenderingContext2D): void;

  /** Call after changing anything the board shows. */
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
    const on = this.group.visible && t > 0 && t < this.reach
      && Math.abs(hitPoint.x) < this.width / 2 && Math.abs(hitPoint.y) < this.height / 2;
    let hovered: BoardButton<Action> | null = null;
    if (on) {
      const px = (hitPoint.x / this.width + 0.5) * this.pixelWidth;
      const py = (0.5 - hitPoint.y / this.height) * this.pixelHeight;
      const { buttons } = this;
      for (let i = 0; i < buttons.length; i++) {
        const b = buttons[i]!;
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

  get hoveredAction(): Action | null {
    return this.hovered?.action ?? null;
  }

  /** Repaints the chalk only when something changed. */
  update(): void {
    if (!this.dirty || !this.group.visible) return;
    this.dirty = false;
    const { ctx } = this;
    ctx.fillStyle = '#26221d';
    ctx.fillRect(0, 0, this.pixelWidth, this.pixelHeight);
    // Old chalk, half wiped away.
    ctx.fillStyle = 'rgba(239, 230, 210, 0.035)';
    for (let i = 0; i < 26; i++) {
      ctx.fillRect((i * 97) % (this.pixelWidth - 80), (i * 61) % this.pixelHeight, 60 + ((i * 37) % 90), 5);
    }
    ctx.textBaseline = 'middle';
    this.draw(ctx);
    this.texture.needsUpdate = true;
  }

  protected text(text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign, max?: number): void {
    const { ctx } = this;
    ctx.font = `${font} ${FACE}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y, max);
  }

  /** Button box; returns the colour to letter it in. */
  protected box(button: BoardButton<Action>, lit: boolean): string {
    const { ctx } = this;
    const hover = button.action === this.hovered?.action;
    ctx.fillStyle = lit ? AMBER : hover ? '#4b4235' : '#332d25';
    ctx.fillRect(button.x, button.y, button.w, button.h);
    ctx.strokeStyle = hover ? '#fff6df' : lit ? AMBER : FAINT;
    ctx.lineWidth = hover ? 5 : 2;
    ctx.strokeRect(button.x, button.y, button.w, button.h);
    return lit ? '#26180d' : CHALK;
  }
}
