/**
 * Generates the bundled demo audio loops used by Anomono.
 *
 * Anomono is a design-faithful player, but it needs *real* audio so play,
 * pause, seek, volume and the lock-screen controls actually do something.
 * Shipping 31 full-length songs is too heavy, so the catalog maps every song
 * to one of six short, seamless loops (see `lib/audio.ts`).
 *
 * Usage:  node scripts/generate-audio.mjs
 * Output: assets/audio/loop-1.wav ... loop-6.wav  (22.05 kHz, mono, 16-bit)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'audio');

const RATE = 22050;
const SECONDS = 15;
const N = RATE * SECONDS;

/** Deterministic PRNG so regenerating the files produces identical output. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

/** Six moods: chord roots + qualities + tempo + texture. */
const MOODS = [
  { name: 'neon', root: 45, chords: [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [7, 10, 14, 17]], bpm: 96, pad: 0.5, arp: 0.42, kick: true, hat: true, bright: 1.0 },
  { name: 'afterhours', root: 41, chords: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 18]], bpm: 84, pad: 0.6, arp: 0.3, kick: true, hat: false, bright: 0.7 },
  { name: 'summer', root: 48, chords: [[0, 4, 7, 12], [5, 9, 12, 17], [7, 11, 14, 19], [2, 5, 9, 14]], bpm: 108, pad: 0.32, arp: 0.5, kick: true, hat: true, bright: 1.25 },
  { name: 'focus', root: 43, chords: [[0, 5, 7, 12], [3, 7, 10, 15], [5, 10, 12, 17], [0, 7, 12, 15]], bpm: 70, pad: 0.72, arp: 0.16, kick: false, hat: false, bright: 0.55 },
  { name: 'voice', root: 40, chords: [[0, 3, 7, 12], [8, 12, 15, 19], [5, 8, 12, 17], [3, 7, 10, 15]], bpm: 76, pad: 0.58, arp: 0.24, kick: false, hat: true, bright: 0.6 },
  { name: 'rock', root: 44, chords: [[0, 4, 7, 12], [7, 11, 14, 19], [9, 12, 16, 21], [5, 7, 12, 16]], bpm: 120, pad: 0.26, arp: 0.46, kick: true, hat: true, bright: 1.1 },
];

function renderMood(mood, seed) {
  const rnd = mulberry32(seed);
  const out = new Float64Array(N);
  const beat = 60 / mood.bpm;
  const bar = beat * 4;
  const bars = SECONDS / bar;

  const addTone = (start, dur, freq, amp, harmonics, attack = 0.01, release = 0.12) => {
    const s0 = Math.max(0, Math.floor(start * RATE));
    const s1 = Math.min(N, Math.floor((start + dur) * RATE));
    const n = s1 - s0;
    if (n <= 0) return;
    const aN = Math.max(1, Math.floor(attack * RATE));
    const rN = Math.max(1, Math.floor(release * RATE));
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      const env =
        Math.min(1, i / aN) *
        Math.min(1, Math.max(0, (n - i) / rN)) *
        Math.exp(-t * (0.6 + 0.9 / Math.max(0.15, dur)));
      let v = 0;
      for (let h = 0; h < harmonics.length; h++) {
        const f = freq * (h + 1) * (1 + (rnd() - 0.5) * 0.002);
        if (f > RATE / 2.2) break;
        v += Math.sin(2 * Math.PI * f * t + h) * harmonics[h];
      }
      out[s0 + i] += v * env * amp;
    }
  };

  const padHarmonics = [1, 0.5 * mood.bright, 0.22 * mood.bright, 0.1];
  const arpHarmonics = [1, 0.35 * mood.bright, 0.12];

  for (let b = 0; b < Math.ceil(bars); b++) {
    const chord = mood.chords[b % mood.chords.length];
    const barStart = b * bar;
    // Pad: sustained chord across the bar.
    chord.forEach((interval, idx) => {
      const f = midi(mood.root + interval + 12);
      addTone(barStart, bar * 1.02, f, mood.pad * (idx === 0 ? 0.11 : 0.075), padHarmonics, 0.35, 0.5);
    });
    // Bass
    addTone(barStart, beat * 1.6, midi(mood.root + chord[0] - 12), mood.pad * 0.5, [1, 0.3, 0.1], 0.02, 0.2);
    // Arpeggio, 8th notes.
    if (mood.arp > 0) {
      for (let step = 0; step < 8; step++) {
        const note = chord[(step + (b % 2)) % chord.length] + 12 + (step % 4 === 3 ? 12 : 0);
        const human = (rnd() - 0.5) * 0.012;
        addTone(barStart + step * (beat / 2) + human, beat * 0.55, midi(mood.root + note), mood.arp * 0.085, arpHarmonics, 0.005, 0.16);
      }
    }
    // Kick + hat
    if (mood.kick) {
      for (let k = 0; k < 4; k++) {
        const start = barStart + k * beat;
        const s0 = Math.floor(start * RATE);
        const dur = 0.24;
        for (let i = 0; i < dur * RATE && s0 + i < N; i++) {
          const t = i / RATE;
          const f = 92 - 62 * Math.min(1, t / 0.16);
          out[s0 + i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 22) * 0.5;
        }
      }
    }
    if (mood.hat) {
      for (let h = 0; h < 8; h++) {
        const s0 = Math.floor((barStart + h * (beat / 2)) * RATE);
        for (let i = 0; i < 0.05 * RATE && s0 + i < N; i++) {
          const t = i / RATE;
          out[s0 + i] += (rnd() * 2 - 1) * Math.exp(-t * 90) * 0.06;
        }
      }
    }
  }

  // Gentle master shaping: remove DC, fade edges for seamless looping, limit.
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(out[i]));
  const gain = peak > 0 ? 0.82 / peak : 1;
  const fade = Math.floor(0.25 * RATE);
  for (let i = 0; i < N; i++) {
    let g = gain;
    if (i < fade) g *= i / fade;
    if (i > N - fade) g *= (N - i) / fade;
    out[i] = Math.tanh(out[i] * g * 1.15) * 0.9;
  }
  return out;
}

function toWav(samples) {
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(36 + samples.length * 2, 4);
  bytes.write('WAVE', 8);
  bytes.write('fmt ', 12);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); // PCM
  bytes.writeUInt16LE(1, 22); // mono
  bytes.writeUInt32LE(RATE, 24);
  bytes.writeUInt32LE(RATE * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    bytes.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return bytes;
}

mkdirSync(OUT, { recursive: true });
MOODS.forEach((mood, i) => {
  const samples = renderMood(mood, 1337 + i * 97);
  const file = join(OUT, `loop-${i + 1}.wav`);
  writeFileSync(file, toWav(samples));
  console.log(`${file}  ${(writeFileSync ? 0 : 0)}${mood.name} ${(SECONDS).toFixed(0)}s`);
});
console.log(`Generated ${MOODS.length} loops at ${RATE} Hz in assets/audio`);
