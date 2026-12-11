interface PursuitTrack {
  readonly bass: readonly (readonly (number | null)[])[];
  readonly guitarNotes: readonly number[];
  readonly guitarBeats: readonly [number, number];
  readonly shaker?: readonly number[];
  readonly ghostClaps?: readonly number[];
  readonly openHatLength?: number;
  readonly echoSteps: number;
}

export const PURSUIT_STEPS_PER_TRACK = 16 * 16;

const TRACKS: readonly PursuitTrack[] = [
  {
    bass: [
      [null, null, 29, null, null, 29, 29, null, null, null, 36, null, null, 32, 29, null],
      [null, null, 29, null, null, 29, 36, null, null, 29, 32, null, null, null, 27, 29],
      [null, null, 29, null, null, 29, 29, null, null, null, 32, null, null, 36, 32, null],
      [null, null, 29, null, null, 29, 36, null, null, null, 32, 29, null, null, 27, null],
    ],
    guitarNotes: [48, 46, 48, 44],
    guitarBeats: [3, 11],
    echoSteps: 3,
  },
  {
    bass: [
      [null, 25, null, 25, null, null, 32, null, null, 25, null, 29, null, null, 37, null],
      [null, 25, null, 25, null, null, 36, null, null, 25, null, 32, null, 29, null, 36],
      [null, 25, null, 25, null, null, 32, null, null, 25, null, 29, null, null, 32, 37],
      [null, 27, null, 27, null, null, 34, null, null, 27, null, 31, null, null, 36, null],
    ],
    guitarNotes: [49, 48, 49, 46],
    guitarBeats: [7, 14],
    echoSteps: 2,
  },
  {
    bass: [
      [null, null, 32, null, null, null, 39, 36, null, null, 32, null, null, 32, null, 34],
      [null, null, 32, null, null, 32, 36, null, null, null, 39, null, null, 39, 36, null],
      [null, null, 32, null, null, null, 41, 39, null, null, 36, null, null, 32, null, 34],
      [null, null, 36, null, null, null, 39, 36, null, null, 34, null, null, 32, 36, null],
    ],
    guitarNotes: [51, 48, 51, 48],
    guitarBeats: [5, 10],
    echoSteps: 4,
  },
  {
    bass: [
      [null, 27, null, null, null, null, 34, null, null, 27, null, 37, null, null, 34, null],
      [null, 27, null, 34, null, null, 37, null, null, 27, null, null, null, 31, 34, null],
      [null, 27, null, null, null, null, 34, null, null, 27, null, 39, null, null, 37, null],
      [null, 32, null, null, null, 36, null, 39, null, null, 34, null, null, 31, null, 27],
    ],
    guitarNotes: [46, 49, 51, 48],
    guitarBeats: [2, 13],
    echoSteps: 3,
    shaker: [1, 5, 9, 13, 15],
    ghostClaps: [10],
    openHatLength: 0.86,
  },
  {
    bass: [
      [null, null, 36, null, null, 32, null, null, null, 36, null, null, null, null, 39, 34],
      [null, null, 36, null, null, 32, null, 34, null, null, 39, null, null, 36, null, null],
      [null, null, 32, null, null, 36, null, null, null, 39, null, null, null, null, 36, 32],
      [null, null, 34, null, null, 31, null, 34, null, null, 39, null, null, 34, null, 36],
    ],
    guitarNotes: [51, 48, 44, 46],
    guitarBeats: [6, 11],
    echoSteps: 4,
    shaker: [3, 6, 11, 14],
    ghostClaps: [7, 15],
    openHatLength: 1.95,
  },
  {
    bass: [
      [null, 29, null, null, null, null, 32, 36, null, null, 29, null, null, 36, null, null],
      [null, 29, null, null, null, 36, null, null, null, null, 32, null, null, 27, null, 29],
      [null, 25, null, null, null, null, 32, 37, null, null, 29, null, null, 32, null, null],
      [null, 27, null, null, null, 34, null, null, null, null, 31, null, null, 36, null, 27],
    ],
    guitarNotes: [48, 44, 49, 46],
    guitarBeats: [3, 9],
    echoSteps: 2,
    shaker: [2, 5, 10, 13],
    ghostClaps: [14],
    openHatLength: 1.22,
  },
];

const GUITAR_KEYS = [36, 41, 45, 48, 52, 55];
const BASS_KEYS = [28, 32, 36, 39];
const KICK = 10;
const CLOSED_HAT = 11;
const OPEN_HAT = 12;
const CLAP = 13;
const SHAKER = 14;
// Fixed PCM slices: FreePats FSBS guitar, Bass Guitar YR, Synthesizer Percussion, and World Percussion (CC0).
const SAMPLE_LENGTH = 0.65;

export async function loadMusicSamples(ctx: BaseAudioContext): Promise<AudioBuffer> {
  const url = new URL('assets/audio/pursuit-night.wav', document.baseURI);
  const response = await fetch(url);
  if (!response.ok) throw new Error('Pursuit instruments unavailable');
  const samples = await ctx.decodeAudioData(await response.arrayBuffer());
  if (Math.abs(samples.duration - (SHAKER + 1) * SAMPLE_LENGTH) > 0.001) {
    throw new Error('Invalid pursuit instrument bank');
  }
  return samples;
}

export function musicStepSeconds(intensity: number): number {
  return 15 / (122 + 20 * intensity);
}

function envelope(ctx: BaseAudioContext, out: AudioNode, t: number, volume: number, duration: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.003);
  gain.gain.setValueAtTime(volume, t + duration * 0.58);
  gain.gain.linearRampToValueAtTime(0, t + duration);
  gain.connect(out);
  return gain;
}

function sample(ctx: BaseAudioContext, out: AudioNode, buffer: AudioBuffer, slot: number,
  t: number, volume: number, length: number, semitones = 0): void {
  const rate = 2 ** (semitones / 12);
  const duration = Math.min(length, SAMPLE_LENGTH / rate);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(envelope(ctx, out, t, volume, duration));
  source.start(t, slot * SAMPLE_LENGTH);
  source.stop(t + duration);
}

function playString(ctx: BaseAudioContext, out: AudioNode, buffer: AudioBuffer, roots: readonly number[],
  firstSlot: number, note: number, t: number, volume: number, length: number): void {
  let index = 0;
  while (index + 1 < roots.length && note > (roots[index] + roots[index + 1]) / 2) index++;
  sample(ctx, out, buffer, firstSlot + index, t, volume, length, note - roots[index]);
}

function kick(ctx: BaseAudioContext, out: AudioNode, t: number, volume: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.setValueAtTime(110, t);
  osc.frequency.exponentialRampToValueAtTime(47, t + 0.055);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
  osc.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + 0.19);
}

export function playMusicStep(ctx: BaseAudioContext, out: AudioNode, samples: AudioBuffer | null,
  step: number, intensity: number, t: number): void {
  const beat = step % 16;
  const trackIndex = Math.floor(step / PURSUIT_STEPS_PER_TRACK) % TRACKS.length;
  const trackStep = step % PURSUIT_STEPS_PER_TRACK;
  const isHandoff = trackStep >= PURSUIT_STEPS_PER_TRACK - 16 && beat >= 8;
  const track = TRACKS[(trackIndex + (isHandoff ? 1 : 0)) % TRACKS.length];
  const bar = isHandoff ? 0 : Math.floor(trackStep / 16) % track.bass.length;
  const bassPattern = track.bass[bar];
  const duration = musicStepSeconds(intensity);
  const groove = t + (beat % 2) * duration * 0.09;
  const kickBeat = beat % 4 === 0;

  if (!samples) {
    if (kickBeat) kick(ctx, out, t, 0.29);
    return;
  }

  if (kickBeat) sample(ctx, out, samples, KICK, t, 0.48 + intensity * 0.05, 0.23);
  if (beat % 8 === 4) sample(ctx, out, samples, CLAP, t + 0.01, 0.22 + intensity * 0.06, 0.21);
  if (beat % 4 === 2) {
    sample(ctx, out, samples, OPEN_HAT, t + 0.003, 0.06 + intensity * 0.03, duration * (track.openHatLength ?? 1.58) * 0.75);
  } else if (beat % 4 === 3) {
    sample(ctx, out, samples, CLOSED_HAT, groove, 0.0375 + intensity * 0.02, 0.06);
  }
  if (track.ghostClaps?.includes(beat) && bar % 2 === 1) {
    sample(ctx, out, samples, CLAP, groove + 0.009, 0.065 + intensity * 0.045, 0.086, -2);
  }
  if (intensity > 0.32 && (track.shaker?.includes(beat) ?? (beat % 4 === 1))) {
    sample(ctx, out, samples, SHAKER, groove, 0.0375 * intensity, 0.10);
  }

  const note = bassPattern[beat];
  if (note !== null) {
    const nextHasNote = bassPattern[beat + 1] != null;
    const length = duration * (nextHasNote || beat % 4 === 3 ? 0.8 : 1.48);
    playString(ctx, out, samples, BASS_KEYS, GUITAR_KEYS.length, note, groove + 0.003,
      (beat % 2 === 0 ? 0.48 : 0.35) + intensity * 0.055, length);
  }

  const guitarChop = track.guitarBeats.includes(beat) || (intensity > 0.6 && bar % 2 === 1 && beat === 15);
  if (!guitarChop) return;
  const guitarNote = track.guitarNotes[bar];
  const pan = ctx.createStereoPanner();
  pan.pan.value = -0.28;
  pan.connect(out);
  const volume = (beat === track.guitarBeats[0] ? 0.17 : 0.13) + intensity * 0.035;
  playString(ctx, pan, samples, GUITAR_KEYS, 0, guitarNote, groove, volume, duration * 0.72);
  const echo = ctx.createStereoPanner();
  echo.pan.value = 0.41;
  echo.connect(out);
  playString(ctx, echo, samples, GUITAR_KEYS, 0, guitarNote, groove + duration * track.echoSteps,
    volume * 0.26, duration * 0.82);
}
