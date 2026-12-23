import * as THREE from 'three';
import { AudioEngine } from '../engine/audio.ts';
import { InputManager } from '../engine/input.ts';
import { Particles } from '../engine/particles.ts';
import { applyDesktopResolution, createRenderer } from '../engine/renderer.ts';
import { applyRetroStyle } from '../engine/retroMaterial.ts';
import { loadSettings, saveSettings } from '../engine/settings.ts';
import { XrSessionButton } from '../engine/xrSession.ts';
import { Caption } from '../world/caption.ts';
import { Curtain } from '../world/curtain.ts';
import { createWorldMaterials } from '../world/materials.ts';
import { MenuBoard } from '../world/menuBoard.ts';
import type { MenuAction, MenuState } from '../world/menuBoard.ts';
import { ModeBoard } from '../world/modeBoard.ts';
import { Stage } from '../world/stage.ts';
import { createWorldTextures } from '../world/textures.ts';
import { DESKTOP, RENDER, VISUAL_STYLES, XR } from './config.ts';
import type { VenueId } from './config.ts';
import type { DesktopHud } from './desktopHud.ts';
import { createHeroMaterials } from './heroMaterials.ts';
import { createHeroTextures } from './heroTextures.ts';
import { MODES } from './modes/registry.ts';
import type { GameMode, ModeContext, ModeDefinition } from './modes/registry.ts';
import { RecordBook } from './records.ts';

/** Longest step the simulation will take, e.g. after a background tab wakes up. */
const MAX_STEP = 1 / 20;

/** Runs the loop, routes the two boards and changes the scenery. Knows nothing about duels. */
export class Game {
  readonly input: InputManager;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(DESKTOP.fov.idle, 1, RENDER.near, RENDER.far);
  private readonly settings = loadSettings();
  private readonly records = new RecordBook();
  private readonly audio = new AudioEngine();
  private readonly particles = new Particles();
  private readonly caption = new Caption();
  private readonly curtain = new Curtain();
  private readonly stage: Stage;
  private readonly board: MenuBoard;
  private readonly modeBoard: ModeBoard;
  private readonly menu: MenuState;
  private readonly context: ModeContext;
  private readonly hud: DesktopHud;
  private definition: ModeDefinition = MODES[0]!;
  private mode: GameMode;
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

    const { scene, curtain } = this;
    const materials = createWorldMaterials(createWorldTextures());
    this.menu = {
      settings: this.settings, title: '', primary: '', options: [], lines: ['', ''], away: false, scalePending: false,
    };
    this.board = new MenuBoard(materials.planks, this.menu);
    this.modeBoard = new ModeBoard(
      materials.planks, MODES.map(({ id, name, blurb, record }) => ({ id, name, blurb, record: () => record(this.records) })),
    );
    this.stage = new Stage(scene, this.renderer, materials, this.audio, this.board.colliders, this.definition.venue);
    this.input = new InputManager(this.renderer, this.camera, this.settings.gunHand);
    this.input.terrain = this.stage;
    this.camera.add(curtain.mesh);
    scene.add(this.particles.mesh, this.board.group, this.modeBoard.group, this.caption.mesh, this.input.rig);

    this.context = {
      scene,
      audio: this.audio,
      input: this.input,
      particles: this.particles,
      caption: this.caption,
      stage: this.stage,
      materials: createHeroMaterials(createHeroTextures()),
      settings: this.settings,
      records: this.records,
      menu: this.menu,
      refreshMenu: () => this.refreshBoards(),
      travel: (venue, arrive) => curtain.drop(() => this.setScene(venue, arrive)),
      get travelling() {
        return curtain.closing;
      },
    };
    this.mode = this.definition.create(this.context);
    this.refreshBoards();

    new XrSessionButton(this.renderer, vrButton, () => VISUAL_STYLES[this.settings.visualStyle]);
    vrButton.addEventListener('click', () => this.audio.unlock());
    this.renderer.xr.addEventListener('sessionstart', () => {
      this.sessionStyle = this.settings.visualStyle;
      this.menu.scalePending = false;
      this.refreshBoards();
      document.body.classList.add('xr');
    });
    this.renderer.xr.addEventListener('sessionend', () => {
      document.body.classList.remove('xr');
      this.menu.scalePending = false;
      this.refreshBoards();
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

  private refreshBoards(): void {
    this.menu.away = this.definition !== MODES[0] || this.stage.id !== MODES[0]!.venue;
    this.board.refresh();
    this.modeBoard.setCurrent(this.definition.id);
  }

  /** Runs behind the curtain. Leaves nothing sounding, drifting or dimmed from the last scene. */
  private setScene(venue: VenueId, arrive: () => void): void {
    this.audio.stopAll();
    this.particles.clear();
    this.caption.set('');
    this.stage.daylight(1);
    this.stage.show(venue);
    this.modeBoard.group.visible = venue === MODES[0]!.venue;
    this.input.toMark();
    arrive();
    this.refreshBoards();
    // Anything new is compiled while the player can't see the hitch.
    this.renderer.compile(this.scene, this.camera);
  }

  private play(definition: ModeDefinition): void {
    this.curtain.drop(() => {
      this.mode.dispose();
      this.menu.options = [];
      this.definition = definition;
      this.setScene(definition.venue, () => (this.mode = definition.create(this.context)));
    });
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
    const { board, modeBoard, curtain } = this;
    if (this.mode.menuAvailable && frame.engaged && !curtain.closing) {
      const onMenu = board.point(frame.pointerOrigin, frame.pointerDirection);
      const onModes = !onMenu && modeBoard.point(frame.pointerOrigin, frame.pointerDirection);
      if (onMenu) modeBoard.clearPointer();
      onBoard = onMenu || onModes;
      if (onMenu && frame.trigger && board.hoveredAction) this.runAction(board.hoveredAction);
      else if (onModes && frame.trigger && modeBoard.hoveredAction) this.pickMode(modeBoard.hoveredAction);
    } else {
      board.clearPointer();
      modeBoard.clearPointer();
    }
    if (frame.confirm && !curtain.closing) this.mode.primaryAction();

    this.mode.update(frame, dt, onBoard);
    board.update();
    modeBoard.update();
    this.stage.update(dt);
    curtain.update(dt);
    this.particles.update(dt);
    this.audio.setListener(frame.headPosition, frame.headForward);
    this.hud.update(this.mode, frame);

    const inXr = this.renderer.xr.isPresenting;
    this.renderer.shadowMap.needsUpdate = !inXr || this.frameCount % XR.shadowInterval === 0;
    this.renderer.render(this.scene, this.camera);
  }

  private click(at: THREE.Vector3): void {
    this.audio.play('chalk', at, { gain: 0.9 });
    this.input.pulse('gun', 0.3, 20);
  }

  private pickMode(id: string): void {
    this.click(this.modeBoard.group.position);
    const definition = MODES.find((mode) => mode.id === id);
    if (definition && definition !== this.definition) this.play(definition);
  }

  private runAction(action: MenuAction): void {
    const { settings, menu } = this;
    this.click(this.board.group.position);
    switch (action.type) {
      case 'primary':
        this.mode.primaryAction();
        return;
      case 'town':
        this.play(MODES[0]!);
        return;
      case 'option':
        this.mode.option(menu.options[action.index]!.id);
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
    this.refreshBoards();
  }
}
