import * as THREE from 'three';
import type { GameSettings, SkillId, SoundSurface, WeaponId } from './types';
import type { ZombieKind } from './zombieData';
import { WEAPONS } from './config';

interface Spatial {
  x: number;
  y: number;
  z: number;
}

type AudioCategory = 'sfx' | 'ui' | 'ambient';
type SynthCtx = BaseAudioContext;
type SoundSpec = { duration: number; build: (ctx: SynthCtx, out: AudioNode, noise: AudioBuffer) => void };

const MAX_2D_VOICES = 44;
const MAX_POSITIONAL_VOICES = 32;
const MAX_AUDIBLE_DISTANCE = 65;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function makeNoise(ctx: SynthCtx, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * Math.max(0.05, seconds)));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function tone(
  ctx: SynthCtx,
  out: AudioNode,
  type: OscillatorType,
  f0: number,
  f1: number,
  duration: number,
  level: number,
  delay = 0,
): void {
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, f0), t0);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + duration);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(level, t0 + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g);
  g.connect(out);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

function burst(
  ctx: SynthCtx,
  out: AudioNode,
  noise: AudioBuffer,
  duration: number,
  level: number,
  filter: BiquadFilterType,
  frequency: number,
  q = 0.8,
  delay = 0,
  attack = 0.003,
  frequencyEnd?: number,
): void {
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const biquad = ctx.createBiquadFilter();
  biquad.type = filter;
  biquad.frequency.setValueAtTime(Math.max(30, frequency), t0);
  if (frequencyEnd !== undefined) {
    biquad.frequency.exponentialRampToValueAtTime(Math.max(30, frequencyEnd), t0 + duration);
  }
  biquad.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(level, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(biquad);
  biquad.connect(g);
  g.connect(out);
  src.start(t0, 0, duration + 0.03);
  src.stop(t0 + duration + 0.04);
}

/** Inharmonic metallic ring (brass/steel clank) for medieval-steampunk weapon cues. */
function metalRing(
  ctx: SynthCtx,
  out: AudioNode,
  baseFreq: number,
  duration: number,
  level: number,
  delay = 0,
  partials: readonly number[] = [1, 1.47, 2.09, 2.71, 3.37],
): void {
  const t0 = ctx.currentTime + delay;
  for (let i = 0; i < partials.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = i % 2 === 0 ? 'triangle' : 'sine';
    const f = baseFreq * partials[i] * (1 + (Math.random() - 0.5) * 0.012);
    osc.frequency.setValueAtTime(f, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, f * 0.92), t0 + duration);
    const g = ctx.createGain();
    const lv = level / (1 + i * 0.75);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(lv, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration / (1 + i * 0.25));
    osc.connect(g);
    g.connect(out);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }
}

/** One-pole filtered noise impulse response with sparse early reflections (courtyard/cathedral reverb). */
function makeReverbImpulse(ctx: SynthCtx, seconds: number, decay: number, damp: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(1, len, rate);
  const data = buf.getChannelData(0);
  let lp = 0;
  const reflections: Array<[number, number]> = [
    [0.011, 0.5],
    [0.021, 0.38],
    [0.034, 0.3],
    [0.052, 0.22],
    [0.077, 0.16],
    [0.113, 0.11],
  ];
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const time = i / rate;
    const n = Math.random() * 2 - 1;
    lp += (n - lp) * damp;
    let v = lp * Math.pow(Math.max(0, 1 - t), decay);
    for (const [rt, rg] of reflections) {
      if (Math.abs(time - rt) < 1.2 / rate) v += (Math.random() * 2 - 1) * rg * 2.4;
    }
    data[i] = v * 0.72;
  }
  return buf;
}

/** Convolution reverb send/return: returns the dry+wet input bus for the sound layers. */
function reverbBus(
  ctx: SynthCtx,
  out: AudioNode,
  opts: {
    seconds?: number;
    decay?: number;
    damp?: number;
    wet?: number;
    preDelay?: number;
    /** Low-pass cutoff (Hz) applied to the whole voice for a duller, heavier report. */
    lowpass?: number;
    /** Low-shelf boost (dB) for extra weight/thump. */
    lowShelf?: number;
  } = {},
): AudioNode {
  const convFn = (ctx as SynthCtx & { createConvolver?: () => ConvolverNode }).createConvolver;
  if (typeof convFn !== 'function') return out;
  try {
    const input = ctx.createGain();
    let shaped: AudioNode = input;
    const filterFn = (ctx as SynthCtx & { createBiquadFilter?: () => BiquadFilterNode })
      .createBiquadFilter;
    if (typeof filterFn === 'function') {
      if (opts.lowShelf) {
        const shelf = ctx.createBiquadFilter();
        shelf.type = 'lowshelf';
        shelf.frequency.value = 190;
        shelf.gain.value = opts.lowShelf;
        shaped.connect(shelf);
        shaped = shelf;
      }
      if (opts.lowpass) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = opts.lowpass;
        lp.Q.value = 0.55;
        shaped.connect(lp);
        shaped = lp;
      }
    }
    const dry = ctx.createGain();
    dry.gain.value = 0.92;
    shaped.connect(dry);
    dry.connect(out);
    const conv = ctx.createConvolver();
    conv.buffer = makeReverbImpulse(ctx, opts.seconds ?? 1.1, opts.decay ?? 2.8, opts.damp ?? 0.32);
    const pre = ctx.createDelay(0.25);
    pre.delayTime.value = opts.preDelay ?? 0.016;
    const wet = ctx.createGain();
    wet.gain.value = opts.wet ?? 0.28;
    shaped.connect(pre);
    pre.connect(conv);
    conv.connect(wet);
    wet.connect(out);
    return input;
  } catch {
    return out;
  }
}

function steamChuff(
  ctx: SynthCtx,
  out: AudioNode,
  noise: AudioBuffer,
  duration: number,
  level: number,
  delay = 0,
  freq = 1800,
): void {
  burst(ctx, out, noise, duration, level, 'bandpass', freq, 0.65, delay, 0.022, freq * 0.55);
  burst(ctx, out, noise, duration * 0.72, level * 0.55, 'highpass', freq * 1.7, 0.8, delay + 0.01, 0.015);
}

/** Single bugle/brass note: scooped attack, growling saw+triangle body, brassy low-pass sweep and breath. */
function bugleNote(
  ctx: SynthCtx,
  out: AudioNode,
  noise: AudioBuffer,
  freq: number,
  delay: number,
  duration: number,
  level: number,
): void {
  const t0 = ctx.currentTime + delay;
  const end = t0 + duration;
  const mix = ctx.createGain();
  mix.gain.value = 1;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(freq * 0.972, t0);
  osc.frequency.exponentialRampToValueAtTime(freq, t0 + 0.05);
  const body = ctx.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(freq, t0);
  const oscGain = ctx.createGain();
  oscGain.gain.value = 0.58;
  const bodyGain = ctx.createGain();
  bodyGain.gain.value = 0.55;
  osc.connect(oscGain);
  oscGain.connect(mix);
  body.connect(bodyGain);
  bodyGain.connect(mix);
  // Slight lip/vibrato shimmer after the attack.
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 5.3;
  const lfoGain = ctx.createGain();
  lfoGain.gain.setValueAtTime(0, t0);
  lfoGain.gain.linearRampToValueAtTime(3.5, t0 + Math.min(0.24, duration * 0.6));
  lfo.connect(lfoGain);
  lfoGain.connect(osc.detune);
  lfoGain.connect(body.detune);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 1.15;
  filter.frequency.setValueAtTime(820, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.min(4600, freq * 4.5), t0 + 0.055);
  filter.frequency.exponentialRampToValueAtTime(Math.max(1100, freq * 2.7), t0 + Math.max(0.14, duration * 0.85));

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(level, t0 + 0.032);
  env.gain.linearRampToValueAtTime(level * 0.82, t0 + 0.085);
  env.gain.setValueAtTime(level * 0.82, Math.max(t0 + 0.1, end - 0.08));
  env.gain.exponentialRampToValueAtTime(0.0001, end + 0.07);
  mix.connect(filter);
  filter.connect(env);
  env.connect(out);

  // Brass breath attack / bell rasp.
  burst(ctx, out, noise, Math.min(0.09, Math.max(0.045, duration * 0.45)), level * 0.26, 'bandpass', Math.max(760, freq * 2.1), 0.85, delay, 0.008, Math.max(520, freq * 1.45));

  for (const n of [osc, body, lfo]) {
    n.start(t0);
    n.stop(end + 0.12);
  }
}

// ---------------------------------------------------------------------------
// Procedural sound bank (rendered to AudioBuffers and played via THREE.Audio)
// ---------------------------------------------------------------------------

const SOUND_SPECS: Record<string, SoundSpec> = {
  // --- UI ---------------------------------------------------------------
  ui_click: {
    duration: 0.07,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 880, 620, 0.045, 0.15);
      burst(c, o, n, 0.018, 0.06, 'highpass', 3600);
    },
  },
  ui_toggle: {
    duration: 0.12,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 760, 560, 0.04, 0.12);
      tone(c, o, 'triangle', 1040, 760, 0.045, 0.12, 0.045);
      burst(c, o, n, 0.02, 0.05, 'highpass', 3200);
    },
  },
  ui_tab: {
    duration: 0.09,
    build: (c, o, n) => {
      tone(c, o, 'sine', 640, 900, 0.055, 0.12);
      burst(c, o, n, 0.02, 0.05, 'highpass', 2800);
    },
  },
  ui_slider: {
    duration: 0.045,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 1250, 1050, 0.024, 0.065);
      burst(c, o, n, 0.014, 0.045, 'highpass', 4200);
    },
  },
  ui_back: {
    duration: 0.11,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 620, 360, 0.085, 0.14);
      burst(c, o, n, 0.03, 0.055, 'bandpass', 700);
    },
  },
  ui_open: {
    duration: 0.15,
    build: (c, o, n) => {
      burst(c, o, n, 0.11, 0.09, 'bandpass', 700, 0.9, 0, 0.004, 1800);
      tone(c, o, 'sine', 520, 860, 0.1, 0.065);
    },
  },
  ui_close: {
    duration: 0.15,
    build: (c, o, n) => {
      burst(c, o, n, 0.11, 0.09, 'bandpass', 1600, 0.9, 0, 0.004, 600);
      tone(c, o, 'sine', 820, 420, 0.1, 0.065);
    },
  },
  ui_confirm: {
    duration: 0.3,
    build: (c, o) => {
      tone(c, o, 'triangle', 660, 660, 0.08, 0.11);
      tone(c, o, 'triangle', 880, 880, 0.1, 0.11, 0.07);
      tone(c, o, 'sine', 1320, 1320, 0.16, 0.09, 0.13);
    },
  },
  ui_error: {
    duration: 0.24,
    build: (c, o, n) => {
      tone(c, o, 'sawtooth', 200, 150, 0.16, 0.13);
      burst(c, o, n, 0.12, 0.07, 'bandpass', 320);
    },
  },
  ui_buy: {
    duration: 0.28,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 1320, 1320, 0.06, 0.11);
      tone(c, o, 'triangle', 1760, 1760, 0.12, 0.11, 0.07);
      burst(c, o, n, 0.02, 0.05, 'highpass', 4000);
    },
  },
  ui_select: {
    duration: 0.08,
    build: (c, o, n) => {
      tone(c, o, 'sine', 540, 720, 0.045, 0.105);
      burst(c, o, n, 0.025, 0.05, 'bandpass', 1400);
    },
  },
  ui_start: {
    duration: 0.42,
    build: (c, o) => {
      tone(c, o, 'triangle', 440, 440, 0.16, 0.085);
      tone(c, o, 'triangle', 660, 660, 0.18, 0.085, 0.16);
      tone(c, o, 'triangle', 880, 880, 0.36, 0.095, 0.33);
    },
  },
  ui_pause: {
    duration: 0.13,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 540, 300, 0.1, 0.13);
      burst(c, o, n, 0.06, 0.07, 'lowpass', 400);
    },
  },

  // --- Weapons (medieval steampunk black-powder / brass mechanism) -------
  weapon_pistol: {
    duration: 0.72,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.9, decay: 2.6, damp: 0.24, wet: 0.28, lowpass: 2250, lowShelf: 5 });
      // muffled brass hand-cannon crack + thick powder body
      burst(c, bus, n, 0.07, 0.44, 'highpass', 1650, 0.65);
      burst(c, bus, n, 0.14, 0.5, 'bandpass', 880, 0.6, 0.004, 0.012, 420);
      burst(c, bus, n, 0.07, 0.08, 'highpass', 3800, 0.9, 0.006);
      tone(c, bus, 'sine', 132, 50, 0.18, 0.56);
      tone(c, bus, 'triangle', 260, 105, 0.075, 0.2);
      // damped brass cylinder ring
      metalRing(c, bus, 500, 0.26, 0.085, 0.012, [1, 1.42, 1.93, 2.5]);
      // clockwork hammer/lock click (softened)
      burst(c, bus, n, 0.028, 0.09, 'bandpass', 2100, 1.3, 0.055);
      tone(c, bus, 'square', 520, 340, 0.03, 0.045, 0.058);
    },
  },
  weapon_smg: {
    duration: 0.5,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.66, decay: 2.8, damp: 0.26, wet: 0.23, lowpass: 2000, lowShelf: 4 });
      // duller spring repeater thump + tight mechanical ratchet
      burst(c, bus, n, 0.05, 0.35, 'highpass', 1750, 0.7);
      burst(c, bus, n, 0.085, 0.4, 'bandpass', 1050, 0.75, 0.002, 0.01, 560);
      tone(c, bus, 'triangle', 175, 72, 0.09, 0.37);
      tone(c, bus, 'square', 700, 320, 0.026, 0.06);
      metalRing(c, bus, 620, 0.16, 0.065, 0.006, [1, 1.44, 2.02, 2.6]);
      // softened steam valve ratchet tick
      burst(c, bus, n, 0.03, 0.08, 'bandpass', 1650, 1.15, 0.04);
      tone(c, bus, 'square', 470, 300, 0.028, 0.042, 0.042);
    },
  },
  weapon_autoRifle: {
    duration: 0.58,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.72, decay: 2.7, damp: 0.26, wet: 0.24, lowpass: 2050, lowShelf: 4 });
      burst(c, bus, n, 0.06, 0.38, 'highpass', 1600, 0.68);
      burst(c, bus, n, 0.1, 0.4, 'bandpass', 980, 0.7, 0.003, 0.012, 520);
      tone(c, bus, 'triangle', 165, 70, 0.11, 0.36);
      metalRing(c, bus, 580, 0.18, 0.07, 0.01, [1, 1.45, 2.05]);
      steamChuff(c, bus, n, 0.14, 0.09, 0.035, 1400);
    },
  },
  weapon_shotgun: {
    duration: 1.25,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 1.5, decay: 2.5, damp: 0.2, wet: 0.36, lowpass: 1500, lowShelf: 8 });
      // heavy black-powder bombard: deep sub boom + muffled stone blast
      burst(c, bus, n, 0.4, 0.44, 'lowpass', 620, 0.4);
      burst(c, bus, n, 0.25, 0.24, 'bandpass', 1120, 0.6, 0.003, 0.008, 520);
      burst(c, bus, n, 0.1, 0.09, 'highpass', 2100, 0.8, 0.002);
      tone(c, bus, 'sine', 105, 36, 0.38, 0.33);
      tone(c, bus, 'sine', 68, 28, 0.52, 0.22, 0.02);
      tone(c, bus, 'triangle', 170, 68, 0.18, 0.1, 0.004);
      // powder smoke / vented steam afterblast
      burst(c, bus, n, 0.3, 0.12, 'lowpass', 360, 0.45, 0.045, 0.028);
      steamChuff(c, bus, n, 0.36, 0.055, 0.07, 950);
      // heavy brass/wood recoil knock
      metalRing(c, bus, 340, 0.32, 0.032, 0.025, [1, 1.36, 1.86]);
      burst(c, bus, n, 0.045, 0.06, 'bandpass', 480, 1.05, 0.085);
    },
  },
  weapon_lmg: {
    duration: 0.85,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 1.05, decay: 2.9, damp: 0.22, wet: 0.28, lowpass: 1800, lowShelf: 7 });
      // steam-driven heavy repeater: muffled pneumatic chuff + thick powder thud + dull brass clank
      burst(c, bus, n, 0.1, 0.28, 'highpass', 1350, 0.68);
      burst(c, bus, n, 0.12, 0.34, 'bandpass', 820, 0.68, 0.002, 0.01, 420);
      burst(c, bus, n, 0.19, 0.39, 'lowpass', 400, 0.42, 0.004);
      tone(c, bus, 'sine', 122, 44, 0.19, 0.45);
      tone(c, bus, 'triangle', 200, 78, 0.11, 0.16, 0.005);
      steamChuff(c, bus, n, 0.24, 0.1, 0.032, 1100);
      metalRing(c, bus, 380, 0.27, 0.062, 0.015, [1, 1.39, 1.94, 2.46]);
      burst(c, bus, n, 0.032, 0.065, 'bandpass', 1500, 1.15, 0.07);
      tone(c, bus, 'square', 370, 240, 0.034, 0.035, 0.072);
    },
  },
  weapon_rifle: {
    duration: 1.15,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 1.35, decay: 2.5, damp: 0.2, wet: 0.34, preDelay: 0.018, lowpass: 2400, lowShelf: 7 });
      // authoritative M1-style black-powder crack: sharp high crack + warm wooden body + brass ring
      burst(c, bus, n, 0.075, 0.4, 'highpass', 2300, 0.72);
      burst(c, bus, n, 0.16, 0.44, 'bandpass', 1180, 0.55, 0.003, 0.008, 560);
      burst(c, bus, n, 0.3, 0.38, 'lowpass', 560, 0.4, 0.004, 0.008);
      tone(c, bus, 'sine', 112, 36, 0.34, 0.46);
      tone(c, bus, 'triangle', 205, 82, 0.14, 0.14, 0.005);
      metalRing(c, bus, 470, 0.3, 0.055, 0.014, [1, 1.38, 1.92, 2.47]);
      steamChuff(c, bus, n, 0.25, 0.055, 0.06, 1050);
    },
  },
  rifle_ping: {
    duration: 0.82,
    build: (c, o, n) => {
      // Crisp M1 en-bloc clip eject "ding": bright high inharmonic brass/steel ring
      const bus = reverbBus(c, o, { seconds: 0.55, decay: 3.2, damp: 0.38, wet: 0.18, preDelay: 0.006, lowpass: 7200 });
      burst(c, bus, n, 0.014, 0.2, 'highpass', 5600, 0.9);
      metalRing(c, bus, 2520, 0.54, 0.38, 0.0, [1, 1.47, 2.02, 2.6, 3.18, 3.84]);
      metalRing(c, bus, 3680, 0.42, 0.16, 0.006, [1, 1.52, 2.14, 2.83]);
      burst(c, bus, n, 0.022, 0.11, 'bandpass', 4300, 1.3, 0.002);
      tone(c, bus, 'sine', 3150, 2860, 0.22, 0.09, 0.003);
    },
  },
  reload_rifle: {
    duration: 2.2,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.42, decay: 3.0, damp: 0.5, wet: 0.12 });
      // latch + empty clip slide out
      burst(c, bus, n, 0.04, 0.13, 'bandpass', 1800, 1.0, 0.08);
      metalRing(c, bus, 1650, 0.16, 0.08, 0.1, [1, 1.5, 2.15, 2.8]);
      burst(c, bus, n, 0.16, 0.09, 'bandpass', 900, 0.7, 0.26, 0.03);
      // fresh en-bloc clip slides down into the receiver and seats
      burst(c, bus, n, 0.24, 0.11, 'bandpass', 1250, 0.7, 1.18, 0.04, 780);
      burst(c, bus, n, 0.06, 0.17, 'lowpass', 520, 0.8, 1.46);
      tone(c, bus, 'triangle', 195, 105, 0.08, 0.12, 1.46);
      metalRing(c, bus, 980, 0.18, 0.06, 1.47, [1, 1.5, 2.1]);
      // bolt / operating rod slammed home and locked
      burst(c, bus, n, 0.05, 0.18, 'bandpass', 1450, 1.1, 1.66);
      metalRing(c, bus, 2100, 0.2, 0.09, 1.73, [1, 1.55, 2.25, 2.9]);
      burst(c, bus, n, 0.06, 0.15, 'highpass', 2600, 0.9, 1.78);
      tone(c, bus, 'triangle', 240, 150, 0.07, 0.09, 1.78);
    },
  },
  weapon_sniper: {
    duration: 1.8,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 2.25, decay: 2.3, damp: 0.18, wet: 0.42, preDelay: 0.024, lowpass: 2700, lowShelf: 7 });
      // muffled heavy black-powder rifle report with long rolling echo
      burst(c, bus, n, 0.09, 0.31, 'highpass', 2100, 0.75);
      burst(c, bus, n, 0.18, 0.35, 'bandpass', 1220, 0.48, 0.002, 0.005, 720);
      burst(c, bus, n, 0.62, 0.53, 'lowpass', 580, 0.35, 0.004, 0.006);
      tone(c, bus, 'sine', 108, 32, 0.6, 0.44);
      tone(c, bus, 'triangle', 235, 92, 0.13, 0.13, 0.006);
      metalRing(c, bus, 430, 0.42, 0.043, 0.018, [1, 1.36, 1.88, 2.45]);
      steamChuff(c, bus, n, 0.38, 0.07, 0.08, 980);
      // distant slap-back echo layers inside the long reverb tail
      burst(c, bus, n, 0.36, 0.11, 'lowpass', 420, 0.38, 0.24, 0.02);
      burst(c, bus, n, 0.32, 0.062, 'lowpass', 340, 0.38, 0.48, 0.02);
      burst(c, bus, n, 0.26, 0.037, 'lowpass', 290, 0.38, 0.74, 0.02);
    },
  },
  // --- Spent casing drop cues (crisp bright brass tinkle, per weapon weight) ---
  casing_pistol: {
    duration: 0.44,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.3, decay: 3.4, damp: 0.58, wet: 0.07 });
      for (const [d, g] of [[0, 0.16], [0.095, 0.1], [0.17, 0.062], [0.225, 0.036]] as const) {
        metalRing(c, bus, 2600, 0.11, g, d, [1, 1.62, 2.52, 3.4]);
        burst(c, bus, n, 0.015, g * 0.95, 'bandpass', 5200, 1.4, d);
      }
    },
  },
  casing_smg: {
    duration: 0.38,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.26, decay: 3.4, damp: 0.58, wet: 0.06 });
      for (const [d, g] of [[0, 0.14], [0.07, 0.085], [0.13, 0.052], [0.18, 0.03]] as const) {
        metalRing(c, bus, 3300, 0.09, g, d, [1, 1.68, 2.62, 3.5]);
        burst(c, bus, n, 0.013, g * 0.95, 'bandpass', 6200, 1.5, d);
      }
    },
  },
  casing_shotgun: {
    duration: 0.62,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.38, decay: 3.1, damp: 0.5, wet: 0.1 });
      for (const [d, g] of [[0, 0.18], [0.125, 0.11], [0.22, 0.07], [0.29, 0.042]] as const) {
        metalRing(c, bus, 1180, 0.16, g, d, [1, 1.68, 2.52, 3.2]);
        burst(c, bus, n, 0.02, g * 0.95, 'bandpass', 3900, 1.35, d);
        tone(c, bus, 'sine', 190, 115, 0.038, g * 0.32, d);
      }
    },
  },
  casing_lmg: {
    duration: 0.56,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.34, decay: 3.2, damp: 0.52, wet: 0.09 });
      for (const [d, g] of [[0, 0.16], [0.105, 0.1], [0.19, 0.062], [0.25, 0.036]] as const) {
        metalRing(c, bus, 1520, 0.14, g, d, [1, 1.6, 2.44, 3.3]);
        burst(c, bus, n, 0.018, g * 0.95, 'bandpass', 4700, 1.4, d);
        tone(c, bus, 'sine', 230, 140, 0.04, g * 0.3, d);
      }
    },
  },
  casing_sniper: {
    duration: 0.7,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 0.44, decay: 3.0, damp: 0.48, wet: 0.1 });
      for (const [d, g] of [[0, 0.15], [0.12, 0.095], [0.21, 0.06], [0.29, 0.036], [0.35, 0.02]] as const) {
        metalRing(c, bus, 2200, 0.17, g, d, [1, 1.58, 2.36, 3.12, 3.9]);
        burst(c, bus, n, 0.017, g * 0.95, 'bandpass', 5200, 1.45, d);
      }
    },
  },
  empty: {
    duration: 0.09,
    build: (c, o, n) => {
      tone(c, o, 'square', 900, 420, 0.035, 0.09);
      burst(c, o, n, 0.025, 0.13, 'highpass', 3600);
    },
  },
  reload_mag: {
    duration: 0.82,
    build: (c, o, n) => {
      burst(c, o, n, 0.08, 0.14, 'bandpass', 900, 0.8, 0.02);
      burst(c, o, n, 0.04, 0.12, 'highpass', 2600, 0.8, 0.12);
      burst(c, o, n, 0.06, 0.16, 'bandpass', 1200, 0.8, 0.26);
      burst(c, o, n, 0.05, 0.18, 'highpass', 3000, 0.8, 0.42);
      tone(c, o, 'triangle', 200, 120, 0.06, 0.1, 0.42);
      burst(c, o, n, 0.08, 0.14, 'bandpass', 800, 0.8, 0.58);
      tone(c, o, 'triangle', 260, 160, 0.05, 0.08, 0.58);
    },
  },
  reload_shotgun: {
    duration: 0.36,
    build: (c, o, n) => {
      burst(c, o, n, 0.05, 0.12, 'bandpass', 1400, 0.8);
      tone(c, o, 'triangle', 320, 200, 0.05, 0.1, 0.02);
      burst(c, o, n, 0.04, 0.12, 'highpass', 2600, 0.8, 0.16);
      tone(c, o, 'triangle', 200, 120, 0.04, 0.08, 0.16);
    },
  },
  reload_done: {
    duration: 0.17,
    build: (c, o, n) => {
      burst(c, o, n, 0.05, 0.18, 'highpass', 2600, 0.8);
      tone(c, o, 'triangle', 240, 140, 0.06, 0.11);
    },
  },
  switch_weapon: {
    duration: 0.22,
    build: (c, o, n) => {
      burst(c, o, n, 0.09, 0.12, 'bandpass', 500, 0.7);
      burst(c, o, n, 0.04, 0.1, 'highpass', 2400, 0.8, 0.08);
      tone(c, o, 'triangle', 210, 130, 0.06, 0.08, 0.08);
    },
  },
  weapon_ready: {
    duration: 0.13,
    build: (c, o, n) => {
      tone(c, o, 'sine', 900, 1200, 0.07, 0.08);
      burst(c, o, n, 0.025, 0.05, 'highpass', 3000);
    },
  },

  // --- Hit / player feedback -------------------------------------------
  hitmarker_hit: {
    duration: 0.09,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 1050, 900, 0.055, 0.14);
      burst(c, o, n, 0.018, 0.1, 'highpass', 4200);
    },
  },
  hitmarker_headshot: {
    duration: 0.11,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 1550, 1350, 0.05, 0.13);
      tone(c, o, 'sine', 2300, 1900, 0.05, 0.08, 0.02);
      burst(c, o, n, 0.02, 0.1, 'highpass', 4500);
    },
  },
  hitmarker_kill: {
    duration: 0.3,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 1080, 920, 0.06, 0.14);
      tone(c, o, 'triangle', 780, 620, 0.08, 0.14, 0.045);
      tone(c, o, 'sine', 1560, 1250, 0.14, 0.08, 0.045);
      burst(c, o, n, 0.02, 0.1, 'highpass', 4200);
    },
  },
  hit_immune: {
    duration: 0.16,
    build: (c, o, n) => {
      burst(c, o, n, 0.1, 0.17, 'lowpass', 500);
      tone(c, o, 'sine', 320, 240, 0.08, 0.075);
      burst(c, o, n, 0.02, 0.06, 'highpass', 2800);
    },
  },
  hit_shield: {
    duration: 0.11,
    build: (c, o, n) => {
      tone(c, o, 'sine', 1800, 1500, 0.06, 0.075);
      burst(c, o, n, 0.04, 0.075, 'highpass', 3500);
    },
  },
  shield_break: {
    duration: 0.42,
    build: (c, o, n) => {
      burst(c, o, n, 0.22, 0.4, 'highpass', 2600, 0.85);
      burst(c, o, n, 0.14, 0.25, 'bandpass', 1300, 1.1);
      tone(c, o, 'triangle', 1040, 220, 0.28, 0.26);
      tone(c, o, 'sine', 1620, 340, 0.2, 0.13, 0.012);
    },
  },
  player_hit: {
    duration: 0.24,
    build: (c, o, n) => {
      burst(c, o, n, 0.11, 0.33, 'lowpass', 420, 0.5);
      tone(c, o, 'sine', 120, 70, 0.2, 0.4);
    },
  },
  player_hit_lethal: {
    duration: 0.68,
    build: (c, o, n) => {
      burst(c, o, n, 0.11, 0.35, 'lowpass', 420, 0.5);
      tone(c, o, 'sine', 120, 40, 0.45, 0.4);
      burst(c, o, n, 0.5, 0.23, 'lowpass', 280, 0.4, 0.05);
    },
  },
  heal: {
    duration: 0.42,
    build: (c, o) => {
      tone(c, o, 'sine', 660, 990, 0.18, 0.11);
      tone(c, o, 'sine', 880, 1320, 0.22, 0.11, 0.12);
    },
  },
  skill_ammo: {
    duration: 0.42,
    build: (c, o, n) => {
      burst(c, o, n, 0.08, 0.14, 'bandpass', 900, 0.8);
      tone(c, o, 'triangle', 480, 720, 0.18, 0.1, 0.08);
      burst(c, o, n, 0.05, 0.12, 'highpass', 2800, 0.8, 0.18);
    },
  },
  skill_mark: {
    duration: 0.44,
    build: (c, o) => {
      tone(c, o, 'sine', 1200, 900, 0.22, 0.13);
      tone(c, o, 'sine', 950, 750, 0.18, 0.08, 0.14);
    },
  },

  // --- Explosives / world ------------------------------------------------
  explosion: {
    duration: 1.9,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 2.1, decay: 2.1, damp: 0.28, wet: 0.38, preDelay: 0.022 });
      // frag grenade: sharp detonator snap -> deep black-powder boom -> debris/stone rain -> smoke hiss
      burst(c, bus, n, 0.035, 0.42, 'highpass', 4200, 0.9);
      burst(c, bus, n, 0.55, 0.88, 'lowpass', 760, 0.4, 0.006, 0.005);
      burst(c, bus, n, 0.32, 0.5, 'bandpass', 1450, 0.55, 0.008, 0.008, 520);
      burst(c, bus, n, 0.16, 0.3, 'highpass', 3200, 0.8, 0.01);
      tone(c, bus, 'sine', 94, 31, 0.64, 0.58);
      tone(c, bus, 'sine', 62, 26, 0.85, 0.34, 0.02);
      tone(c, bus, 'triangle', 210, 60, 0.24, 0.18, 0.004);
      steamChuff(c, bus, n, 0.7, 0.16, 0.12, 1200);
      // flying shrapnel and falling masonry chips
      for (const [d, f, g] of [[0.18, 2400, 0.14], [0.27, 1900, 0.11], [0.37, 3100, 0.1], [0.49, 1500, 0.08], [0.63, 2600, 0.055], [0.8, 1200, 0.04]] as const) {
        burst(c, bus, n, 0.035, g, 'bandpass', f, 1.1, d);
        metalRing(c, bus, f * 0.45, 0.09, g * 0.5, d + 0.004, [1, 1.6]);
      }
      burst(c, bus, n, 0.5, 0.1, 'lowpass', 360, 0.4, 0.85, 0.12);
    },
  },
  flashbang: {
    duration: 1.15,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 1.15, decay: 3.0, damp: 0.5, wet: 0.2, preDelay: 0.012 });
      // flashbang: razor-bright air crack + pressure snap + high ringing shimmer, almost no low boom
      burst(c, bus, n, 0.045, 0.8, 'highpass', 5200, 0.9);
      burst(c, bus, n, 0.08, 0.52, 'bandpass', 3300, 0.75, 0.002, 0.004, 2200);
      burst(c, bus, n, 0.04, 0.36, 'bandpass', 6800, 1.0, 0.004);
      tone(c, bus, 'triangle', 920, 280, 0.06, 0.2);
      tone(c, bus, 'sine', 190, 72, 0.16, 0.26);
      burst(c, bus, n, 0.26, 0.14, 'lowpass', 520, 0.45, 0.012, 0.02);
      // metallic flash-canister ringing + bright shimmer partials
      metalRing(c, bus, 2420, 0.72, 0.14, 0.005, [1, 1.33, 1.76, 2.32, 2.94]);
      tone(c, bus, 'sine', 3600, 3500, 0.5, 0.075, 0.02);
      tone(c, bus, 'sine', 4900, 4750, 0.38, 0.05, 0.03);
      steamChuff(c, bus, n, 0.4, 0.12, 0.02, 4200);
      burst(c, bus, n, 0.24, 0.09, 'highpass', 3000, 0.8, 0.5, 0.04);
    },
  },
  tinnitus: {
    duration: 2.0,
    build: (c, o) => {
      // Constant-level partials with integer cycle counts over 2s for a seamless loop.
      const ring = (freq: number, level: number) => {
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = c.createGain();
        g.gain.value = level;
        osc.connect(g);
        g.connect(o);
        osc.start(0);
        osc.stop(2.0);
      };
      ring(1800, 0.16);
      ring(1860, 0.1);
      ring(900, 0.04);
    },
  },
  grenade_bounce: {
    duration: 0.15,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 520, 300, 0.07, 0.11);
      burst(c, o, n, 0.04, 0.09, 'bandpass', 1800, 0.9);
    },
  },
  impact_ice: {
    duration: 0.16,
    build: (c, o, n) => {
      burst(c, o, n, 0.08, 0.27, 'highpass', 2600, 0.9);
      tone(c, o, 'sine', 1300, 700, 0.05, 0.075);
    },
  },
  impact_wood: {
    duration: 0.16,
    build: (c, o, n) => {
      burst(c, o, n, 0.09, 0.28, 'bandpass', 420, 0.8);
      tone(c, o, 'sine', 180, 100, 0.05, 0.09);
    },
  },
  impact_snow: {
    duration: 0.18,
    build: (c, o, n) => {
      burst(c, o, n, 0.12, 0.28, 'lowpass', 900, 0.6);
      burst(c, o, n, 0.06, 0.1, 'bandpass', 1500, 0.8);
    },
  },
  impact_stone: {
    duration: 0.16,
    build: (c, o, n) => {
      burst(c, o, n, 0.08, 0.25, 'bandpass', 1100, 0.8);
      burst(c, o, n, 0.05, 0.11, 'lowpass', 500, 0.5);
    },
  },
  whiz: {
    duration: 0.17,
    build: (c, o, n) => {
      burst(c, o, n, 0.11, 0.17, 'bandpass', 1900, 1.2, 0, 0.004, 900);
      tone(c, o, 'sine', 1200, 600, 0.08, 0.055);
    },
  },

  // --- Jump / land -------------------------------------------------------
  jump: {
    duration: 0.2,
    build: (c, o, n) => {
      burst(c, o, n, 0.12, 0.11, 'bandpass', 600, 0.8, 0, 0.005, 1400);
      tone(c, o, 'triangle', 180, 120, 0.08, 0.07);
    },
  },
  land: {
    duration: 0.22,
    build: (c, o, n) => {
      burst(c, o, n, 0.16, 0.36, 'lowpass', 380, 0.5);
      tone(c, o, 'sine', 110, 55, 0.14, 0.22);
      burst(c, o, n, 0.05, 0.1, 'bandpass', 900, 0.8);
    },
  },

  // --- Zombies -----------------------------------------------------------
  growl_walker: {
    duration: 0.68,
    build: (c, o, n) => {
      burst(c, o, n, 0.5, 0.2, 'lowpass', 340, 0.6);
      tone(c, o, 'sawtooth', 95, 70, 0.5, 0.09);
    },
  },
  growl_runner: {
    duration: 0.48,
    build: (c, o, n) => {
      burst(c, o, n, 0.3, 0.15, 'bandpass', 700, 0.8);
      tone(c, o, 'sawtooth', 150, 110, 0.3, 0.07);
    },
  },
  growl_spitter: {
    duration: 0.58,
    build: (c, o, n) => {
      burst(c, o, n, 0.3, 0.13, 'bandpass', 1100, 0.9);
      tone(c, o, 'square', 180, 130, 0.28, 0.055);
      burst(c, o, n, 0.12, 0.1, 'bandpass', 1500, 0.8, 0.18);
    },
  },
  growl_brute: {
    duration: 0.88,
    build: (c, o, n) => {
      burst(c, o, n, 0.7, 0.3, 'lowpass', 260, 0.5);
      tone(c, o, 'sawtooth', 60, 40, 0.7, 0.14);
      burst(c, o, n, 0.4, 0.12, 'lowpass', 500, 0.5, 0.15);
    },
  },
  zombie_attack: {
    duration: 0.32,
    build: (c, o, n) => {
      burst(c, o, n, 0.18, 0.18, 'bandpass', 900, 0.9, 0, 0.004, 1600);
      tone(c, o, 'sawtooth', 160, 90, 0.18, 0.08);
    },
  },
  zombie_throw: {
    duration: 0.32,
    build: (c, o, n) => {
      burst(c, o, n, 0.22, 0.14, 'bandpass', 500, 0.7, 0, 0.004, 1400);
      tone(c, o, 'triangle', 140, 220, 0.18, 0.07);
    },
  },
  goo_splat: {
    duration: 0.3,
    build: (c, o, n) => {
      burst(c, o, n, 0.16, 0.25, 'lowpass', 1100, 0.6);
      burst(c, o, n, 0.1, 0.14, 'bandpass', 500, 0.8);
      tone(c, o, 'sine', 120, 70, 0.1, 0.1);
    },
  },
  zombie_death: {
    duration: 0.58,
    build: (c, o, n) => {
      burst(c, o, n, 0.45, 0.2, 'lowpass', 500, 0.6);
      tone(c, o, 'sawtooth', 180, 60, 0.45, 0.1);
    },
  },
  boss_slam: {
    duration: 0.8,
    build: (c, o, n) => {
      burst(c, o, n, 0.55, 0.78, 'lowpass', 240, 0.4);
      tone(c, o, 'sine', 70, 30, 0.5, 0.5);
      burst(c, o, n, 0.15, 0.18, 'bandpass', 900, 0.8);
    },
  },
  boss_door_break: {
    duration: 0.68,
    build: (c, o, n) => {
      burst(c, o, n, 0.18, 0.36, 'bandpass', 500, 0.8);
      burst(c, o, n, 0.4, 0.42, 'lowpass', 300, 0.4);
      tone(c, o, 'square', 120, 60, 0.25, 0.12);
    },
  },

  wave_start: {
    duration: 0.9,
    build: (c, o, n) => {
      tone(c, o, 'triangle', 196, 196, 0.6, 0.085);
      tone(c, o, 'triangle', 294, 294, 0.7, 0.075, 0.12);
      tone(c, o, 'sine', 440, 440, 0.7, 0.05, 0.2);
      burst(c, o, n, 0.4, 0.045, 'bandpass', 600, 0.7);
    },
  },
  wave_clear: {
    duration: 0.9,
    build: (c, o) => {
      tone(c, o, 'sine', 523, 523, 0.3, 0.08);
      tone(c, o, 'sine', 659, 659, 0.3, 0.08, 0.1);
      tone(c, o, 'sine', 784, 784, 0.35, 0.08, 0.2);
      tone(c, o, 'sine', 1046, 1046, 0.45, 0.08, 0.3);
    },
  },

  // --- Match flow --------------------------------------------------------
  bugle_countdown: {
    duration: 2.05,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 1.25, decay: 2.2, damp: 0.38, wet: 0.26, preDelay: 0.022 });
      // Urgent 4-note ascending bugle call (natural bugle harmonics C-E-G-C).
      bugleNote(c, bus, n, 523.25, 0.0, 0.17, 0.72);
      bugleNote(c, bus, n, 659.25, 0.19, 0.17, 0.74);
      bugleNote(c, bus, n, 783.99, 0.38, 0.17, 0.76);
      bugleNote(c, bus, n, 1046.5, 0.57, 0.5, 0.8);
    },
  },
  bugle_end: {
    duration: 4.15,
    build: (c, o, n) => {
      const bus = reverbBus(c, o, { seconds: 1.75, decay: 2.05, damp: 0.32, wet: 0.32, preDelay: 0.026 });
      // Distinct solemn 5-note falling bugle call (G-E-C-E-C) for match end.
      bugleNote(c, bus, n, 783.99, 0.0, 0.48, 0.74);
      bugleNote(c, bus, n, 659.25, 0.56, 0.42, 0.7);
      bugleNote(c, bus, n, 523.25, 1.08, 0.58, 0.74);
      bugleNote(c, bus, n, 659.25, 1.76, 0.42, 0.7);
      bugleNote(c, bus, n, 523.25, 2.28, 0.98, 0.76);
    },
  },
  match_start: {
    duration: 0.75,
    build: (c, o) => {
      tone(c, o, 'triangle', 440, 440, 0.16, 0.08);
      tone(c, o, 'triangle', 660, 660, 0.18, 0.08, 0.16);
      tone(c, o, 'triangle', 880, 880, 0.36, 0.09, 0.33);
    },
  },
  countdown_beep: {
    duration: 0.15,
    build: (c, o, n) => {
      tone(c, o, 'square', 660, 660, 0.09, 0.09);
      burst(c, o, n, 0.02, 0.05, 'highpass', 2000);
    },
  },
  countdown_final: {
    duration: 0.34,
    build: (c, o) => {
      tone(c, o, 'square', 880, 880, 0.2, 0.11);
      tone(c, o, 'triangle', 1320, 1320, 0.3, 0.09, 0.02);
    },
  },
  // --- Attacker killstreak: Gundam Fin Funnels + Star Wars Lightsaber beams ---
  funnel_whoosh: {
    duration: 0.45,
    build: (c, o, n) => {
      burst(c, o, n, 0.42, 0.24, 'bandpass', 420, 1.4, 0, 0.02, 1650);
      tone(c, o, 'sawtooth', 190, 520, 0.34, 0.06);
      tone(c, o, 'sine', 380, 740, 0.28, 0.045, 0.04);
    },
  },
  funnel_lock_beep: {
    duration: 0.13,
    build: (c, o) => {
      tone(c, o, 'sine', 1080, 1140, 0.075, 0.16);
      tone(c, o, 'square', 2160, 2160, 0.055, 0.045);
    },
  },
  funnel_lock_ready: {
    duration: 0.28,
    build: (c, o) => {
      tone(c, o, 'sine', 1320, 1320, 0.11, 0.17);
      tone(c, o, 'sine', 1760, 1760, 0.22, 0.18, 0.07);
      tone(c, o, 'triangle', 880, 1760, 0.18, 0.08, 0.05);
    },
  },
  funnel_saber_fire: {
    duration: 3.12,
    build: (c, o, n) => {
      // Lightsaber snap-hiss ignition burst
      burst(c, o, n, 0.34, 0.56, 'bandpass', 2400, 1.2, 0, 0.004, 680);
      tone(c, o, 'sawtooth', 420, 96, 0.24, 0.26, 0);
      // 3-second sustained twin-oscillator lightsaber plasma hum + low rumble + crackle
      const buildSustained = (type: OscillatorType, f0: number, f1: number, level: number) => {
        const t0 = c.currentTime + 0.03;
        const osc = c.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.linearRampToValueAtTime(f1, t0 + 2.95);
        const filt = c.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(1150, t0);
        filt.frequency.linearRampToValueAtTime(640, t0 + 3.0);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(level, t0 + 0.08);
        g.gain.setValueAtTime(level, t0 + 2.78);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.05);
        osc.connect(filt);
        filt.connect(g);
        g.connect(o);
        osc.start(t0);
        osc.stop(t0 + 3.08);
      };
      buildSustained('sawtooth', 86, 82, 0.22);
      buildSustained('sawtooth', 129.5, 124, 0.16);
      buildSustained('triangle', 54, 48, 0.24);
      // Sustained high-energy plasma sizzle
      burst(c, o, n, 2.95, 0.18, 'bandpass', 1450, 2.4, 0.06, 0.05, 920);
    },
  },
  match_end_win: {
    duration: 0.9,
    build: (c, o) => {
      tone(c, o, 'triangle', 523, 523, 0.25, 0.09);
      tone(c, o, 'triangle', 659, 659, 0.25, 0.09, 0.12);
      tone(c, o, 'triangle', 784, 784, 0.3, 0.09, 0.24);
      tone(c, o, 'sine', 1046, 1046, 0.5, 0.1, 0.36);
    },
  },
  match_end_lose: {
    duration: 0.9,
    build: (c, o) => {
      tone(c, o, 'triangle', 440, 440, 0.25, 0.09);
      tone(c, o, 'triangle', 330, 330, 0.3, 0.09, 0.15);
      tone(c, o, 'sine', 220, 220, 0.5, 0.1, 0.3);
    },
  },

  // --- Ambience ----------------------------------------------------------
  wind_loop: {
    duration: 3.0,
    build: (c, o, n) => {
      const src = c.createBufferSource();
      src.buffer = n;
      src.loop = true;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 380;
      lp.Q.value = 0.3;
      const g = c.createGain();
      g.gain.value = 0.08;
      src.connect(lp);
      lp.connect(g);
      g.connect(o);
      src.start(0);
    },
  },
};

// Two slight variations per surface for footsteps.
for (const surface of ['ice', 'snow', 'wood', 'stone'] as const) {
  for (let variant = 0; variant < 2; variant++) {
    const pitch = variant === 0 ? 1 : 0.88 + Math.random() * 0.18;
    SOUND_SPECS[`step_${surface}_${variant}`] = {
      duration: 0.17,
      build: (c, o, n) => {
        if (surface === 'ice') {
          burst(c, o, n, 0.07, 0.16, 'highpass', 1800 * pitch, 0.9);
          burst(c, o, n, 0.05, 0.1, 'bandpass', 3200 * pitch, 0.8);
          tone(c, o, 'sine', 220 * pitch, 140 * pitch, 0.03, 0.055);
        } else if (surface === 'snow') {
          burst(c, o, n, 0.11, 0.2, 'lowpass', 900 * pitch, 0.6);
          burst(c, o, n, 0.07, 0.09, 'bandpass', 1500 * pitch, 0.8);
        } else if (surface === 'wood') {
          burst(c, o, n, 0.09, 0.22, 'bandpass', 320 * pitch, 0.8);
          tone(c, o, 'triangle', 150 * pitch, 90 * pitch, 0.06, 0.09);
        } else {
          burst(c, o, n, 0.07, 0.18, 'bandpass', 800 * pitch, 0.8);
          burst(c, o, n, 0.05, 0.11, 'lowpass', 500 * pitch, 0.5);
          burst(c, o, n, 0.02, 0.07, 'highpass', 2600 * pitch, 0.8);
        }
      },
    };
  }
}

const UI_PREWARM = [
  'ui_click',
  'ui_toggle',
  'ui_tab',
  'ui_slider',
  'ui_back',
  'ui_open',
  'ui_close',
  'ui_confirm',
  'ui_error',
  'ui_buy',
  'ui_select',
  'ui_start',
  'ui_pause',
];
const PREWARM_ORDER = [
  ...UI_PREWARM,
  'weapon_pistol',
  'weapon_smg',
  'weapon_shotgun',
  'weapon_lmg',
  'weapon_sniper',
  'weapon_rifle',
  'rifle_ping',
  'reload_mag',
  'reload_shotgun',
  'reload_rifle',
  'reload_done',
  'switch_weapon',
  'weapon_ready',
  'hitmarker_hit',
  'hitmarker_headshot',
  'hitmarker_kill',
  'hit_immune',
  'hit_shield',
  'shield_break',
  'player_hit',
  'player_hit_lethal',
  ...Object.keys(SOUND_SPECS).filter((name) => !UI_PREWARM.includes(name)),
];

interface Voice3D {
  anchor: THREE.Object3D;
  audio: THREE.PositionalAudio;
}

export class AudioManager {
  private listener: THREE.AudioListener | null = null;
  private unlocked = false;
  private buffers = new Map<string, AudioBuffer>();
  private renderQueue: string[] = [];
  private queued = new Set<string>();
  private rendering = false;
  private sampleRate = 44100;
  private prewarmStarted = false;

  private voices2d: THREE.Audio[] = [];
  private voices3d: Voice3D[] = [];
  private readonly audioRoot = new THREE.Group();
  private activeScene: THREE.Scene | null = null;
  private activeCamera: THREE.Camera | null = null;

  private masterVolume = 0.7;
  private sfxVolume = 0.9;
  private uiVolume = 0.8;
  private ambientVolume = 0.7;
  private spatialMode: 'hrtf' | 'equalpower' = 'hrtf';

  private windVoice: THREE.Audio | null = null;
  private tinnitusVoice: THREE.Audio | null = null;
  private flashFilter: BiquadFilterNode | null = null;
  private flashEndAt: number | null = null;
  private readonly tmpListenerPos = new THREE.Vector3();

  constructor() {
    // Render the sound bank with OfflineAudioContext at load time so the first click is not silent.
    if (typeof window !== 'undefined') {
      window.setTimeout(() => this.prewarm(), 0);
    }
  }

  // -------------------------------------------------------------------------
  // Setup / lifecycle
  // -------------------------------------------------------------------------

  /** Must be called from a user gesture to satisfy browser autoplay policies. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (this.unlocked) {
      if (this.listener && this.listener.context.state === 'suspended') {
        void this.listener.context.resume().catch(() => {});
      }
      return;
    }
    try {
      this.listener = new THREE.AudioListener();
      const ctx = this.listener.context;
      this.sampleRate = ctx.sampleRate || 44100;
      this.listener.setMasterVolume(this.masterVolume);
      ctx.resume().catch(() => {});

      for (let i = 0; i < MAX_2D_VOICES; i++) {
        this.voices2d.push(new THREE.Audio(this.listener));
      }
      for (let i = 0; i < MAX_POSITIONAL_VOICES; i++) {
        const anchor = new THREE.Object3D();
        const voice = new THREE.PositionalAudio(this.listener);
        voice.setRefDistance(4);
        voice.setRolloffFactor(1.4);
        voice.setDistanceModel('inverse');
        voice.setMaxDistance(MAX_AUDIBLE_DISTANCE);
        voice.panner.panningModel = this.spatialMode === 'hrtf' ? 'HRTF' : 'equalpower';
        anchor.add(voice);
        this.audioRoot.add(anchor);
        this.voices3d.push({ anchor, audio: voice });
      }
      if (this.activeCamera) this.activeCamera.add(this.listener);
      if (this.activeScene) this.activeScene.add(this.audioRoot);
      this.unlocked = true;
      this.prewarm();
      this.startWind();
    } catch {
      this.listener = null;
      this.unlocked = false;
    }
  }

  attachGame(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.activeCamera && this.listener && this.listener.parent === this.activeCamera) {
      this.activeCamera.remove(this.listener);
    }
    this.activeScene = scene;
    this.activeCamera = camera;
    if (this.listener) {
      camera.add(this.listener);
      scene.add(this.audioRoot);
    }
  }

  attachScene(scene: THREE.Scene): void {
    if (this.activeScene === scene) return;
    this.activeScene = scene;
    if (this.listener) scene.add(this.audioRoot);
  }

  /** Releases the game's camera/scene attachment without destroying the shared UI audio context. */
  detachGame(): void {
    for (const voice of this.voices3d) {
      if (voice.audio.isPlaying) voice.audio.stop();
    }
    for (const voice of this.voices2d) {
      if (voice.isPlaying) voice.stop();
    }
    this.audioRoot.parent?.remove(this.audioRoot);
    if (this.activeCamera && this.listener && this.listener.parent === this.activeCamera) {
      this.activeCamera.remove(this.listener);
    }
    this.resetFlash();
    this.activeScene = null;
    this.activeCamera = null;
  }

  dispose(): void {
    this.detachGame();
    if (this.tinnitusVoice?.isPlaying) this.tinnitusVoice.stop();
    if (this.windVoice?.isPlaying) this.windVoice.stop();
    this.tinnitusVoice = null;
    this.windVoice = null;
    this.voices2d = [];
    this.voices3d = [];
    try {
      void this.listener?.context.close();
    } catch {
      // ignore
    }
    this.listener = null;
    this.unlocked = false;
    this.prewarmStarted = false;
    this.buffers.clear();
    this.renderQueue = [];
    this.queued.clear();
  }

  applySettings(settings: Pick<
    GameSettings,
    'volume' | 'sfxVolume' | 'uiVolume' | 'ambientVolume' | 'audioSpatial'
  >): void {
    this.masterVolume = clamp01(settings.volume);
    this.sfxVolume = clamp01(settings.sfxVolume);
    this.uiVolume = clamp01(settings.uiVolume);
    this.ambientVolume = clamp01(settings.ambientVolume);
    this.spatialMode = settings.audioSpatial === 'equalpower' ? 'equalpower' : 'hrtf';
    try {
      this.listener?.setMasterVolume(this.masterVolume);
      for (const voice of this.voices3d) {
        voice.audio.panner.panningModel = this.spatialMode === 'hrtf' ? 'HRTF' : 'equalpower';
      }
      if (this.windVoice) this.windVoice.setVolume(this.ambientVolume * 0.6);
    } catch {
      // ignore
    }
  }

  setVolume(volume: number): void {
    this.masterVolume = clamp01(volume);
    try {
      this.listener?.setMasterVolume(this.masterVolume);
    } catch {
      // ignore
    }
  }

  /** Advances timed audio-state effects (flashbang low-pass recovery / tinnitus cleanup). */
  update(_dt: number): void {
    const ctx = this.listener?.context;
    if (!ctx || !this.listener || this.flashEndAt === null) return;
    if (ctx.currentTime < this.flashEndAt) return;
    this.resetFlash();
  }

  private resetFlash(): void {
    this.flashEndAt = null;
    if (this.tinnitusVoice?.isPlaying) {
      try {
        this.tinnitusVoice.stop();
      } catch {
        // ignore
      }
    }
    if (this.flashFilter && this.listener) {
      try {
        this.listener.removeFilter();
      } catch {
        // ignore
      }
    }
    this.flashFilter = null;
  }

  private startWind(): void {
    if (!this.listener || this.windVoice) return;
    const buffer = this.buffers.get('wind_loop');
    if (!buffer) return;
    const voice = new THREE.Audio(this.listener);
    voice.setBuffer(buffer);
    voice.setLoop(true);
    voice.setVolume(this.ambientVolume * 0.6);
    try {
      voice.play();
      this.windVoice = voice;
    } catch {
      // ignore
    }
  }

  // -------------------------------------------------------------------------
  // Buffer synthesis / prewarm
  // -------------------------------------------------------------------------

  private prewarm(): void {
    if (this.prewarmStarted) return;
    this.prewarmStarted = true;
    for (const name of PREWARM_ORDER) this.queueBuffer(name);
  }

  private queueBuffer(name: string): void {
    if (this.buffers.has(name) || this.queued.has(name)) return;
    if (!SOUND_SPECS[name]) return;
    this.queued.add(name);
    this.renderQueue.push(name);
    this.pumpRenderQueue();
  }

  private pumpRenderQueue(): void {
    if (this.rendering) return;
    const name = this.renderQueue.shift();
    if (!name) return;
    const spec = SOUND_SPECS[name];
    if (!spec) {
      this.queued.delete(name);
      this.pumpRenderQueue();
      return;
    }
    const w = window as unknown as {
      OfflineAudioContext?: typeof OfflineAudioContext;
      webkitOfflineAudioContext?: typeof OfflineAudioContext;
    };
    const Offline = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
    if (!Offline) {
      this.queued.delete(name);
      return;
    }
    try {
      const offline = new Offline(
        1,
        Math.max(1, Math.ceil(this.sampleRate * spec.duration)),
        this.sampleRate,
      );
      const noise = makeNoise(offline, spec.duration + 0.1);
      spec.build(offline, offline.destination, noise);
      this.rendering = true;
      offline
        .startRendering()
        .then((buffer) => {
          this.buffers.set(name, buffer);
        })
        .catch(() => {})
        .finally(() => {
          this.queued.delete(name);
          this.rendering = false;
          if (name === 'wind_loop') this.startWind();
          this.pumpRenderQueue();
        });
    } catch {
      this.queued.delete(name);
      this.rendering = false;
      this.pumpRenderQueue();
    }
  }

  private categoryVolume(category: AudioCategory): number {
    if (category === 'ui') return this.uiVolume;
    if (category === 'ambient') return this.ambientVolume;
    return this.sfxVolume;
  }

  // -------------------------------------------------------------------------
  // Low-level playback
  // -------------------------------------------------------------------------

  private play2d(
    name: string,
    opts: {
      gain?: number;
      category?: AudioCategory;
      rate?: number;
      detune?: number;
      delay?: number;
      loop?: boolean;
    } = {},
  ): THREE.Audio | null {
    this.unlock();
    if (!this.listener || !this.unlocked) return null;
    const buffer = this.buffers.get(name);
    if (!buffer) {
      this.queueBuffer(name);
      return null;
    }
    const voice = this.voices2d.find((v) => !v.isPlaying);
    if (!voice) return null;
    const category = opts.category ?? 'sfx';
    const volume = clamp01(this.categoryVolume(category) * (opts.gain ?? 1));
    try {
      voice.setBuffer(buffer);
      voice.setLoop(opts.loop ?? false);
      voice.setPlaybackRate(opts.rate ?? 1);
      voice.setDetune(opts.detune ?? 0);
      voice.setVolume(volume);
      voice.play(opts.delay ?? 0);
      return voice;
    } catch {
      return null;
    }
  }

  private play3d(
    name: string,
    spatial: Spatial,
    opts: {
      gain?: number;
      rate?: number;
      detune?: number;
      refDistance?: number;
      rolloff?: number;
    } = {},
  ): void {
    this.unlock();
    if (!this.listener || !this.unlocked) return;
    const buffer = this.buffers.get(name);
    if (!buffer) {
      this.queueBuffer(name);
      return;
    }
    if (!this.activeScene) {
      this.play2d(name, { gain: (opts.gain ?? 1) * 0.7, rate: opts.rate, detune: opts.detune });
      return;
    }
    if (this.activeCamera) {
      this.activeCamera.getWorldPosition(this.tmpListenerPos);
      const d = Math.hypot(
        spatial.x - this.tmpListenerPos.x,
        spatial.y - this.tmpListenerPos.y,
        spatial.z - this.tmpListenerPos.z,
      );
      if (d > MAX_AUDIBLE_DISTANCE) return;
    }
    const voice = this.voices3d.find((v) => !v.audio.isPlaying);
    if (!voice) return;
    const panner = voice.audio.panner;
    voice.anchor.position.set(spatial.x, spatial.y, spatial.z);
    voice.anchor.updateMatrixWorld(true);
    if (panner.positionX) {
      panner.positionX.value = spatial.x;
      panner.positionY.value = spatial.y;
      panner.positionZ.value = spatial.z;
    } else if (typeof (panner as PannerNode).setPosition === 'function') {
      (panner as PannerNode).setPosition(spatial.x, spatial.y, spatial.z);
    }
    panner.panningModel = this.spatialMode === 'hrtf' ? 'HRTF' : 'equalpower';
    try {
      voice.audio.setRefDistance(opts.refDistance ?? 4);
      voice.audio.setRolloffFactor(opts.rolloff ?? 1.4);
      voice.audio.setDistanceModel('inverse');
      voice.audio.setMaxDistance(MAX_AUDIBLE_DISTANCE);
      voice.audio.setBuffer(buffer);
      voice.audio.setLoop(false);
      voice.audio.setPlaybackRate(opts.rate ?? 1);
      voice.audio.setDetune(opts.detune ?? 0);
      voice.audio.setVolume(clamp01(this.sfxVolume * (opts.gain ?? 1)));
      voice.audio.play();
    } catch {
      // ignore failed voice start
    }
  }

  private spatialOr2d(
    name: string,
    spatial: Spatial | undefined,
    opts: { gain?: number; rate?: number; detune?: number; refDistance?: number; rolloff?: number } = {},
  ): void {
    if (spatial) this.play3d(name, spatial, opts);
    else this.play2d(name, opts);
  }

  private playUi(
    name: string,
    gain = 0.85,
    detune = (Math.random() - 0.5) * 60,
  ): void {
    this.play2d(name, { gain, category: 'ui', detune });
  }

  // -------------------------------------------------------------------------
  // Gameplay sound events
  // -------------------------------------------------------------------------

  shot(weaponId: WeaponId, spatial?: Spatial): void {
    const type = WEAPONS[weaponId]?.weaponType ?? weaponId;
    const bufferName = `weapon_${type}`;
    const detune = (Math.random() - 0.5) * 120;
    const rate = 0.97 + Math.random() * 0.06;
    const sniper = type === 'sniper';
    if (spatial) {
      this.play3d(bufferName, spatial, { gain: 0.95, rate, detune, refDistance: sniper ? 8 : 5, rolloff: 1.35 });
    } else {
      this.play2d(bufferName, { gain: 0.95, rate, detune });
    }
    this.scheduleCasingDrop(type, spatial);
  }

  /** Spent brass casing bouncing on the flagstones shortly after a shot. */
  private scheduleCasingDrop(type: string, spatial?: Spatial): void {
    if (typeof window === 'undefined') return;
    const casingName =
      type === 'shotgun' ? 'casing_shotgun'
      : type === 'sniper' ? 'casing_sniper'
      : type === 'rifle' ? 'casing_sniper'
      : type === 'lmg' || type === 'hmg' ? 'casing_lmg'
      : type === 'smg' ? 'casing_smg'
      : 'casing_pistol';
    const delayMs = (spatial ? 0.34 + Math.random() * 0.22 : 0.3 + Math.random() * 0.3) * 1000;
    const seedDetune = (Math.random() - 0.5) * 140;
    const dropRate = 0.92 + Math.random() * 0.16;
    window.setTimeout(() => {
      if (!this.unlocked) return;
      if (spatial) {
        if (Math.random() > 0.72) return;
        this.play3d(
          casingName,
          { x: spatial.x + (Math.random() - 0.5) * 0.5, y: Math.max(0.05, spatial.y - 0.75), z: spatial.z + (Math.random() - 0.5) * 0.5 },
          { gain: 0.42, rate: dropRate * 0.96, detune: seedDetune, refDistance: 2.4, rolloff: 1.8 },
        );
      } else {
        this.play2d(casingName, { gain: 0.5, rate: dropRate, detune: seedDetune });
      }
    }, delayMs);
  }

  /** Manually play a casing drop (used by tests/tools). */
  casingDrop(weaponId: WeaponId): void {
    const type = WEAPONS[weaponId]?.weaponType ?? weaponId;
    this.scheduleCasingDrop(type);
  }

  empty(): void {
    this.play2d('empty', { gain: 0.85, detune: (Math.random() - 0.5) * 40 });
  }

  /** M1 en-bloc clip eject "ding" when the last round is fired. */
  clipPing(spatial?: Spatial): void {
    if (spatial) {
      this.play3d('rifle_ping', spatial, { gain: 1.05, refDistance: 6, rolloff: 1.2 });
    } else {
      this.play2d('rifle_ping', { gain: 0.96, delay: 0.06, detune: (Math.random() - 0.5) * 30 });
    }
  }

  reload(weaponId: WeaponId, shells = 1): void {
    const type = WEAPONS[weaponId]?.weaponType ?? weaponId;
    if (type === 'rifle') {
      this.play2d('reload_rifle', { gain: 0.9, detune: (Math.random() - 0.5) * 24 });
      return;
    }
    if (type === 'shotgun') {
      const count = Math.max(1, Math.min(6, Math.round(shells)));
      for (let i = 0; i < count; i++) {
        this.play2d('reload_shotgun', {
          gain: 0.85,
          delay: i * 0.24,
          detune: (Math.random() - 0.5) * 70,
        });
      }
      return;
    }
    this.play2d('reload_mag', { gain: 0.85, detune: (Math.random() - 0.5) * 50 });
  }

  reloadDone(): void {
    this.play2d('reload_done', { gain: 0.7, detune: (Math.random() - 0.5) * 40 });
  }

  /** Spatial weapon-mechanism cue for BOT reloads, pump actions and bolt cycles. */
  botMech(
    kind: 'magOut' | 'magIn' | 'rack' | 'pump' | 'bolt',
    _weaponId: WeaponId,
    spatial?: Spatial,
  ): void {
    const spec =
      kind === 'magOut'
        ? { name: 'reload_mag', gain: 0.5, rate: 0.9 }
        : kind === 'magIn'
          ? { name: 'reload_mag', gain: 0.58, rate: 1.06 }
          : kind === 'rack'
            ? { name: 'reload_done', gain: 0.5, rate: 1 }
            : kind === 'pump'
              ? { name: 'reload_shotgun', gain: 0.55, rate: 1.02 }
              : { name: 'switch_weapon', gain: 0.42, rate: 0.86 };
    const detune = (Math.random() - 0.5) * 60;
    if (spatial) {
      this.play3d(spec.name, spatial, {
        gain: spec.gain * 0.85,
        rate: spec.rate,
        detune,
        refDistance: 3.2,
        rolloff: 1.8,
      });
    } else {
      this.play2d(spec.name, { gain: spec.gain, rate: spec.rate, detune });
    }
  }

  /** First-person bolt-action cycle: lift/pull mechanical clack, then forward lock click. */
  weaponBolt(): void {
    this.play2d('switch_weapon', { gain: 0.55, rate: 0.82, detune: -30 });
    this.play2d('reload_done', { gain: 0.32, rate: 1.14, delay: 0.24, detune: (Math.random() - 0.5) * 40 });
  }

  switchWeapon(): void {
    this.play2d('switch_weapon', { gain: 0.8, detune: (Math.random() - 0.5) * 50 });
  }

  weaponReady(): void {
    this.play2d('weapon_ready', { gain: 0.7 });
  }

  footstep(
    local: boolean,
    surface: SoundSurface = 'ice',
    spatial?: Spatial,
    gain = 1,
  ): void {
    const variant = Math.random() < 0.5 ? 0 : 1;
    const name = `step_${surface}_${variant}`;
    const rate = 0.94 + Math.random() * 0.12;
    const detune = (Math.random() - 0.5) * 80;
    if (local) {
      this.play2d(name, { gain: 0.62 * gain, rate, detune });
    } else if (spatial) {
      this.play3d(name, spatial, { gain: 0.55 * gain, rate, detune, refDistance: 2.5, rolloff: 1.6 });
    }
  }

  jump(spatial?: Spatial): void {
    this.spatialOr2d('jump', spatial, {
      gain: spatial ? 0.45 : 0.55,
      detune: (Math.random() - 0.5) * 60,
    });
  }

  land(strength = 1, spatial?: Spatial): void {
    const gain = 0.35 + clamp01(strength) * 0.55;
    this.spatialOr2d('land', spatial, {
      gain: spatial ? gain * 0.55 : gain * 0.8,
      detune: (Math.random() - 0.5) * 50,
    });
  }

  hitmarker(kind: 'hit' | 'headshot' | 'kill'): void {
    const name = kind === 'kill' ? 'hitmarker_kill' : kind === 'headshot' ? 'hitmarker_headshot' : 'hitmarker_hit';
    this.play2d(name, { gain: 0.85, detune: (Math.random() - 0.5) * 40 });
  }

  shieldHit(): void {
    this.play2d('hit_shield', { gain: 0.65, detune: (Math.random() - 0.5) * 50 });
  }

  immune(): void {
    this.play2d('hit_immune', { gain: 0.8 });
  }

  playerHit(lethal: boolean): void {
    this.play2d(lethal ? 'player_hit_lethal' : 'player_hit', {
      gain: 0.85,
      detune: (Math.random() - 0.5) * 40,
    });
  }

  shieldBreak(): void {
    this.play2d('shield_break', { gain: 0.95 });
  }

  heal(): void {
    this.play2d('heal', { gain: 0.8 });
  }

  skill(skillId: SkillId, spatial?: Spatial): void {
    const name = skillId === 'ammoCache' ? 'skill_ammo' : skillId === 'mark' ? 'skill_mark' : 'heal';
    this.spatialOr2d(name, spatial, { gain: spatial ? 0.65 : 0.85 });
  }

  explosion(spatial?: Spatial): void {
    this.spatialOr2d('explosion', spatial, { gain: 1.0, refDistance: 7, rolloff: 1.2 });
  }

  flashbang(spatial?: Spatial): void {
    this.spatialOr2d('flashbang', spatial, { gain: 1.0, refDistance: 6, rolloff: 1.25 });
  }

  /** Starts flashbang tinnitus + global low-pass hearing muffle for `duration` seconds. */
  flashTinnitus(duration: number): void {
    this.unlock();
    const ctx = this.listener?.context;
    if (!this.listener || !ctx) return;
    const dur = Math.max(0.4, Math.min(8, duration));
    const now = ctx.currentTime;
    this.flashEndAt = now + dur;
    try {
      if (!this.flashFilter) {
        this.flashFilter = ctx.createBiquadFilter();
        this.flashFilter.type = 'lowpass';
        this.flashFilter.Q.value = 0.7;
        this.listener.setFilter(this.flashFilter);
      }
      const f = this.flashFilter;
      f.frequency.cancelScheduledValues(now);
      f.frequency.setValueAtTime(520, now);
      f.frequency.exponentialRampToValueAtTime(18000, now + dur);
      if (!this.tinnitusVoice) this.tinnitusVoice = new THREE.Audio(this.listener);
      if (this.tinnitusVoice.isPlaying) this.tinnitusVoice.stop();
      const buf = this.buffers.get('tinnitus');
      if (buf) {
        this.tinnitusVoice.setBuffer(buf);
        this.tinnitusVoice.setLoop(true);
        this.tinnitusVoice.setVolume(clamp01(this.sfxVolume * 0.75));
        this.tinnitusVoice.play();
      } else {
        this.queueBuffer('tinnitus');
      }
    } catch {
      // ignore
    }
  }

  grenadeBounce(spatial?: Spatial): void {
    this.spatialOr2d('grenade_bounce', spatial, {
      gain: 0.6,
      detune: (Math.random() - 0.5) * 100,
    });
  }

  worldImpact(surface: SoundSurface, spatial?: Spatial): void {
    this.spatialOr2d(`impact_${surface}`, spatial, {
      gain: 0.72,
      detune: (Math.random() - 0.5) * 80,
    });
  }

  whiz(spatial?: Spatial): void {
    this.spatialOr2d('whiz', spatial, { gain: 0.9, rate: 0.94 + Math.random() * 0.12 });
  }

  zombieGrowl(kind: ZombieKind, spatial?: Spatial): void {
    this.spatialOr2d(`growl_${kind}`, spatial, {
      gain: 0.85,
      rate: 0.9 + Math.random() * 0.2,
      detune: (Math.random() - 0.5) * 90,
      refDistance: 4,
      rolloff: 1.5,
    });
  }

  zombieAttack(spatial?: Spatial): void {
    this.spatialOr2d('zombie_attack', spatial, {
      gain: 0.85,
      rate: 0.92 + Math.random() * 0.16,
    });
  }

  zombieThrow(spatial?: Spatial): void {
    this.spatialOr2d('zombie_throw', spatial, {
      gain: 0.8,
      rate: 0.92 + Math.random() * 0.16,
    });
  }

  gooSplat(spatial?: Spatial): void {
    this.spatialOr2d('goo_splat', spatial, { gain: 0.85, detune: (Math.random() - 0.5) * 90 });
  }

  zombieDeath(spatial?: Spatial): void {
    this.spatialOr2d('zombie_death', spatial, {
      gain: 0.9,
      rate: 0.9 + Math.random() * 0.16,
    });
  }

  bossSlam(spatial?: Spatial): void {
    this.spatialOr2d('boss_slam', spatial, { gain: 1.0, refDistance: 8, rolloff: 1.15 });
  }

  bossDoorBreak(spatial?: Spatial): void {
    this.spatialOr2d('boss_door_break', spatial, { gain: 1.0, refDistance: 7, rolloff: 1.2 });
  }

  waveStart(): void {
    this.play2d('wave_start', { gain: 0.9 });
  }

  waveClear(): void {
    this.play2d('wave_clear', { gain: 0.9 });
  }

  matchStart(): void {
    this.play2d('match_start', { gain: 0.9 });
  }

  countdownBeep(final = false): void {
    this.play2d(final ? 'countdown_final' : 'countdown_beep', { gain: 0.85 });
  }

  bugleCountdown(): void {
    // Start just after the final countdown beep so the two cues do not talk over each other.
    this.play2d('bugle_countdown', { gain: 0.92, delay: 0.22 });
  }

  bugleEnd(victory = true): void {
    this.play2d('bugle_end', {
      gain: 0.95,
      rate: victory ? 1 : 0.94,
      detune: victory ? 0 : -25,
    });
  }

  matchEnd(victory: boolean): void {
    this.bugleEnd(victory);
  }

  funnelWhoosh(spatial?: Spatial): void {
    this.spatialOr2d('funnel_whoosh', spatial, { gain: 0.72, refDistance: 7, rolloff: 1.15 });
  }

  funnelLockBeep(progress: number, spatial?: Spatial): void {
    const rate = 0.86 + Math.max(0, Math.min(1, progress)) * 0.72;
    this.spatialOr2d('funnel_lock_beep', spatial, { gain: 0.78, rate, refDistance: 8, rolloff: 1.2 });
  }

  funnelLockReady(spatial?: Spatial): void {
    this.spatialOr2d('funnel_lock_ready', spatial, { gain: 0.85, refDistance: 9, rolloff: 1.15 });
  }

  funnelSaberFire(spatial?: Spatial): void {
    this.spatialOr2d('funnel_saber_fire', spatial, { gain: 0.96, refDistance: 12, rolloff: 1.05 });
  }

  // -------------------------------------------------------------------------
  // UI interaction sounds
  // -------------------------------------------------------------------------

  uiClick(): void {
    this.playUi('ui_click');
  }

  uiToggle(): void {
    this.playUi('ui_toggle');
  }

  uiTab(): void {
    this.playUi('ui_tab');
  }

  uiSlider(): void {
    this.playUi('ui_slider', 0.7);
  }

  uiBack(): void {
    this.playUi('ui_back');
  }

  uiConfirm(): void {
    this.playUi('ui_confirm', 0.9);
  }

  uiError(): void {
    this.playUi('ui_error', 0.8, 0);
  }

  uiOpen(): void {
    this.playUi('ui_open');
  }

  uiClose(): void {
    this.playUi('ui_close');
  }

  uiBuy(): void {
    this.playUi('ui_buy', 0.9);
  }

  uiSelect(): void {
    this.playUi('ui_select');
  }

  uiStart(): void {
    this.playUi('ui_start', 0.95);
  }

  uiPause(): void {
    this.playUi('ui_pause');
  }
}

/** Shared audio engine used by both the game loop and React UI. */
export const audioEngine = new AudioManager();
