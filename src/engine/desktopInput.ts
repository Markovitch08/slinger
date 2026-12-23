import { DESKTOP } from '../game/config.ts';
import type { InputFrame } from './input.ts';

const MAX_PITCH = 1.35;

/** Pointer-lock mouse and keyboard. Events accumulate here; poll() drains them once per frame. */
export class DesktopInput {
  yaw = 0;
  pitch = 0;
  onEngagedChange: ((engaged: boolean) => void) | null = null;
  private engaged = false;
  private readonly keys = new Set<string>();
  private holsterButton = false;
  private fired = false;
  private cocked = false;
  private confirmed = false;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    document.addEventListener('pointerlockchange', () => {
      this.setEngaged(document.pointerLockElement === canvas);
    });
    window.addEventListener('mousemove', (event) => {
      if (!this.engaged) return;
      // Browsers occasionally report a huge jump right after locking the pointer.
      if (Math.abs(event.movementX) > 400 || Math.abs(event.movementY) > 400) return;
      this.yaw -= event.movementX * DESKTOP.mouseSensitivity;
      this.pitch -= event.movementY * DESKTOP.mouseSensitivity;
      this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch));
    });
    window.addEventListener('mousedown', (event) => {
      if (!this.engaged) return;
      if (event.button === 0) this.fired = true;
      if (event.button === 2) this.holsterButton = true;
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button === 2) this.holsterButton = false;
    });
    window.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener(
      'wheel',
      (event) => {
        if (!this.engaged) return;
        event.preventDefault();
        this.cocked = true;
      },
      { passive: false },
    );
    window.addEventListener('keydown', (event) => {
      if (!this.engaged || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'Space' || event.code === 'Enter') event.preventDefault();
      if (event.repeat) return;
      this.keys.add(event.code);
      if (event.code === 'KeyC') this.cocked = true;
      if (event.code === 'Enter') this.confirmed = true;
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.clear());
  }

  /** Must be called from a user gesture. */
  capture(): void {
    this.canvas.focus();
    // Older browsers return undefined instead of a promise.
    const request = this.canvas.requestPointerLock() as Promise<void> | undefined;
    // Without pointer lock (some embedded browsers) plain mouse deltas still work.
    request?.catch(() => this.setEngaged(true));
  }

  release(): void {
    if (document.pointerLockElement) document.exitPointerLock();
    this.setEngaged(false);
  }

  private setEngaged(engaged: boolean): void {
    if (engaged === this.engaged) return;
    this.engaged = engaged;
    this.clear();
    this.onEngagedChange?.(engaged);
  }

  private clear(): void {
    this.keys.clear();
    this.holsterButton = this.fired = this.cocked = this.confirmed = false;
  }

  private axis(positive: string, negative: string): number {
    return (this.keys.has(positive) ? 1 : 0) - (this.keys.has(negative) ? 1 : 0);
  }

  poll(frame: InputFrame): void {
    frame.engaged = this.engaged;
    frame.moveX = this.axis('KeyD', 'KeyA');
    frame.moveZ = this.axis('KeyW', 'KeyS');
    frame.lean = this.axis('KeyE', 'KeyQ');
    frame.grip = true;
    frame.handAtHolster = this.holsterButton || this.keys.has('KeyH');
    frame.reload = this.keys.has('KeyR');
    frame.trigger = this.fired;
    frame.cock = this.cocked;
    frame.confirm = this.confirmed;
    this.fired = this.cocked = this.confirmed = false;
  }
}
