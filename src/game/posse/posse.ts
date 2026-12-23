import type * as THREE from 'three';
import type { Post } from '../../world/venues/ambush.ts';
import type { OutlawExpression } from '../ai/outlawBrain.ts';
import type { HitZone } from '../ballistics.ts';
import { OUTLAW, POSSE, WOUNDS } from '../config.ts';
import { Vitals } from '../vitals.ts';

type State = 'away' | 'hidden' | 'tell' | 'rising' | 'aiming' | 'lowering' | 'staggered' | 'moving' | 'down' | 'sinking';
export type Blow = 'graze' | 'wound' | 'fatal';

export interface WavePlan {
  readonly men: number;
  /** How many of them at once. */
  readonly together: number;
  /** How far down the list of posts they spread. */
  readonly posts: number;
  /** Multiplies their timings. */
  readonly pace: number;
  /** Metres a shot can stray at the player. */
  readonly stray: number;
}

export function planWave(wave: number, posts: number): WavePlan {
  const { wave: w, pace, stray, tell, rise, aim, fair } = POSSE;
  const past = wave - 1;
  return {
    men: Math.min(w.mostMen, w.men + w.moreMen * past),
    together: Math.min(POSSE.pool, w.together + Math.floor(past / 2)),
    posts: Math.min(posts, w.posts + past),
    pace: Math.max(pace.least, fair / (tell + rise + aim), pace.step ** past),
    stray: Math.max(stray.least, stray.first * stray.step ** past),
  };
}

function smooth(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

/** One man's place in the fight. OutlawModel poses him from `expression`. */
export class Gunman {
  readonly expression: OutlawExpression = {
    breath: 0, shoulder: 0, twitch: 0, bow: 0, rock: 0, grab: 0, aim: 0, hip: false, flinch: 0, kneel: 0,
    duck: 1, clutch: 0, surrender: 0, fall: 0, gun: 'hand', recoil: 0, x: 0, stride: 0,
  };
  readonly vitals = new Vitals();
  readonly index: number;
  state: State = 'away';
  post: Post | null = null;
  /** Seconds since he began to show himself. */
  showing = 0;
  /** 0 out of sight .. 1 right up. */
  up = 0;
  flanking = false;
  /** Shots left before he goes back down. */
  shots = 0;
  /** Time left in the current state. */
  timer = 0;
  private from = 0;
  private span = 1;

  constructor(index: number) {
    this.index = index;
  }

  /** On his feet and in the fight. */
  get alive(): boolean {
    return this.state !== 'away' && this.state !== 'down' && this.state !== 'sinking';
  }

  /** Showing himself, or about to. These are what the limit on guns counts. */
  get exposed(): boolean {
    return this.state === 'tell' || this.state === 'rising' || this.state === 'aiming';
  }

  enter(state: State, time: number): void {
    this.state = state;
    this.timer = this.span = time;
    this.from = this.up;
  }

  /** Moves `up` from where it was towards `goal` over the current state. */
  slide(goal: number, over = this.span): void {
    this.up = this.from + (goal - this.from) * smooth((this.span - this.timer) / over);
  }

  /** Turns the state into a pose. */
  pose(dt: number): void {
    const e = this.expression;
    const { state } = this;
    const k = 1 - Math.exp(-14 * dt);
    const post = this.post!;
    if (post.hides === 'crouch') {
      e.x = post.at.x;
      e.duck = 1 - this.up;
    } else {
      const x = post.hideX + (post.at.x - post.hideX) * this.up;
      e.stride = dt > 0 ? (x - e.x) / dt : 0;
      e.x = x;
      e.duck = 0;
    }
    e.aim += ((state === 'aiming' ? 1 : state === 'rising' ? 0.55 : 0) - e.aim) * k * 0.7;
    e.flinch += ((state === 'staggered' ? 0.8 : 0) - e.flinch) * k;
    e.recoil *= Math.exp(-9 * dt);
    if (state === 'down') e.fall = Math.min(1, e.fall + dt / OUTLAW.fallTime);
  }
}

export interface PosseEvents {
  /** He is about to come up from `gunman.post`. */
  onPost(gunman: Gunman): void;
  onTell(gunman: Gunman): void;
  onFire(gunman: Gunman): void;
  onFlank(gunman: Gunman): void;
  /** Hit, or bled out. */
  onDown(gunman: Gunman): void;
  onAway(gunman: Gunman): void;
  onCleared(): void;
}

const between = (random: () => number, range: { readonly min: number; readonly max: number }) =>
  range.min + (range.max - range.min) * random();

/**
 * Runs the gunmen through a wave: who steps up, where, and whose turn it is to show himself.
 * It never decides that a shot hits: `onFire` sends a real bullet.
 */
export class Posse {
  readonly men: readonly Gunman[] = Array.from({ length: POSSE.pool }, (_, i) => new Gunman(i));
  plan: WavePlan;
  /** Men of this wave still to be put down. */
  left = 0;
  private toCome = 0;
  private arrival = 0;
  private fighting = false;
  /** How long the player has kept hidden around `campX`, `campZ`. */
  private camped = 0;
  private campX = 0;
  private campZ = 0;
  private readonly posts: readonly Post[];
  private readonly flanks: readonly Post[];
  private readonly events: PosseEvents;
  private readonly random: () => number;

  constructor(posts: readonly Post[], flanks: readonly Post[], events: PosseEvents, random: () => number = Math.random) {
    this.posts = posts;
    this.flanks = flanks;
    this.events = events;
    this.random = random;
    this.plan = planWave(1, posts.length);
  }

  start(wave: number): void {
    this.plan = planWave(wave, this.posts.length);
    this.left = this.toCome = this.plan.men;
    this.arrival = this.camped = 0;
    this.fighting = true;
  }

  /** Everyone gone at once, for a change of scene. */
  clear(): void {
    this.fighting = false;
    for (const man of this.men) {
      if (man.state !== 'away') this.events.onAway(man);
      man.state = 'away';
      man.post = null;
    }
  }

  /** The player is down: nobody shoots any more. */
  standDown(): void {
    this.fighting = false;
    for (const man of this.men) if (man.alive && man.state !== 'hidden') man.enter('lowering', POSSE.lower);
  }

  hit(man: Gunman, zone: HitZone): Blow {
    if (!man.alive) return 'graze';
    if (zone === 'head' || zone === 'heart') {
      this.drop(man);
      return 'fatal';
    }
    if (zone === 'hat') man.enter('lowering', POSSE.lower);
    else {
      const wound = zone === 'gut' || zone === 'leg' ? zone : 'arm';
      man.vitals.wound(WOUNDS.bleed[wound]);
      if (wound === 'gut') man.expression.clutch = 1;
      man.enter('staggered', WOUNDS.staggerTime[wound]);
    }
    return zone === 'hat' ? 'graze' : 'wound';
  }

  /** `hiding`: the player is ducked or out of everyone's sight. */
  update(dt: number, head: THREE.Vector3, hiding: boolean): void {
    if (this.fighting) {
      this.watchCover(dt, head, hiding);
      this.arrival -= dt;
      if (this.toCome > 0 && this.arrival <= 0) this.bringOn();
    }
    for (let i = 0; i < this.men.length; i++) {
      const man = this.men[i]!;
      if (man.state === 'away') continue;
      this.step(man, dt);
      if (man.post) man.pose(dt);
    }
  }

  private watchCover(dt: number, head: THREE.Vector3, hiding: boolean): void {
    const { camp } = POSSE;
    if (Math.hypot(head.x - this.campX, head.z - this.campZ) > camp.radius) {
      this.campX = head.x;
      this.campZ = head.z;
      this.camped = Math.min(0, this.camped);
    }
    if (hiding) this.camped += dt;
    else if (this.camped > 0) this.camped = Math.max(0, this.camped - dt * 0.5);
    if (this.camped < camp.time) return;
    const man = this.next('hidden');
    const post = man && this.freePost(this.flanks, this.flanks.length);
    if (!man || !post) return; // ask again next frame
    this.camped = -camp.again;
    man.flanking = true;
    this.events.onAway(man);
    this.place(man, post);
    man.enter('moving', camp.walk);
    this.events.onFlank(man);
  }

  private aiming(): number {
    let count = 0;
    for (let i = 0; i < this.men.length; i++) if (this.men[i]!.exposed) count++;
    return count;
  }

  private freePost(posts: readonly Post[], within: number): Post | null {
    const start = Math.floor(this.random() * within);
    for (let i = 0; i < within; i++) {
      const post = posts[(start + i) % within]!;
      // A body holds its place, so nobody steps up through it.
      let taken = false;
      for (let j = 0; j < this.men.length; j++) if (this.men[j]!.post === post) taken = true;
      if (!taken) return post;
    }
    return null;
  }

  /** The first man in `state` who isn't already on a flank. Plain loops here: this can run every frame. */
  private next(state: State): Gunman | null {
    for (let i = 0; i < this.men.length; i++) {
      const man = this.men[i]!;
      if (man.state === state && !(man.flanking && state === 'hidden')) return man;
    }
    return null;
  }

  private bringOn(): void {
    let alive = 0;
    for (let i = 0; i < this.men.length; i++) if (this.men[i]!.alive) alive++;
    if (alive >= this.plan.together) return;
    const man = this.next('away');
    if (!man) {
      // Every model is in use: the man who fell first is let go.
      let oldest: Gunman | null = null;
      for (let i = 0; i < this.men.length; i++) {
        const m = this.men[i]!;
        if (m.state === 'sinking') return;
        if (m.state === 'down' && m.expression.fall === 1 && (!oldest || m.timer < oldest.timer)) oldest = m;
      }
      oldest?.enter('sinking', POSSE.sink.time);
      return;
    }
    const post = this.freePost(this.posts, this.plan.posts);
    if (!post) return;
    this.toCome--;
    this.arrival = between(this.random, POSSE.arrival) * this.plan.pace;
    man.vitals.reset();
    man.flanking = false;
    man.expression.fall = man.expression.clutch = man.expression.flinch = 0;
    this.place(man, post);
    man.enter('hidden', between(this.random, POSSE.hide) * this.plan.pace * 0.5);
  }

  private place(man: Gunman, post: Post): void {
    man.post = post;
    man.up = 0;
    man.expression.x = post.hideX;
    man.expression.aim = 0;
    man.pose(0);
    this.events.onPost(man);
  }

  private drop(man: Gunman): void {
    man.enter('down', 0);
    this.left--;
    this.events.onDown(man);
    if (this.left > 0 || !this.fighting) return;
    this.fighting = false;
    this.events.onCleared();
  }

  private step(man: Gunman, dt: number): void {
    const { pace } = this.plan;
    man.timer -= dt;
    if (man.alive && man.vitals.update(dt)) {
      this.drop(man);
      return;
    }
    if (man.exposed) man.showing += dt;
    const over = man.timer <= 0;
    switch (man.state) {
      case 'moving':
      case 'hidden':
        if (!over || !this.fighting || this.aiming() >= POSSE.aiming) return;
        man.showing = 0;
        man.enter('tell', POSSE.tell * pace * (man.state === 'moving' ? POSSE.camp.warning : 1));
        this.events.onTell(man);
        return;
      case 'tell':
        man.slide(POSSE.peek, man.post!.hides === 'crouch' ? 0.35 : undefined);
        // Out from a corner is a few steps, not just standing up.
        if (over) man.enter('rising', POSSE.rise * pace * (man.post!.hides === 'step' ? 2 : 1));
        return;
      case 'rising':
        man.slide(1);
        if (!over) return;
        man.enter('aiming', POSSE.aim * pace);
        man.shots = this.random() < POSSE.secondShot ? 2 : 1;
        return;
      case 'aiming':
        man.up = 1;
        if (!over) return;
        man.expression.recoil = 1;
        this.events.onFire(man);
        if (!man.alive) return;
        if (--man.shots > 0) man.enter('aiming', POSSE.followUp);
        else man.enter('lowering', POSSE.lower * (man.post!.hides === 'step' ? 2 : 1));
        return;
      case 'staggered':
        if (over) man.enter('lowering', POSSE.lower * 1.5);
        return;
      case 'lowering':
        man.slide(0);
        if (over) man.enter('hidden', between(this.random, POSSE.hide) * pace + (man.vitals.bleeding ? POSSE.shy : 0));
        return;
      case 'down':
        // Between waves the street is cleared.
        if (!this.fighting && this.left === 0 && man.timer < -(OUTLAW.fallTime + POSSE.sink.wait)) man.enter('sinking', POSSE.sink.time);
        return;
      case 'sinking':
        if (!over) return;
        this.events.onAway(man);
        man.state = 'away';
        man.post = null;
        return;
    }
  }
}
