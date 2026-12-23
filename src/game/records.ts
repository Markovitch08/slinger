/** Personal bests, one number each. `lower` marks the ones where less is better. */
export const RECORDS = {
  'ladder.draw': { better: 'lower' },
  /** Rungs of the ladder cleared in one campaign, 0-5. */
  'ladder.rung': { better: 'higher' },
  /** Sum of the five winning times. */
  'ladder.run': { better: 'lower' },
  'range.score': { better: 'higher' },
  'range.draw': { better: 'lower' },
  'range.reload': { better: 'lower' },
  'posse.wave': { better: 'higher' },
  'posse.score': { better: 'higher' },
  'sudden.streak': { better: 'higher' },
  'sudden.draw': { better: 'lower' },
} as const satisfies Record<string, { better: 'lower' | 'higher' }>;

export type RecordKey = keyof typeof RECORDS;

const KEY = 'slinger.records.v1';

/**
 * Best times and scores, kept in localStorage next to the settings but under their own key,
 * so damage to one can't take the other with it. Nothing read back is trusted.
 */
export class RecordBook {
  private readonly best: Partial<Record<RecordKey, number>> = {};

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
      for (const key of Object.keys(RECORDS) as RecordKey[]) {
        const value = raw?.[key];
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) this.best[key] = value;
      }
    } catch {
      // Blocked or corrupt storage: start a new book.
    }
  }

  get(key: RecordKey): number | null {
    return this.best[key] ?? null;
  }

  /** Files a result. Returns whether it beat the old one. */
  submit(key: RecordKey, value: number): boolean {
    if (!Number.isFinite(value)) return false;
    const old = this.best[key];
    if (old !== undefined && (RECORDS[key].better === 'lower' ? value >= old : value <= old)) return false;
    this.best[key] = value;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.best));
    } catch {
      // Private browsing: it stands until the page closes.
    }
    return true;
  }

  /** For the boards, e.g. "0.52 s"; `none` when nothing is on file. */
  time(key: RecordKey, none = 'none yet'): string {
    const value = this.get(key);
    return value === null ? none : `${value.toFixed(2)} s`;
  }

  count(key: RecordKey, none = 'none yet'): string {
    const value = this.get(key);
    return value === null ? none : String(Math.round(value));
  }
}
