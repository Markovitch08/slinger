import type * as THREE from 'three';
import { SAMPLE_RATE, synthesizeAll } from './foley.ts';
import type { SoundName } from './foley.ts';

interface Voice {
  gain: GainNode;
  panner: PannerNode;
  echo: GainNode;
}

const VOICES = 24;

export interface PlayOptions {
  gain?: number;
  rate?: number;
  /** Amount sent to the street's slap-back delay. */
  echo?: number;
  delay?: number;
}

const DEFAULTS: PlayOptions = {};

export class AudioEngine {
  private readonly samples = synthesizeAll();
  private context: AudioContext | null = null;
  private readonly buffers = new Map<SoundName, AudioBuffer>();
  private readonly voices: Voice[] = [];
  private nextVoice = 0;

  /** Browsers only allow sound after a user gesture; safe to call on every one. */
  unlock(): void {
    if (this.context) {
      if (this.context.state !== 'running') void this.context.resume();
      return;
    }
    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;
    for (const [name, data] of Object.entries(this.samples)) {
      const buffer = context.createBuffer(1, data.length, SAMPLE_RATE);
      buffer.getChannelData(0).set(data);
      this.buffers.set(name as SoundName, buffer);
    }

    const master = context.createDynamicsCompressor();
    master.threshold.value = -9;
    master.ratio.value = 5;
    master.attack.value = 0.002;
    master.connect(context.destination);

    // Slap-back off the false fronts: two delays feeding back through a low-pass.
    const echoIn = context.createGain();
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 1500;
    tone.connect(master);
    for (const [time, gain] of [[0.115, 0.4], [0.31, 0.26]] as const) {
      const delay = context.createDelay(1);
      delay.delayTime.value = time;
      const level = context.createGain();
      level.gain.value = gain;
      const feedback = context.createGain();
      feedback.gain.value = 0.32;
      echoIn.connect(delay);
      delay.connect(feedback).connect(delay);
      delay.connect(level).connect(tone);
    }

    for (let i = 0; i < VOICES; i++) {
      const gain = context.createGain();
      const echo = context.createGain();
      const panner = context.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.5;
      panner.rolloffFactor = 0.7;
      gain.connect(panner).connect(master);
      gain.connect(echo).connect(echoIn);
      this.voices.push({ gain, panner, echo });
    }
    this.startWind(context, master);
  }

  private startWind(context: AudioContext, master: AudioNode): void {
    // Two detuned loops, panned apart, each swelling on its own slow cycle.
    for (const [rate, pan, swell, cutoff] of [[0.8, -0.6, 0.071, 420], [1.13, 0.6, 0.113, 760]] as const) {
      const source = context.createBufferSource();
      source.buffer = this.buffers.get('wind')!;
      source.loop = true;
      source.playbackRate.value = rate;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = cutoff;
      filter.Q.value = 0.8;
      const level = context.createGain();
      level.gain.value = 0.16;
      const gust = context.createOscillator();
      gust.frequency.value = swell;
      const depth = context.createGain();
      depth.gain.value = 0.09;
      const sweep = context.createGain();
      sweep.gain.value = cutoff * 0.35;
      const side = context.createStereoPanner();
      side.pan.value = pan;
      gust.connect(depth).connect(level.gain);
      gust.connect(sweep).connect(filter.frequency);
      source.connect(filter).connect(level).connect(side).connect(master);
      source.start();
      gust.start();
    }
  }

  setListener(position: THREE.Vector3, forward: THREE.Vector3): void {
    if (!this.context) return;
    const l = this.context.listener;
    if (l.positionX) {
      l.positionX.value = position.x;
      l.positionY.value = position.y;
      l.positionZ.value = position.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
    } else {
      // Firefox has only the older setters.
      l.setPosition(position.x, position.y, position.z);
      l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  play(name: SoundName, at: THREE.Vector3, options: PlayOptions = DEFAULTS): void {
    const context = this.context;
    if (!context) return;
    const voice = this.voices[this.nextVoice]!;
    this.nextVoice = (this.nextVoice + 1) % VOICES;
    voice.gain.gain.value = options.gain ?? 1;
    voice.echo.gain.value = options.echo ?? 0;
    voice.panner.positionX.value = at.x;
    voice.panner.positionY.value = at.y;
    voice.panner.positionZ.value = at.z;
    const source = context.createBufferSource();
    source.buffer = this.buffers.get(name)!;
    source.playbackRate.value = options.rate ?? 1;
    source.connect(voice.gain);
    source.start(context.currentTime + (options.delay ?? 0));
  }
}
