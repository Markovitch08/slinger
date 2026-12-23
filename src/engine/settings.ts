import { DEFAULT_VISUAL_STYLE, VISUAL_STYLES } from '../game/config.ts';
import type { HammerMode, VisualStyleId } from '../game/config.ts';

export type GunHand = 'right' | 'left';

export interface Settings {
  visualStyle: VisualStyleId;
  hammerMode: HammerMode;
  gunHand: GunHand;
}

const KEY = 'slinger.settings.v1';

/** localStorage is user-editable and can be blocked, so nothing read from it is trusted. */
export function loadSettings(): Settings {
  const settings: Settings = {
    visualStyle: DEFAULT_VISUAL_STYLE,
    hammerMode: 'manual',
    gunHand: 'right',
  };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings> | null;
    if (raw?.visualStyle && Object.hasOwn(VISUAL_STYLES, raw.visualStyle)) {
      settings.visualStyle = raw.visualStyle;
    }
    if (raw?.hammerMode === 'cockAndFire') settings.hammerMode = 'cockAndFire';
    if (raw?.gunHand === 'left') settings.gunHand = 'left';
  } catch {
    // Blocked or corrupt storage: play with the defaults.
  }
  return settings;
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing: the choice just won't persist.
  }
}
