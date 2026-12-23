/** Every tunable in one place. Distances are metres, times are seconds. */

export type VisualStyleId = 'clean' | 'subtle' | 'heavy';

export interface VisualStyle {
  readonly label: string;
  readonly retroEnabled: boolean;
  /** RGB levels per channel. */
  readonly quantLevels: number;
  /** Bayer dither strength on world materials. */
  readonly dither: number;
  /** Bayer dither strength on the sky dome. */
  readonly skyDither: number;
  /** renderer.xr.setFramebufferScaleFactor, applied before requestSession. */
  readonly xrScale: number;
  /** Internal desktop buffer size relative to the page. */
  readonly desktopScale: number;
  /**
   * Upper limit on devicePixelRatio. The retro styles pin it to 1 so a "pixel" is
   * the same size on a laptop panel and a 4K monitor.
   */
  readonly desktopDprCap: number;
}

export const VISUAL_STYLES: Record<VisualStyleId, VisualStyle> = {
  clean: {
    label: 'Clean',
    retroEnabled: false,
    quantLevels: 256,
    dither: 0,
    skyDither: 0,
    xrScale: 1.0,
    desktopScale: 1.0,
    desktopDprCap: 2,
  },
  subtle: {
    label: 'Subtle Retro',
    retroEnabled: true,
    quantLevels: 32,
    dither: 0.28,
    skyDither: 0.38,
    xrScale: 0.75,
    desktopScale: 0.62,
    desktopDprCap: 1,
  },
  heavy: {
    label: 'Heavy Retro',
    retroEnabled: true,
    quantLevels: 16,
    dither: 0.45,
    skyDither: 0.42,
    xrScale: 0.6,
    desktopScale: 0.45,
    desktopDprCap: 1,
  },
};

export const DEFAULT_VISUAL_STYLE: VisualStyleId = 'subtle';

export const RETRO = {
  /**
   * Quantisation steps covered by the Bayer matrix at strength 1.0. At 2.4 the sky's
   * 0.38-0.42 spans a full step, so gradients become continuous grain, not bands.
   */
  ditherSpread: 2.4,
  /** Width of the blend between two neighbouring levels: 0 = hard posterise. */
  softness: 0.22,
} as const;

export const XR = {
  /** 72 leaves the most headroom on Quest 3. Raise to 90 once profiled on device. */
  targetFrameRate: 72,
  foveation: 0.6,
  /** Re-render the shadow map every Nth frame in VR. */
  shadowInterval: 2,
  /** Extra barrel pitch relative to the controller's pointing ray, in degrees. */
  gunPitchDeg: 0,
} as const;

export const RENDER = {
  exposure: 1.12,
  shadowMapSize: 2048,
  near: 0.03,
  far: 700,
} as const;

export const PLAYER = {
  eyeHeight: 1.68,
  walkSpeed: 1.5,
  /** The player can step around their mark by this much. */
  bounds: { x: 2.2, zMin: -1.0, zMax: 2.0 },
  leanOffset: 0.38,
  headRadius: 0.13,
  torsoRadius: 0.2,
} as const;

export const DESKTOP = {
  mouseSensitivity: 0.0021,
  drawTime: 0.2,
  fov: { idle: 62, steady: 30, duel: 40 },
} as const;

export const HOLSTER = {
  /** Offset from the head, in the body's yaw frame. x is mirrored for left-handers. */
  offset: { x: 0.21, z: 0.02 },
  /** Holster height as a fraction of head height. */
  heightFraction: 0.56,
  /** The hand leaves the holster beyond this distance... */
  exitRadius: 0.21,
  /** ...and must come back within this one to count as returned. */
  enterRadius: 0.16,
} as const;

export type HammerMode = 'manual' | 'cockAndFire';

export const REVOLVER = {
  chambers: 6,
  /** Barrel axis above the palm, matching the model in revolverModel.ts. */
  boreHeight: 0.078,
  muzzleVelocity: 260,
  /** Minimum time between two hammer cocks. */
  cockTime: 0.16,
  /** Cock-and-fire: delay from trigger pull to hammer fall. */
  autoCockDelay: 0.14,
  /** Holding the reload control repeats the step at this interval. */
  reloadRepeat: 0.24,
  recoil: { pitch: 0.42, back: 0.045, recover: 9 },
} as const;

export const BALLISTICS = {
  gravity: 9.81,
  maxRange: 160,
  /** Added to the outlaw's hit zones so near misses feel fair. */
  bulletRadius: 0.035,
  ricochetChance: { wood: 0.12, stone: 0.5, metal: 0.95, dirt: 0.15 },
} as const;

export const DUEL = {
  distance: 16,
  /** How long the hand must rest on the holster before the count begins. */
  settleTime: 0.9,
  /** Random wait before the bell. */
  steadyMin: 2.6,
  steadyMax: 5.6,
  foulTime: 2.4,
  /** The result caption shows the shot first, then switches to how to rematch. */
  verdictTime: 1.6,
  /** The result stays up at least this long before a rematch can begin. */
  resultLockTime: 1.3,
  /** Nobody hit after this long: call it a draw. */
  timeLimit: 25,
} as const;

export const OUTLAW = {
  /** Tell start times, in seconds before the bell. */
  tells: { breath: 1.9, twitch: 1.05, shoulder: 0.45 },
  /** Chance that he twitches early to bait a false start. */
  bluffChance: 0.35,
  reactionMin: 0.34,
  reactionMax: 0.58,
  drawTime: 0.34,
  aimTime: 0.38,
  /** Gap between follow-up shots. */
  refireMin: 0.75,
  refireMax: 1.15,
  firstShotAccuracy: 0.45,
  laterShotAccuracy: 0.62,
  /** Per consecutive player win: reaction shrinks and accuracy climbs. */
  reactionPerWin: 0.035,
  accuracyPerWin: 0.05,
  maxStreakScaling: 5,
  /** Limb hits needed to drop him. */
  woundsToFall: 2,
  flinchTime: 0.45,
} as const;

/** Direction from the street towards the sun: low, behind the outlaw, off to his left. */
export const SUN_DIRECTION = [0.32, 0.36, -0.88] as const;

export const PALETTE = {
  sun: 0xffb469,
  horizon: 0xe9a467,
  fog: 0xdf9c66,
  zenith: 0x4c6f96,
  rim: 0xffa24d,
} as const;
