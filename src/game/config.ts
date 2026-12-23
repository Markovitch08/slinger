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

/** Backlight on the outlaw. `tell` is the extra glint that keeps his hands and gun sharp. */
export const RIM = { strength: 0.9, tell: 0.85 } as const;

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

export const AUDIO = {
  /** Seconds a loop takes to fade when stopped: long enough not to click. */
  loopFade: 0.12,
} as const;

export const RENDER = {
  shadowMapSize: 2048,
  near: 0.03,
  far: 700,
} as const;

export const PLAYER = {
  eyeHeight: 1.68,
  /** Eye height when ducked: low enough to vanish behind a barrel. */
  crouchHeight: 0.74,
  crouchRate: 11,
  walkSpeed: 2.4,
  crouchSpeedFactor: 0.55,
  /** Wide enough to reach the boardwalk posts on either side. */
  bounds: { x: 5.75, zMin: -3.2, zMax: 2.0 },
  /** Kept between the player and anything solid when walking. */
  bodyRadius: 0.24,
  leanOffset: 0.42,
} as const;

export const DESKTOP = {
  mouseSensitivity: 0.0021,
  drawTime: 0.2,
  fov: { idle: 62, steady: 30, duel: 40 },
  /** Aim dot radius: rendered pixels at least, and a share of the picture's height on big screens. */
  aimDot: { pixels: 3, height: 1 / 260 },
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
  /** Cartridge pouch on the belt, on the off-hand side towards the front. */
  pouch: { x: -0.17, z: -0.13, heightFraction: 0.58, radius: 0.17 },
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
  /** Quick Reload assist: time per step once started. */
  quickReloadStep: 0.13,
  /** Cone half-angle of a deliberate shot, in radians. */
  spread: 0.0022,
} as const;

/** Working the gun by hand. Distances are in the gun's own space, from the palm. */
export const RELOAD = {
  /** How close the off hand must be to grab the ejector rod. */
  rodReach: 0.095,
  /** Pull needed to punch a case out, and how far back it must return to re-arm. */
  rodStroke: 0.03,
  rodRearm: 0.012,
  rodTravel: 0.036,
  /** A cartridge held this close to the open gate is thumbed in... */
  gateReach: 0.085,
  /** ...and the hand must back off this far, or the cylinder turn, before the next. */
  gateRearm: 0.12,
  /** Loose rounds palmed per trip to the pouch. */
  handful: 3,
  /** Desktop: minimum time between two ejects or two loads. */
  actionTime: 0.17,
} as const;

export const FAN = {
  /** Fastest the hammer can be fanned; also the desktop rate while F is held. */
  interval: 0.17,
  /** VR: the palm must sweep past the hammer this close and this fast (m/s). */
  reach: 0.12,
  swipeSpeed: 0.85,
  /** ...then slow to this, or leave the area, before the next swipe counts. */
  rearmSpeed: 0.35,
  /** Cone half-angle in radians. At duelling distance 0.03 is about half a metre. */
  spread: 0.026,
} as const;

/**
 * `kick` is the visual snap of the gun and never affects aim. `climb` really moves the
 * muzzle, so it carries over into the next shot until it settles.
 */
export const RECOIL = {
  kickPitch: 0.42,
  kickBack: 0.045,
  /** How fast it snaps up, and how fast it drops back. */
  kickAttack: 60,
  kickRecover: 9,
  fanKick: 1.3,
  climb: 0.014,
  fanClimb: 0.034,
  fanDrift: 0.016,
  climbRecover: 4.2,
  maxClimb: 0.13,
  haptic: { strength: 0.9, ms: 80 },
  fanHaptic: { strength: 1, ms: 120 },
} as const;

/** Sway is in radians: 0.01 moves the point of aim 16 cm at duelling distance. */
export const NERVE = {
  breathPeriod: 4.4,
  /** Calm breathing: about 1 cm of drift at the outlaw. */
  breathSway: 0.0007,
  /** Seconds the gun can stay raised before the arm starts to shake... */
  steadyTime: 3.2,
  /** ...and how long the tremor then takes to peak. */
  buildTime: 4.5,
  tremor: 0.0075,
  /** Seconds to recover fully once the gun is lowered or the player is in cover. */
  recoverTime: 1.1,
  /** VR: barrel pitched below this (radians) counts as lowered. */
  loweredPitch: -0.6,
  /** Extra tremor from a wound, and from a bullet passing close. */
  woundStress: 0.45,
  nearMissStress: 0.35,
  /** A miss closer to the head than this rattles the player. */
  nearMissRange: 0.9,
  stressDecay: 0.7,
} as const;

export const CASING = {
  capacity: 18,
  gravity: 9.81,
  /** Ejection velocity in the gun's frame: right, up, back. */
  velocity: { x: 0.42, y: -0.12, z: 0.62 },
  scatter: 0.3,
  spin: 19,
  bounce: 0.42,
  friction: 0.55,
  bounces: 4,
} as const;

/** Things shot loose: his hat floats and spins, his revolver tumbles and clatters. */
export const LOOSE = {
  hat: { gravity: 5.2, lift: 2.9, push: 2.7, spin: 9, bounce: 0.18, friction: 0.5, bounces: 2 },
  gun: { gravity: 9.81, lift: 3.1, push: 1.5, spin: 15, bounce: 0.36, friction: 0.55, bounces: 4 },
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
  timeLimit: 45,
} as const;

/**
 * Wounds, for both sides. Head and heart end it at once. Anything else opens a bleed:
 * rates are the share of a full life lost each second, and they add up.
 */
export const WOUNDS = {
  bleed: { gut: 1 / 3.4, leg: 1 / 12, arm: 1 / 14 },
  /** The player gets a little longer to finish it. */
  playerBleed: { gut: 1 / 5, leg: 1 / 14, arm: 1 / 14 },
  staggerTime: { arm: 0.5, leg: 0.75, gut: 0.85, hat: 0.4 },
  /** Added to the outlaw's aim error (metres at the target) by each wound. */
  aimPenalty: { arm: 0.12, leg: 0.1, gut: 0.28 },
  /** Share of walking speed left to the player after a leg wound. */
  limp: 0.55,
  heartbeat: 0.62,
} as const;

/** Player hit zones, measured down from the eyes when standing; they fold up when ducked. */
export const PLAYER_BODY = {
  headRadius: 0.13,
  heart: { from: 0.3, to: 0.46, radius: 0.19 },
  gut: { from: 0.58, to: 0.76, radius: 0.19 },
  /** Hips; a lean bends the body from here up. */
  hipDepth: 0.92,
  legRadius: 0.13,
  gunHandRadius: 0.075,
} as const;

/** Behaviour every outlaw shares. What sets them apart is in OUTLAWS below. */
export const OUTLAW = {
  /** His hammer clicks back this long before every aimed shot: the moment to duck. */
  cockLead: 0.24,
  /** Time to find the player again after they step out of cover. */
  reacquire: 0.34,
  /** With no clear shot he waits this long, then fires at the cover itself. */
  patience: 2.1,
  feintTime: 0.3,
  /** Timings vary by this fraction either way, so they are learnable but not robotic. */
  jitter: 0.07,
  reloadTime: 3.4,
  /** Aim error added per m/s of player movement, in metres. */
  movingTarget: 0.11,
  /** He only refines his aim by this much between shots of a burst. */
  burstSettle: 0.35,
  strafeSpeed: 2.1,
  /** Where he sidesteps to; the +x spot has a barrel in front of it (world/props.ts). */
  cover: { x: 1.7, dwell: 1.15 },
  /** He carries on facing the player at this rate. */
  turnRate: 5,
  fallTime: 0.95,
} as const;

export type PlayerZone = 'head' | 'heart' | 'gut' | 'gunHand' | 'leg';
export type TellKind = 'breath' | 'twitch' | 'shoulder' | 'bow' | 'rock';

export interface Outfit {
  readonly coat: number;
  readonly shirt: number;
  readonly scarf: number;
  readonly hat: number;
}

export interface Archetype {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  /** What gives him away, in seconds before the bell. Real tells hold until it rings. */
  readonly tells: readonly { readonly kind: TellKind; readonly at: number }[];
  /** Short false starts, drawn from these, thrown in before the first real tell. */
  readonly feints: readonly TellKind[];
  readonly maxFeints: number;
  /** Bell to moving, moving to levelled, levelled to first shot. */
  readonly reaction: number;
  readonly draw: number;
  readonly firstAim: number;
  /** Shots per burst, the gap inside a burst, and the pause between bursts. */
  readonly burst: number;
  readonly burstGap: number;
  readonly pause: number;
  /**
   * Radius in metres that a shot can stray from its mark: `start` as the gun comes
   * level, tightening towards `best` at `settle` per second.
   */
  readonly aim: { readonly start: number; readonly best: number; readonly settle: number };
  /** How closely he follows a moving target. Low values can be sidestepped. */
  readonly tracking: number;
  /** Zones he shoots for, in rotation. */
  readonly prefers: readonly PlayerZone[];
  readonly stance: 'arm' | 'hip';
  readonly usesCover: boolean;
  readonly outfit: Outfit;
}

export const OUTLAWS: readonly Archetype[] = [
  {
    // Every tell, early and honest. Slow, and aims for the widest part of you.
    id: 'greenhorn', name: 'Dusty Pete', title: 'the Greenhorn',
    tells: [{ kind: 'breath', at: 2.2 }, { kind: 'twitch', at: 1.3 }, { kind: 'shoulder', at: 0.6 }],
    feints: [], maxFeints: 0,
    reaction: 0.62, draw: 0.48, firstAim: 0.72,
    burst: 1, burstGap: 0, pause: 1.35,
    aim: { start: 0.62, best: 0.26, settle: 0.7 }, tracking: 4.5,
    prefers: ['gut', 'heart'], stance: 'arm', usesCover: false,
    outfit: { coat: 0xb39a80, shirt: 0xc9b8a4, scarf: 0xb2402c, hat: 0x86644c },
  },
  {
    // Restless fingers that lie. Goes for your gun hand, two quick at a time.
    id: 'cardsharp', name: 'Slim Cutter', title: 'the Card Sharp',
    tells: [{ kind: 'twitch', at: 0.95 }, { kind: 'shoulder', at: 0.4 }],
    feints: ['twitch'], maxFeints: 3,
    reaction: 0.5, draw: 0.38, firstAim: 0.52,
    burst: 2, burstGap: 0.42, pause: 1.25,
    aim: { start: 0.44, best: 0.17, settle: 0.9 }, tracking: 5.5,
    prefers: ['gunHand', 'heart'], stance: 'arm', usesCover: false,
    outfit: { coat: 0x5f6a62, shirt: 0xe8dcc6, scarf: 0x2f6b58, hat: 0x3f3a38 },
  },
  {
    // Stone still. Bows his head as if in prayer, then takes one slow, true shot.
    id: 'preacher', name: 'Deacon Crowe', title: 'the Preacher',
    tells: [{ kind: 'bow', at: 1.5 }, { kind: 'breath', at: 0.8 }],
    feints: ['breath'], maxFeints: 1,
    reaction: 0.56, draw: 0.44, firstAim: 0.82,
    burst: 1, burstGap: 0, pause: 1.7,
    aim: { start: 0.34, best: 0.08, settle: 1.1 }, tracking: 3.6,
    prefers: ['heart'], stance: 'arm', usesCover: false,
    outfit: { coat: 0x3d3a40, shirt: 0x54505a, scarf: 0xe6dfd0, hat: 0x2b282b },
  },
  {
    // Rocks on his heels and drops a shoulder for show. Fans from the hip, low and wild.
    id: 'fanner', name: 'Mad Abel', title: 'the Fanner',
    tells: [{ kind: 'rock', at: 1.6 }, { kind: 'shoulder', at: 0.5 }],
    feints: ['shoulder', 'rock'], maxFeints: 2,
    reaction: 0.46, draw: 0.34, firstAim: 0.34,
    burst: 3, burstGap: 0.24, pause: 1.55,
    aim: { start: 0.72, best: 0.42, settle: 0.6 }, tracking: 6.5,
    prefers: ['leg', 'gut', 'gut'], stance: 'hip', usesCover: false,
    outfit: { coat: 0x8a4a36, shirt: 0xcfa66a, scarf: 0xd9b23c, hat: 0x7a5a34 },
  },
  {
    // Feints with everything; only the late shoulder dip is honest. Fires, takes cover, aims high.
    id: 'regulator', name: 'Colter Kane', title: 'the Regulator',
    tells: [{ kind: 'shoulder', at: 0.36 }],
    feints: ['twitch', 'breath', 'bow'], maxFeints: 3,
    reaction: 0.44, draw: 0.3, firstAim: 0.46,
    burst: 2, burstGap: 0.5, pause: 0.95,
    aim: { start: 0.52, best: 0.1, settle: 1.2 }, tracking: 6,
    prefers: ['heart', 'head'], stance: 'arm', usesCover: true,
    outfit: { coat: 0x7d8288, shirt: 0x2f3138, scarf: 0x6e1f24, hat: 0xc9b896 },
  },
];

export type VenueId =
  | 'mainStreet' | 'dryGulch' | 'railCrossing' | 'saloonPorch' | 'lanternAlley' | 'range' | 'ambush';

type Triple = readonly [number, number, number];

/** Everything that sets the light and mood of a venue. Triples are linear RGB. */
export interface VenuePalette {
  readonly zenith: number;
  readonly horizon: number;
  /** Multiplies the horizon colour in the band just above the skyline. */
  readonly haze: Triple;
  readonly fog: number;
  readonly fogNear: number;
  readonly fogFar: number;
  /** Colour of the one directional light, and of its glow in the sky. It may be a moon. */
  readonly sun: number;
  readonly sunIntensity: number;
  /** From the street towards the light. */
  readonly sunDirection: Triple;
  readonly disc: { readonly size: number; readonly color: Triple };
  /** 0 clear .. 1 as at golden hour. */
  readonly clouds: number;
  /** 0 none .. 1 a clear desert night. */
  readonly stars: number;
  readonly mesa: number;
  readonly motes: Triple;
  /** Ambient light, and the ground colour it bounces off. */
  readonly environment: number;
  readonly bounce: number;
  readonly exposure: number;
  /** Backlight on figures, and the glint on the outlaw's hands and revolver. */
  readonly rim: number;
  readonly tell: number;
  /** Multiplies the visual style's sky dither. */
  readonly skyDither: number;
}

const GOLDEN_HOUR: VenuePalette = {
  zenith: 0x4c6f96, horizon: 0xe9a467, haze: [1.12, 0.98, 0.82],
  fog: 0xdf9c66, fogNear: 26, fogFar: 340,
  // Low, behind the outlaw, off to his left.
  sun: 0xffb469, sunIntensity: 6.2, sunDirection: [0.32, 0.36, -0.88],
  disc: { size: 1, color: [1, 0.93, 0.74] }, clouds: 1, stars: 0,
  mesa: 0xa8603c, motes: [1, 0.78, 0.45],
  environment: 1.45, bounce: 0x9a8066, exposure: 1.12,
  rim: 0xffa24d, tell: 0xffd9a0, skyDither: 1,
};

/*
 * skyDither, measured: grain averages out to the smooth gradient when strength x
 * RETRO.ditherSpread is exactly one level. Subtle sits just under that and Heavy just over,
 * so the best shared scale is a little above 1 whatever the sky. More brings the bands back.
 */

/** Late, hot afternoon: a high bleached sun and bone-pale haze. */
const BONE_HAZE: VenuePalette = {
  zenith: 0x5c86a8, horizon: 0xeedab4, haze: [1.03, 1, 0.93],
  fog: 0xead4ac, fogNear: 17, fogFar: 150,
  sun: 0xffe2b4, sunIntensity: 5.6, sunDirection: [0.42, 0.8, -0.5],
  disc: { size: 0.8, color: [1, 0.98, 0.9] }, clouds: 0.4, stars: 0,
  mesa: 0xc08e68, motes: [1, 0.86, 0.6],
  environment: 1.2, bounce: 0xb39a78, exposure: 0.98,
  rim: 0xffdfae, tell: 0xfff0cc, skyDither: 1.02,
};

/** The sun is under the hills: violet overhead, embers along the line. */
const EMBER_DUSK: VenuePalette = {
  zenith: 0x3a3a70, horizon: 0xcf7c5e, haze: [1.2, 0.88, 0.62],
  fog: 0xb27068, fogNear: 17, fogFar: 140,
  sun: 0xff9f74, sunIntensity: 2.6, sunDirection: [-0.34, 0.2, -0.92],
  // Too small to see: only its glow is left.
  disc: { size: 0.03, color: [1, 0.55, 0.3] }, clouds: 0.8, stars: 0.3,
  mesa: 0x59345a, motes: [0.7, 0.42, 0.34],
  environment: 1.5, bounce: 0x5c4650, exposure: 1.15,
  rim: 0xff8a5c, tell: 0xffc79e, skyDither: 1.04,
};

/** Just after sunset, from under a roof: the west is still pale, the porch is lamplit. */
const LAST_LIGHT: VenuePalette = {
  zenith: 0x36507e, horizon: 0xeaa98c, haze: [1.1, 0.92, 0.78],
  fog: 0xd99a84, fogNear: 17, fogFar: 130,
  sun: 0xffab8a, sunIntensity: 1.7, sunDirection: [0.62, 0.26, -0.74],
  disc: { size: 0.03, color: [1, 0.72, 0.5] }, clouds: 0.7, stars: 0.1,
  mesa: 0x7c4c5c, motes: [0.9, 0.6, 0.42],
  environment: 1.3, bounce: 0x6e5a58, exposure: 1.1,
  rim: 0xffa480, tell: 0xffd2a8, skyDither: 1.04,
};

/** Moonlight. No channel of the sky falls under half a level of Heavy Retro, where dither would clip. */
const MOONLIT: VenuePalette = {
  zenith: 0x0e1830, horizon: 0x2c4068, haze: [1.1, 1.06, 1],
  fog: 0x22314f, fogNear: 22, fogFar: 150,
  sun: 0x9fbcf0, sunIntensity: 1.5, sunDirection: [-0.3, 0.78, -0.5],
  disc: { size: 2.2, color: [0.86, 0.92, 1] }, clouds: 0.12, stars: 1,
  mesa: 0x141d36, motes: [0.3, 0.36, 0.5],
  environment: 2.6, bounce: 0x2a3040, exposure: 1.15,
  rim: 0x8fb4ff, tell: 0xffc88a, skyDither: 1.02,
};

export const VENUES: Record<VenueId, { readonly name: string; readonly palette: VenuePalette }> = {
  mainStreet: { name: 'Main Street', palette: GOLDEN_HOUR },
  dryGulch: { name: 'Dry Canyon Gulch', palette: BONE_HAZE },
  railCrossing: { name: 'Dusk Rail Crossing', palette: EMBER_DUSK },
  saloonPorch: { name: 'Saloon Porch', palette: LAST_LIGHT },
  lanternAlley: { name: 'Midnight Lantern Alley', palette: MOONLIT },
  // The sun is over the shooter's right shoulder, so it falls full on the targets.
  range: {
    name: 'Shooting Gallery',
    palette: {
      ...GOLDEN_HOUR, zenith: 0x4f7ba6, horizon: 0xe6b182, fog: 0xd9a478, fogNear: 34,
      sun: 0xffc58a, sunIntensity: 5.4, sunDirection: [0.52, 0.46, 0.72], exposure: 1.05,
    },
  },
  ambush: {
    name: 'Ambush on Main Street',
    palette: {
      zenith: 0x4c5276, horizon: 0xe08a54, haze: [1.14, 0.88, 0.7],
      fog: 0xc47a52, fogNear: 24, fogFar: 260,
      // Almost down beyond the hotel: long shadows across the street, and the men rimmed against them.
      sun: 0xff9656, sunIntensity: 7, sunDirection: [0.5, 0.24, -0.6],
      disc: { size: 1.35, color: [1, 0.55, 0.3] }, clouds: 1, stars: 0,
      mesa: 0x7e3c2e, motes: [1, 0.55, 0.3],
      environment: 2, bounce: 0x9a8474, exposure: 1.3,
      rim: 0xff7f3e, tell: 0xffc48a, skyDither: 1.1,
    },
  },
};

/** The trick-shot range. Targets are fanned out so that none hides another from the player's mark. */
export const RANGE = {
  runTime: 60,
  count: 3,
  /** Iron gongs, each under its own beam. Number 3 hangs at duelling distance, dead ahead. */
  gongs: [
    { x: -3.4, z: -8, beam: 2.15, radius: 0.2 },
    { x: 2.6, z: -11, beam: 2.6, radius: 0.25 },
    { x: -2.3, z: -14, beam: 2.9, radius: 0.3 },
    { x: 0, z: -DUEL.distance, beam: 2.7, radius: 0.38 },
    { x: 1.9, z: -21.5, beam: 3.4, radius: 0.44 },
  ],
  /** The one the draw stopwatch is shot at. */
  drawGong: 3,
  swing: {
    /** Chain length as a multiple of the plate's radius. */
    hang: 2.6,
    /** Speed (rad/s) a centre hit gives a plate of `standard` radius; an edge hit adds `offCentre`. */
    push: 1.5, standard: 0.3, offCentre: 0.7,
    maxSpeed: 3.4,
    damping: 0.55,
    /** Turning on its two chains when hit left or right of centre. */
    twist: 7, twistStiffness: 60, twistDamping: 1.1,
    /** A gong pays again only after this long, so nobody can stand and ring one. */
    quiet: 3,
  },
  bottle: {
    count: 6, hitRadius: 0.17, gravity: 9.81, spin: 7,
    /** Thrown up from behind the fence. */
    from: { x: 2.3, y: 0.3, zNear: -9.2, zFar: -13 },
    lift: 7.2, liftSpread: 1.3, drift: 0.9,
    /** Seconds between throws at the start of a run and at the end; pairs come after `pairs`. */
    every: 3, everyEnd: 1.25, pairs: 34,
  },
  shard: { count: 48, each: 9, speed: 2.6, life: 1.7 },
  can: {
    hitRadius: 0.14, gravity: 7.6, lift: 4.6, push: 0.55, side: 9, spin: 15, bounce: 0.34, friction: 0.5, bounces: 3,
    height: 0.19, radius: 0.075,
    /** Seconds before a fallen can is stood back up. */
    away: 4.5, awayEnd: 2,
  },
  /** Where the cans stand: planks this wide, their tops at y. */
  shelves: [
    { y: 1.05, z: -8, width: 3.6, cans: [-1.4, -0.5, 0.5, 1.4] },
    { y: 1.35, z: -11, width: 4, cans: [-1.6, 1.6] },
  ],
  points: {
    gong: 50, bottle: 100, can: 60,
    /** Share added for every metre beyond `near`. */
    near: 8, perMetre: 0.08,
    /** A can hit again before it lands pays this much more each time. */
    juggle: 60,
    /** Hits in a row for each step of the multiplier. */
    run: 3, maxMultiplier: 5,
  },
  board: { x: 3.25, y: 2, z: -7, turn: -0.43, width: 1.9 },
  /** How long the news of a best reload stays up. */
  newsTime: 2.4,
} as const;

/** Posse Ambush. Waves count from 1; `pace` multiplies the men's timings and shrinks as they get keener. */
export const POSSE = {
  /** Most men on the street at once, and most with a gun coming up or levelled. */
  pool: 4,
  aiming: 2,
  wave: { men: 3, moreMen: 1, mostMen: 12, together: 2, posts: 4, breather: 6, firstWait: 2.5 },
  pace: { step: 0.94, least: 0.62 },
  /** Metres a shot can stray at the player. */
  stray: { first: 0.6, step: 0.9, least: 0.2 },
  /** Between one man going down and the next stepping up. */
  arrival: { min: 0.6, max: 1.8 },
  hide: { min: 1.2, max: 3.0 },
  /** Hat or barrel showing, then coming up, then on the mark. The three never add up to less than `fair`. */
  tell: 0.85, rise: 0.4, aim: 0.75, fair: 1.25,
  /** How much of him shows during the tell: 0 hidden, 1 right up. */
  peek: 0.34,
  followUp: 0.55,
  secondShot: 0.35,
  lower: 0.4,
  /** Pinned for this much longer after a wound or a hat shot off. */
  shy: 2,
  sink: { time: 1.4, depth: 0.45, wait: 1 },
  tellSound: { gain: 5, rate: 0.8 },
  camp: {
    /** Hidden this long within `radius` of one spot brings a man round the side. */
    time: 8, radius: 1.1, again: 6,
    /** Eyes lower than this above the floor count as hiding. */
    low: 1.2,
    /** The flanker shows himself for this many times as long before he shoots. */
    warning: 2, walk: 1.3,
  },
  brass: { belt: 12, wave: 7, headshot: 2 },
  /** Share of a duel's bleeding, since the fight goes on: a gut wound leaves 12 seconds. */
  bleed: 0.42,
  score: {
    head: 100, heart: 75, bled: 50,
    /** Added for a man this far off, and for one dropped the moment he shows. */
    range: 50, rangeAt: 20, speed: 50, speedWithin: 3,
    wave: 100,
  },
  /** Seconds between redraws of the chalkboard while the numbers move. */
  chalk: 0.4,
} as const;

/** The campaign, in climbing order: where, and against which of OUTLAWS. */
export const LADDER = {
  rungs: [
    { venue: 'mainStreet', rival: 'greenhorn' },
    { venue: 'dryGulch', rival: 'cardsharp' },
    { venue: 'railCrossing', rival: 'preacher' },
    { venue: 'saloonPorch', rival: 'fanner' },
    { venue: 'lanternAlley', rival: 'regulator' },
  ] as readonly { readonly venue: VenueId; readonly rival: string }[],
  /** After changing venue, the count is held back this long so the player can look round. */
  arrivalTime: 1.8,
  /** The closing summary stays up at least this long. */
  summaryTime: 4.5,
} as const;

export type CueKind = 'gust' | 'awning' | 'crow' | 'hinge' | 'anvil';

export interface FalseCue {
  /** Also the name of its sound. */
  readonly kind: CueKind;
  /** Seconds from first to last sound, at normal pitch. */
  readonly length: number;
  readonly gain: number;
  readonly at: Triple;
  /** What the player drew on, to follow "That was". */
  readonly name: string;
}

/** Sudden Death. `perWin` figures are added for each win in the current streak. */
export const SUDDEN = {
  /** Each win multiplies the next man's delays by this, down to a floor. */
  haste: 0.96,
  hasteFloor: 0.6,
  /** Random wait before the bell. Only the long end stretches. */
  wait: { min: 3, max: 5.2, perWin: 0.55, limit: 14 },
  /** False cues per round. */
  count: { start: 1, perWin: 0.4, limit: 7 },
  /** Silence kept at the start of the count, between cues, and before the bell. */
  quietStart: 0.4,
  quietBetween: 0.25,
  /** Never under 0.35: that, plus the longest frame a cue can start late by. */
  quietBefore: 0.41,
  /** How many of CUES are in play at first, and wins needed for each further one. */
  kinds: { start: 3, winsPerKind: 2 },
  /** Per win, how strongly the draw leans towards the bell-like end of CUES. */
  lean: 0.12,
  /** Cues are sped up by at most this much, so no two sound quite the same. */
  pitchSpread: 0.1,
  /** A foul this soon after a cue has died away still counts as falling for it. */
  temptedFor: 0.5,
  /** A gust is heard in this many places in turn, this far apart in time and space. */
  gust: { steps: 3, delay: 0.3, stride: 7 },
} as const;

/** False cues, from the least to the most like the bell. */
export const CUES: readonly FalseCue[] = [
  { kind: 'gust', length: 1.7, gain: 1.9, at: [-7, 1.2, -7.5], name: 'the wind' },
  { kind: 'awning', length: 1, gain: 2.4, at: [-3.9, 2.4, -14.2], name: 'the awning' },
  { kind: 'crow', length: 1.15, gain: 5, at: [17, 17, -46], name: 'a crow' },
  { kind: 'hinge', length: 0.8, gain: 1.6, at: [6.6, 1.4, -8], name: 'a dry hinge' },
  { kind: 'anvil', length: 1.05, gain: 5, at: [26, 1.2, -38], name: 'the anvil' },
];
