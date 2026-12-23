import * as THREE from 'three';
import { AudioEngine } from '../engine/audio.ts';
import { InputManager } from '../engine/input.ts';
import { Particles } from '../engine/particles.ts';
import { applyDesktopResolution, createRenderer } from '../engine/renderer.ts';
import { applyRetroStyle } from '../engine/retroMaterial.ts';
import { loadSettings, saveSettings } from '../engine/settings.ts';
import { XrSessionButton } from '../engine/xrSession.ts';
import { Caption } from '../world/caption.ts';
import { bakeEnvironment, createSun } from '../world/lighting.ts';
import { MenuBoard } from '../world/menuBoard.ts';
import type { MenuAction, MenuState } from '../world/menuBoard.ts';
import { createBarrels, DustMotes, Tumbleweeds } from '../world/props.ts';
import { createMesas, createSky } from '../world/sky.ts';
import { createStreet, floorHeightAt } from '../world/street.ts';
import { createWorldTextures } from '../world/textures.ts';
import { DESKTOP, PALETTE, RENDER, VISUAL_STYLES, XR } from './config.ts';
import { createHeroTextures } from './heroTextures.ts';
import { MODES } from './modes/registry.ts';
import type { GameMode } from './modes/registry.ts';
import type { DesktopHud } from './desktopHud.ts';

/** Longest step the simulation will take, e.g. after a background tab wakes up. */
const MAX_STEP = 1 / 20;

/** Builds the world, runs the loop, and routes the menu. Knows nothing about duels. */
export class Game {
  readonly input: InputManager;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(DESKTOP.fov.idle, 1, RENDER.near, RENDER.far);
  private readonly settings = loadSettings();
  private readonly audio = new AudioEngine();
  private readonly particles = new Particles();
  private readonly tumbleweeds = new Tumbleweeds();
  private readonly motes = new DustMotes();
  private readonly board: MenuBoard;
  private readonly menu: MenuState;
  private readonly mode: GameMode;
  private readonly hud: DesktopHud;
  /** Style whose framebuffer scale the current VR session was opened with. */
  private sessionStyle = this.settings.visualStyle;
  private last = 0;
  private frameCount = 0;
  private wasEngaged = false;

  constructor(canvas: HTMLCanvasElement, vrButton: HTMLButtonElement, hud: DesktopHud) {
    this.hud = hud;
    this.renderer = createRenderer(canvas);
    applyRetroStyle(VISUAL_STYLES[this.settings.visualStyle]);
    applyDesktopResolution(this.renderer, this.camera, VISUAL_STYLES[this.settings.visualStyle]);

    const { scene } = this;
    const sky = createSky();
    scene.fog = new THREE.Fog(PALETTE.fog, 26, 340);
    scene.environment = bakeEnvironment(this.renderer, sky);
    scene.environmentIntensity = 1.45;

    const textures = createWorldTextures();
    const street = createStreet(textures);
    const barrels = createBarrels(textures);
    const sun = createSun();
    const caption = new Caption();
    this.menu = {
      settings: this.settings, duelLabel: '', rival: '', wins: 0, losses: 0, bestDraw: null, scalePending: false,
    };
    this.board = new MenuBoard(textures, this.menu);
    this.input = new InputManager(this.renderer, this.camera, this.settings.gunHand);
    scene.add(
      sky, createMesas(), street.group, barrels.mesh, sun, sun.target, this.tumbleweeds.mesh,
      this.motes.mesh, this.particles.mesh, this.board.group, caption.mesh, this.input.rig,
    );

    const colliders = [...street.colliders, ...barrels.colliders, ...this.board.colliders];
    this.input.terrain = { obstacles: colliders, floorAt: floorHeightAt };
    this.mode = MODES[0]!.create({
      scene,
      audio: this.audio,
      input: this.input,
      particles: this.particles,
      caption,
      colliders,
      textures: createHeroTextures(),
      settings: this.settings,
      menu: this.menu,
      refreshMenu: () => this.board.refresh(),
      setDaylight: (level) => (this.renderer.toneMappingExposure = RENDER.exposure * level),
    });

    new XrSessionButton(this.renderer, vrButton, () => VISUAL_STYLES[this.settings.visualStyle]);
    vrButton.addEventListener('click', () => this.audio.unlock());
    this.renderer.xr.addEventListener('sessionstart', () => {
      this.sessionStyle = this.settings.visualStyle;
      this.menu.scalePending = false;
      this.board.refresh();
      document.body.classList.add('xr');
    });
    this.renderer.xr.addEventListener('sessionend', () => {
      document.body.classList.remove('xr');
      this.menu.scalePending = false;
      this.board.refresh();
      this.mode.suspend();
      this.resize();
    });
    window.addEventListener('resize', () => this.resize());
  }

  /** Compiles every shader up front so the first shot doesn't hitch, then starts the loop. */
  async start(): Promise<void> {
    await this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setAnimationLoop((time) => this.frame(time));
  }

  unlockAudio(): void {
    this.audio.unlock();
  }

  private resize(): void {
    applyDesktopResolution(this.renderer, this.camera, VISUAL_STYLES[this.settings.visualStyle]);
  }

  private frame(time: number): void {
    const dt = Math.min(MAX_STEP, Math.max(0, (time - this.last) / 1000));
    this.last = time;
    this.frameCount++;

    const frame = this.input.update(dt);
    if (this.wasEngaged && !frame.engaged) this.mode.suspend();
    this.wasEngaged = frame.engaged;

    let onBoard = false;
    if (this.mode.menuAvailable && frame.engaged) {
      onBoard = this.board.point(frame.pointerOrigin, frame.pointerDirection);
      const action = this.board.hoveredAction;
      if (onBoard && frame.trigger && action) this.runAction(action);
    } else this.board.clearPointer();
    if (frame.confirm) this.mode.primaryAction();

    this.mode.update(frame, dt, onBoard);
    this.board.update();
    this.tumbleweeds.update(dt);
    this.motes.update(dt);
    this.particles.update(dt);
    this.audio.setListener(frame.headPosition, frame.headForward);
    this.hud.update(this.mode, frame);

    const inXr = this.renderer.xr.isPresenting;
    this.renderer.shadowMap.needsUpdate = !inXr || this.frameCount % XR.shadowInterval === 0;
    this.renderer.render(this.scene, this.camera);
  }

  private runAction(action: MenuAction): void {
    const { settings, menu } = this;
    this.audio.play('chalk', this.board.group.position, { gain: 0.9 });
    this.input.pulse('gun', 0.3, 20);
    switch (action.type) {
      case 'duel':
        this.mode.primaryAction();
        return;
      case 'style': {
        const inXr = this.renderer.xr.isPresenting;
        menu.scalePending =
          inXr && VISUAL_STYLES[action.value].xrScale !== VISUAL_STYLES[this.sessionStyle].xrScale;
        settings.visualStyle = action.value;
        applyRetroStyle(VISUAL_STYLES[action.value]);
        if (!inXr) this.resize();
        break;
      }
      case 'rival':
        this.mode.nextRival();
        return;
      case 'reload':
        settings.quickReload = action.quick;
        break;
      case 'hammer':
        settings.hammerMode = action.value;
        break;
      case 'hand':
        settings.gunHand = action.value;
        this.input.gunHand = action.value;
        break;
    }
    saveSettings(settings);
    this.board.refresh();
  }
}
