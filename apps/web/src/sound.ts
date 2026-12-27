/**
 * TV sounds, made from scratch with WebAudio: no files to load and nothing to license.
 * Browsers only let audio start after a press, so the TV shows a "Turn on sound" button.
 * During a live turn everything is tiny and quiet, because people are listening for clues; the jokes go in the gaps.
 */
let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let enabled = false;
try { enabled = localStorage.getItem("va_sound") === "1"; } catch {}

export const soundEnabled = () => enabled;
export function setSound(on: boolean, ready?: () => void) {
  enabled = on;
  try { localStorage.setItem("va_sound", on ? "1" : "0"); } catch {}
  if (on) unlock(ready);
}
export function unlock(ready?: () => void) {
  if (!ctx) { try { ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); out = master(ctx); } catch { return; } }
  if (ctx.state === "running") ready?.(); else ctx.resume().then(() => ready?.()).catch(() => {});
}
/** Sound was on last time and this browser doesn't insist on a press: just start. */
export function resumeSound(on: () => void): void {
  if (enabled) unlock(on);
}

/** One volume for everything, with a limiter so stacked sounds never crackle on TV speakers. */
function master(c: BaseAudioContext): AudioNode {
  const g = c.createGain(), l = c.createDynamicsCompressor();
  g.gain.value = 0.8; l.threshold.value = -12; l.ratio.value = 12; l.attack.value = 0.002; l.release.value = 0.12;
  g.connect(l).connect(c.destination);
  return g;
}

/* ---------- building blocks: c = context, o = output, t = start time ---------- */

type Kit = { c: BaseAudioContext; o: AudioNode; t: number };
/** A note that can slide through several pitches. */
function note({ c, o, t }: Kit, type: OscillatorType, freqs: number[], dur: number, vol: number, opt: { at?: number; vib?: number; rate?: number; low?: number; q?: number; attack?: number; hold?: number } = {}) {
  const s = t + (opt.at ?? 0), osc = c.createOscillator(), g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqs[0], s);
  freqs.slice(1).forEach((f, i) => osc.frequency.exponentialRampToValueAtTime(f, s + (dur * (i + 1)) / (freqs.length - 1)));
  if (opt.vib) {
    const l = c.createOscillator(), d = c.createGain();
    l.frequency.value = opt.rate ?? 6; d.gain.setValueAtTime(opt.vib, s); d.gain.linearRampToValueAtTime(opt.vib * 0.2, s + dur);
    l.connect(d).connect(osc.frequency); l.start(s); l.stop(s + dur);
  }
  g.gain.setValueAtTime(0.0001, s);
  g.gain.exponentialRampToValueAtTime(vol, s + (opt.attack ?? 0.008));
  g.gain.setValueAtTime(vol, s + Math.max(opt.attack ?? 0.008, dur * (opt.hold ?? 0.55)));
  g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  let from: AudioNode = osc;
  if (opt.low) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = opt.low; f.Q.value = opt.q ?? 1; osc.connect(f); from = f; }
  from.connect(g).connect(o);
  osc.start(s); osc.stop(s + dur + 0.02);
}
function hiss({ c, o, t }: Kit, dur: number, vol: number, type: BiquadFilterType, freqs: number[], at = 0, q = 1) {
  const s = t + at, n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = b; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freqs[0], s);
  freqs.slice(1).forEach((x, i) => f.frequency.exponentialRampToValueAtTime(x, s + (dur * (i + 1)) / (freqs.length - 1)));
  g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  src.connect(f).connect(g).connect(o); src.start(s);
}
/** The house instrument. A low buzz whose pitch wobbles and whose air flutters, through something wet. */
function fart({ c, o, t }: Kit, dur: number, vol: number, pitch = 95, at = 0) {
  const s = t + at, osc = c.createOscillator(), sub = c.createOscillator(), f = c.createBiquadFilter(), flap = c.createGain(), g = c.createGain();
  osc.type = "sawtooth"; sub.type = "square"; f.type = "lowpass"; f.Q.value = 7;
  for (let x = 0; x < dur; x += 0.035) {
    const k = x / dur, p = pitch * (1.25 - 0.55 * k) * (0.88 + Math.random() * 0.26);
    osc.frequency.linearRampToValueAtTime(p, s + x + 0.001); sub.frequency.linearRampToValueAtTime(p / 2, s + x + 0.001);
    f.frequency.linearRampToValueAtTime(420 + 520 * Math.sin(k * Math.PI) + Math.random() * 160, s + x + 0.001);
    flap.gain.linearRampToValueAtTime(Math.random() < 0.28 + k * 0.3 ? 0.25 : 1, s + x + 0.001);
  }
  g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.02); g.gain.setValueAtTime(vol, s + dur * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  osc.connect(f); sub.connect(f); f.connect(flap).connect(g).connect(o);
  osc.start(s); sub.start(s); osc.stop(s + dur); sub.stop(s + dur);
}
/** Tiny excited gibberish: a buzzy voice through two moving mouth shapes, one syllable at a time. */
function chatter({ c, o, t }: Kit, syllables: number, vol: number, pitch: number, at = 0) {
  let s = t + at;
  for (let i = 0; i < syllables; i++) {
    const dur = 0.05 + Math.random() * 0.055, p = pitch * (0.8 + Math.random() * 0.6), osc = c.createOscillator(), g = c.createGain();
    osc.type = "sawtooth"; osc.frequency.setValueAtTime(p, s); osc.frequency.linearRampToValueAtTime(p * (0.8 + Math.random() * 0.5), s + dur);
    for (const [f, q, v] of [[700 + Math.random() * 700, 5, 1], [1900 + Math.random() * 1300, 7, 0.7]]) {
      const b = c.createBiquadFilter(), m = c.createGain(); b.type = "bandpass"; b.frequency.setValueAtTime(f, s); b.frequency.linearRampToValueAtTime(f * (0.7 + Math.random() * 0.7), s + dur); b.Q.value = q; m.gain.value = v; osc.connect(b).connect(m).connect(g);
    }
    g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(vol, s + 0.012); g.gain.setValueAtTime(vol, s + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, s + dur);
    g.connect(o); osc.start(s); osc.stop(s + dur + 0.01);
    s += dur + 0.012 + (Math.random() < 0.18 ? 0.05 : 0);
  }
}
/** One squeeze of a bicycle horn: "ah-OOH" in, a wheeze out. */
function honkOnce(k: Kit, at: number, f = 415) {
  note(k, "square", [f * 0.86, f, f * 0.97], 0.19, 0.3, { at, low: 1700, q: 5 }); note(k, "sawtooth", [f * 0.87, f * 1.012, f * 0.98], 0.19, 0.26, { at, low: 2300, q: 4 });
  hiss(k, 0.09, 0.07, "bandpass", [1800, 2600], at + 0.19, 2);
}
const horn = (k: Kit, freqs: number[], dur: number, vol: number, at: number, vib = 0) => freqs.forEach((f) => note(k, "sawtooth", [f * 0.97, f], dur, vol / freqs.length, { at, vib, rate: 6, low: 1500, attack: 0.025 }));

/* ---------- the sounds ---------- */

const S = {
  boing: (k: Kit) => note(k, "triangle", [150, 330, 260], 0.55, 0.55, { vib: 95, rate: 15, hold: 0.35 }),
  gulp: (k: Kit) => { note(k, "sine", [190, 520], 0.1, 0.55); note(k, "sine", [240, 760], 0.09, 0.5, { at: 0.13 }); },
  squeak: (k: Kit) => { note(k, "triangle", [820, 1500, 1150], 0.13, 0.28); note(k, "triangle", [980, 1750, 1300], 0.15, 0.28, { at: 0.16 }); },
  toot: (k: Kit) => fart(k, 0.22, 0.26, 170),
  honk: (k: Kit) => { honkOnce(k, 0); honkOnce(k, 0.25, 440); },
  chatter: (k: Kit) => chatter(k, 9, 1.5, 560),
  /** Everyone starts picking: a few of them at once, whispering about you. */
  gossip: (k: Kit) => { chatter(k, 12, 1.0, 620); chatter(k, 9, 0.8, 440, 0.12); chatter(k, 8, 0.8, 780, 0.3); },
  squeaker: (k: Kit) => { note(k, "sawtooth", [360, 520, 430, 700, 610, 980], 0.5, 0.42, { low: 2100, q: 8, vib: 45, rate: 31, hold: 0.8 }); fart(k, 0.5, 0.07, 300); },
  scratch: (k: Kit) => { hiss(k, 0.13, 2.6, "bandpass", [700, 3600], 0, 3); hiss(k, 0.1, 2.6, "bandpass", [3200, 900], 0.13, 3); hiss(k, 0.3, 2.9, "bandpass", [900, 4200, 500], 0.25, 3); note(k, "sawtooth", [260, 900, 90], 0.28, 0.3, { at: 0.25, low: 2500 }); },
  slam: (k: Kit) => { note(k, "sine", [150, 38], 0.42, 0.95, { at: 0.4 }); hiss(k, 0.45, 0.32, "lowpass", [2600, 300], 0.4); note(k, "sine", [1500, 320], 0.32, 0.16, { at: 0.08 }); },
  whistleUp: (k: Kit) => note(k, "sine", [420, 620, 1500], 0.42, 0.3, { vib: 16, rate: 9, attack: 0.03 }),
  whistleDown: (k: Kit) => note(k, "sine", [1100, 700, 260], 0.34, 0.22, { vib: 14, rate: 9, attack: 0.02 }),
  /** Climbs a step with every card in a row, so a hot streak sounds like one. */
  ding: (k: Kit, streak = 1) => { const f = 880 * Math.pow(2, [0, 2, 4, 5, 7, 9, 11, 12, 14, 16][Math.min(9, Math.max(0, streak - 1))] / 12); note(k, "sine", [f], 0.32, 0.34, { hold: 0.08 }); note(k, "sine", [f * 2.01], 0.2, 0.14, { hold: 0.08 }); },
  raspberry: (k: Kit) => fart(k, 0.46, 0.34, 88),
  tick: (k: Kit) => note(k, "square", [1500, 900], 0.035, 0.12),
  tock: (k: Kit) => note(k, "square", [2100, 1300], 0.05, 0.2),
  womp: (k: Kit) => { [311, 294, 277].forEach((f, i) => horn(k, [f], 0.25, 0.42, i * 0.24)); horn(k, [262], 0.85, 0.48, 0.72, 14); },
  timesUp: (k: Kit) => { note(k, "sawtooth", [190, 180], 0.4, 0.34, { low: 1400 }); note(k, "square", [143, 136], 0.4, 0.22, { low: 1400 }); },
  rimshot: (k: Kit) => { for (const at of [0, 0.13]) { hiss(k, 0.09, 0.5, "bandpass", [1800], at, 0.8); note(k, "triangle", [260, 150], 0.1, 0.5, { at }); } hiss(k, 0.6, 0.34, "highpass", [6500], 0.34); note(k, "sine", [130, 55], 0.16, 0.7, { at: 0.34 }); },
  tada: (k: Kit) => { horn(k, [392, 494, 587], 0.13, 0.55, 0); horn(k, [523, 659, 784, 1047], 0.75, 0.7, 0.15, 7); },
  /** A proud fanfare, a respectful silence, and then the band's real opinion. */
  winner: (k: Kit) => { [[392], [392], [392], [523, 659]].forEach((n, i) => horn(k, n, 0.14, 0.5, i * 0.12)); horn(k, [466, 587, 698], 0.2, 0.6, 0.5); horn(k, [523, 659, 784, 1047], 0.8, 0.75, 0.72, 8); hiss(k, 0.7, 0.2, "highpass", [6000], 0.72); fart(k, 0.8, 0.36, 105, 1.85); },
  dunDunDun: (k: Kit) => { horn(k, [147, 175, 208], 0.26, 0.7, 0); horn(k, [139, 165, 196], 0.26, 0.7, 0.32); horn(k, [131, 156, 185, 262], 1.1, 0.85, 0.66, 5); },
};
export type SoundName = keyof typeof S;

export function play(name: SoundName, n?: number) {
  if (!enabled || !ctx || !out || ctx.state !== "running") return;
  try { S[name]({ c: ctx, o: out, t: ctx.currentTime + 0.01 }, n); } catch {}
}
/** Each character has a sound of its own when it walks in. */
const ENTRANCES: SoundName[] = [
  "honk", "chatter", "gulp", "boing", // pirate bear, alien, jellyfish, potato
  "toot", "squeak", "whistleUp", "honk", // toilet (obviously), pizza, ghost, minotaur
  "squeak", "whistleDown", "gulp", "ding", // cat, crying onion, avocado, disco ball
  "chatter", "boing", "squeaker", "whistleUp", // brain in a jar, worm, poop, banana
];
/** A buzz is never quite the same twice. */
const BUZZES: SoundName[] = ["raspberry", "honk", "squeaker"];
let lastBuzz = -1;
export function buzzSound() { let i; do i = Math.floor(Math.random() * BUZZES.length); while (i === lastBuzz); lastBuzz = i; play(BUZZES[i]); }
export const entrance = (avatar: number) => play(ENTRANCES[avatar % ENTRANCES.length]);

/** For checking levels and making previews without a speaker. */
export async function render(name: SoundName, seconds: number, n?: number): Promise<Float32Array> {
  const c = new OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100);
  S[name]({ c, o: master(c), t: 0.02 }, n);
  return (await c.startRendering()).getChannelData(0);
}
