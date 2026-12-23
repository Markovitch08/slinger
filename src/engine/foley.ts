/**
 * Synthesises every sound effect into plain sample buffers at boot. No audio files
 * and no per-shot node graphs: playback is a buffer source through a panner.
 */
import { seededRandom } from './random.ts';

export const SAMPLE_RATE = 44100;

const random = seededRandom(1881);
const noise = () => random() * 2 - 1;
const TAU = Math.PI * 2;

function render(seconds: number, fill: (out: Float32Array) => void, peak = 0.9): Float32Array {
  const out = new Float32Array(Math.floor(seconds * SAMPLE_RATE));
  fill(out);
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  const k = max > 0 ? peak / max : 0;
  // A short fade keeps truncated tails from clicking.
  const fade = Math.min(out.length, 400);
  for (let i = 0; i < out.length; i++) {
    out[i]! *= k * Math.min(1, (out.length - i) / fade);
  }
  return out;
}

/** Adds decaying noise through a one-pole low-pass whose cutoff falls over time. */
function burst(
  out: Float32Array, at: number, gain: number, decay: number,
  cutoffStart: number, cutoffEnd: number, highpass = 0,
): void {
  let low = 0;
  let floor = 0;
  const start = Math.floor(at * SAMPLE_RATE);
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / SAMPLE_RATE;
    const envelope = Math.exp(-t / decay);
    if (envelope < 0.0005) break;
    const cutoff = cutoffEnd + (cutoffStart - cutoffEnd) * envelope;
    low += (1 - Math.exp((-TAU * cutoff) / SAMPLE_RATE)) * (noise() - low);
    let value = low;
    if (highpass > 0) {
      floor += (1 - Math.exp((-TAU * highpass) / SAMPLE_RATE)) * (low - floor);
      value = low - floor;
    }
    out[i]! += value * envelope * gain;
  }
}

function tone(
  out: Float32Array, at: number, freq: number, gain: number, decay: number, endFreq = freq, attack = 0.001,
): void {
  const start = Math.floor(at * SAMPLE_RATE);
  let phase = 0;
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / SAMPLE_RATE;
    const envelope = Math.exp(-t / decay) * Math.min(1, t / attack);
    if (t > attack && envelope < 0.0005) break;
    phase += (TAU * (endFreq + (freq - endFreq) * Math.exp(-t / decay))) / SAMPLE_RATE;
    out[i]! += Math.sin(phase) * envelope * gain;
  }
}

const recipes = {
  gunshot: () =>
    render(1.1, (o) => {
      burst(o, 0, 2.6, 0.012, 16000, 6000, 900); // supersonic crack
      burst(o, 0.002, 2.0, 0.07, 7000, 500); // muzzle blast
      burst(o, 0.01, 1.3, 0.24, 1600, 120); // body
      tone(o, 0.001, 150, 1.5, 0.09, 42); // chest thump
      for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i]! * 1.7);
    }, 0.98),
  echo: () =>
    render(3.4, (o) => {
      burst(o, 0.0, 0.5, 0.5, 700, 160);
      burst(o, 0.34, 0.75, 0.55, 900, 180);
      burst(o, 0.82, 0.42, 0.7, 600, 130);
      burst(o, 1.45, 0.22, 0.8, 420, 100);
    }, 0.7),
  bell: () =>
    render(4.5, (o) => {
      const strike = 262;
      const partials = [
        [0.5, 0.55, 2.6], [1, 0.9, 1.9], [1.19, 0.6, 1.5], [1.5, 0.42, 1.1],
        [2, 0.6, 0.9], [2.66, 0.3, 0.5], [3.02, 0.22, 0.4], [4.1, 0.16, 0.22],
      ] as const;
      for (const [ratio, gain, decay] of partials) {
        tone(o, 0, strike * ratio, gain, decay);
        tone(o, 0, strike * ratio * 1.0035, gain * 0.5, decay); // slow beating
      }
      burst(o, 0, 0.6, 0.012, 6000, 2000, 500);
    }),
  // "C-O-L-T": the sear notches, then the bolt dropping into the cylinder.
  cock: () =>
    render(0.26, (o) => {
      for (const [at, gain, freq] of [[0, 0.5, 2900], [0.045, 0.6, 3300], [0.085, 0.75, 2600], [0.12, 1, 2050]] as const) {
        burst(o, at, gain, 0.006, 9000, 3000, 1200);
        tone(o, at, freq, gain * 0.35, 0.012);
        tone(o, at, freq * 1.73, gain * 0.2, 0.008);
      }
    }, 0.75),
  dryFire: () =>
    render(0.16, (o) => {
      burst(o, 0, 1, 0.007, 8000, 2500, 900);
      tone(o, 0, 1750, 0.5, 0.018);
      tone(o, 0, 3900, 0.2, 0.01);
    }, 0.75),
  gate: () =>
    render(0.16, (o) => {
      burst(o, 0, 0.7, 0.006, 7000, 2500, 800);
      tone(o, 0, 2300, 0.35, 0.016);
      burst(o, 0.05, 1, 0.008, 6000, 2000, 700);
      tone(o, 0.05, 1500, 0.4, 0.02);
    }, 0.6),
  /** One click of the cylinder turning at half-cock. */
  index: () =>
    render(0.09, (o) => {
      burst(o, 0, 1, 0.004, 8000, 3000, 1500);
      tone(o, 0, 3600, 0.4, 0.009);
      tone(o, 0, 2150, 0.25, 0.012);
    }, 0.55),
  /** The ejector rod sliding home against its spring. */
  rod: () =>
    render(0.2, (o) => {
      burst(o, 0, 0.35, 0.035, 5200, 2600, 1400);
      burst(o, 0.06, 1, 0.006, 7000, 2400, 900);
      tone(o, 0.06, 2700, 0.4, 0.028);
    }, 0.6),
  /** A revolver hitting the dirt and skipping. */
  clatter: () =>
    render(0.55, (o) => {
      for (const [at, gain] of [[0, 1], [0.12, 0.5], [0.2, 0.28]] as const) {
        burst(o, at, gain, 0.02, 3200, 500);
        tone(o, at, 1450, gain * 0.4, 0.05);
        tone(o, at, 2380, gain * 0.28, 0.035);
      }
    }, 0.75),
  heartbeat: () =>
    render(0.42, (o) => {
      tone(o, 0, 62, 1, 0.055, 38, 0.006);
      tone(o, 0.17, 54, 0.7, 0.06, 34, 0.006);
    }, 0.9),
  insert: () =>
    render(0.18, (o) => {
      burst(o, 0, 0.5, 0.02, 4000, 1500, 900);
      burst(o, 0.055, 1, 0.006, 6500, 2200, 700);
      tone(o, 0.055, 3100, 0.4, 0.022);
    }, 0.6),
  brass: () =>
    render(0.6, (o) => {
      const bounces = [[0, 1], [0.13, 0.55], [0.22, 0.32], [0.28, 0.18]] as const;
      for (const [at, gain] of bounces) {
        const f = 4300 + random() * 500;
        tone(o, at, f, gain, 0.075);
        tone(o, at, f * 1.52, gain * 0.6, 0.05);
        tone(o, at, f * 2.31, gain * 0.25, 0.03);
      }
    }, 0.55),
  ricochet: () =>
    render(0.75, (o) => {
      burst(o, 0, 1, 0.006, 12000, 5000, 2000);
      let phase = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / SAMPLE_RATE;
        const freq = 1250 + 2500 * Math.exp(-t * 3.4) + Math.sin(t * 190) * 60;
        phase += (TAU * freq) / SAMPLE_RATE;
        o[i]! += (Math.sin(phase) + 0.35 * Math.sin(phase * 2.01)) * 0.34 * Math.exp(-t * 5) * Math.min(1, t * 90);
      }
    }, 0.6),
  thudWood: () =>
    render(0.3, (o) => {
      burst(o, 0, 1.2, 0.022, 3800, 500);
      tone(o, 0, 260, 0.8, 0.045, 150);
      burst(o, 0.02, 0.4, 0.07, 5000, 1500, 1200); // splinters
    }, 0.8),
  thudDirt: () =>
    render(0.35, (o) => {
      burst(o, 0, 1, 0.05, 1500, 200);
      burst(o, 0.03, 0.35, 0.1, 3500, 1200, 600);
    }, 0.7),
  thudBody: () =>
    render(0.35, (o) => {
      burst(o, 0, 1, 0.045, 900, 130);
      tone(o, 0, 120, 0.9, 0.07, 55);
    }, 0.85),
  whizz: () =>
    render(0.34, (o) => {
      burst(o, 0.02, 1.2, 0.01, 14000, 6000, 2500);
      let low = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / o.length;
        low += 0.35 * (noise() - low);
        o[i]! += low * Math.sin(Math.PI * t) ** 3 * 0.5;
      }
    }, 0.8),
  leather: () =>
    render(0.34, (o) => {
      let hold = 0;
      let low = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / o.length;
        if (random() < 0.02 + 0.03 * Math.sin(t * 40) ** 2) hold = noise();
        low += 0.16 * (hold - low);
        o[i] = low * Math.sin(Math.PI * t);
      }
    }, 0.5),
  bodyFall: () =>
    render(0.8, (o) => {
      burst(o, 0, 0.7, 0.07, 700, 100);
      burst(o, 0.16, 1, 0.1, 900, 90);
      tone(o, 0.16, 90, 0.9, 0.1, 45);
      burst(o, 0.2, 0.3, 0.25, 2600, 700, 400);
    }, 0.85),
  chalk: () =>
    render(0.1, (o) => {
      burst(o, 0, 0.7, 0.012, 5000, 2000, 900);
      tone(o, 0, 900, 0.4, 0.015);
    }, 0.45),
  /** Looped, so its ends are cross-faded by the wind layer's own overlap below. */
  wind: () => {
    const length = 7 * SAMPLE_RATE;
    const overlap = SAMPLE_RATE;
    const raw = new Float32Array(length + overlap);
    let a = 0;
    let b = 0;
    for (let i = 0; i < raw.length; i++) {
      a += 0.045 * (noise() - a);
      b += 0.012 * (a - b);
      raw[i] = a - b;
    }
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      if (i < overlap) {
        const k = i / overlap;
        out[i] = raw[i]! * Math.sqrt(k) + raw[length + i]! * Math.sqrt(1 - k);
      } else out[i] = raw[i]!;
      out[i]! *= 5;
    }
    return out;
  },
  /** Plate iron on a chain: a hard strike, then clashing overtones that die from the top down. */
  gong: () =>
    render(2.6, (o) => {
      burst(o, 0, 0.9, 0.006, 11000, 4000, 1200);
      for (const [ratio, gain, decay] of [
        [1, 0.7, 0.85], [1.58, 0.6, 0.6], [2.24, 0.55, 0.42], [2.92, 0.4, 0.28], [4.15, 0.3, 0.16], [5.4, 0.2, 0.08],
      ] as const) {
        tone(o, 0, 620 * ratio, gain, decay);
        tone(o, 0, 620 * ratio * 1.006, gain * 0.5, decay);
      }
    }, 0.85),
  /** A bottle bursting, then the pieces coming down. */
  glass: () =>
    render(0.9, (o) => {
      burst(o, 0, 1.3, 0.014, 15000, 7000, 2500);
      burst(o, 0.01, 0.5, 0.09, 13000, 8000, 4500);
      for (let i = 0; i < 26; i++) {
        const at = 0.01 + random() ** 1.6 * 0.6;
        tone(o, at, 2900 + random() * 5200, 0.5 * (1 - at) * random(), 0.012 + random() * 0.035);
      }
    }, 0.8),
  /** An empty can: thin, boxy and gone at once. */
  tin: () =>
    render(0.34, (o) => {
      burst(o, 0, 0.9, 0.007, 9000, 3000, 900);
      for (const [freq, gain, decay] of [[840, 0.7, 0.05], [1370, 0.6, 0.04], [2210, 0.5, 0.03], [3480, 0.3, 0.018]] as const) {
        tone(o, 0, freq, gain, decay, freq * 0.96);
      }
    }, 0.75),
  // Sudden Death's false cues. Kept after the rest: they share one random stream.
  gust: () =>
    render(1.1, (o) => {
      let low = 0;
      let floor = 0;
      for (let i = 0; i < o.length; i++) {
        const swell = Math.sin((Math.PI * i) / o.length) ** 2;
        low += (0.03 + 0.1 * swell) * (noise() - low);
        floor += 0.012 * (low - floor);
        o[i] = (low - floor) * swell;
      }
    }, 0.8),
  /** Loose canvas cracking in the wind. */
  awning: () =>
    render(1, (o) => {
      for (const [at, gain] of [[0, 0.7], [0.15, 1], [0.27, 0.5], [0.44, 0.85], [0.6, 0.4], [0.76, 0.25]] as const) {
        burst(o, at, gain, 0.022, 2600, 350, 110);
        burst(o, at + 0.012, gain * 0.35, 0.06, 4200, 1500, 800);
      }
    }, 0.8),
  /** Three rasping caws. */
  crow: () =>
    render(1.15, (o) => {
      for (const [at, long, pitch] of [[0, 0.27, 560], [0.39, 0.27, 545], [0.79, 0.34, 520]] as const) {
        const start = Math.floor(at * SAMPLE_RATE);
        const count = Math.floor(long * SAMPLE_RATE);
        let phase = 0;
        for (let i = 0; i < count; i++) {
          const t = i / count;
          phase += (TAU * pitch * (1 + 0.16 * Math.sin(Math.PI * t) - 0.14 * t)) / SAMPLE_RATE;
          let voice = 0;
          for (let h = 1; h <= 7; h++) voice += Math.sin(phase * h) / (1 + Math.abs(h - 3) * 0.8);
          const rasp = 0.55 + 0.45 * Math.sin((TAU * 74 * i) / SAMPLE_RATE);
          o[start + i]! += (voice * rasp + noise() * 0.5) * Math.min(1, t * 14) * (1 - t) ** 0.7;
        }
      }
    }, 0.6),
  /** A dry hinge: the pin sticks and slips, faster as the door swings. */
  hinge: () =>
    render(0.8, (o) => {
      let phase = 0;
      let grip = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / o.length;
        phase += (TAU * (620 + 420 * t + 60 * Math.sin(t * 37))) / SAMPLE_RATE;
        grip = (grip + (38 + 46 * t) / SAMPLE_RATE) % 1;
        const voice = Math.sin(phase) + 0.6 * Math.sin(phase * 2.03) + 0.35 * Math.sin(phase * 3.1);
        o[i] = voice * (1 - grip) ** 2 * Math.sin(Math.PI * t) ** 0.6;
      }
    }, 0.5),
  /** One far-off hammer blow: the nearest thing to the bell, but thin, high and soon gone. */
  anvil: () =>
    render(1.05, (o) => {
      burst(o, 0, 0.5, 0.005, 9000, 3000, 1500);
      for (const [freq, gain, decay] of [[690, 0.4, 0.2], [1870, 0.9, 0.26], [2790, 0.5, 0.18], [4350, 0.3, 0.1]] as const) {
        tone(o, 0, freq, gain, decay);
      }
    }, 0.7),
} satisfies Record<string, () => Float32Array>;

export type SoundName = keyof typeof recipes;

export function synthesizeAll(): Record<SoundName, Float32Array> {
  const entries = Object.entries(recipes).map(([name, make]) => [name, make()]);
  return Object.fromEntries(entries) as Record<SoundName, Float32Array>;
}
