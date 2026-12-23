import type { InputFrame } from '../engine/input.ts';
import type { GameMode } from './modes/registry.ts';

/** Page overlay for the desktop fallback only. VR gets everything from the world itself. */
export class DesktopHud {
  private readonly crosshair: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly pips: HTMLElement[];
  private shownHint = '';
  private crosshairOn = false;

  constructor(root: Document) {
    this.crosshair = root.getElementById('crosshair')!;
    this.hint = root.getElementById('hint')!;
    this.pips = [...root.querySelectorAll<HTMLElement>('#cylinder i')];
  }

  /** Touches the DOM only when a value has actually changed. */
  update(mode: GameMode, frame: InputFrame): void {
    if (frame.source !== 'desktop') return;
    const { hint } = mode;
    if (hint !== this.shownHint) {
      this.shownHint = hint;
      this.hint.innerHTML = hint; // fixed strings from the mode, never user input
    }
    // With the gun up, the dot at the end of its barrel takes over from the crosshair.
    const on = frame.engaged && mode.menuAvailable && !mode.gunRaised;
    if (on !== this.crosshairOn) {
      this.crosshairOn = on;
      this.crosshair.style.display = on ? 'block' : 'none';
    }
    for (let i = 0; i < this.pips.length; i++) {
      const pip = this.pips[i]!;
      const chamber = mode.chambers[i]!;
      const under = i === mode.currentChamber;
      if (!pip.classList.contains(chamber)) {
        pip.classList.remove('live', 'spent', 'empty');
        pip.classList.add(chamber);
      }
      if (pip.classList.contains('under') !== under) pip.classList.toggle('under', under);
    }
  }
}
