import type { AudioAdStyleId } from './src/shared/audioAdSpots.js';

const SAMPLE_RATE = 44100;
const CHANNELS = 2;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function softClip(x: number): number {
  return Math.tanh(x * 1.15) * 0.92;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function encodeStereoWav16(left: Float32Array, right: Float32Array): Uint8Array {
  const numSamples = left.length;
  const dataSize = numSamples * CHANNELS * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      bytes[offset + i] = str.charCodeAt(i);
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * CHANNELS * 2, true);
  view.setUint16(32, CHANNELS * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, softClip(left[i])));
    const r = Math.max(-1, Math.min(1, softClip(right[i])));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  return bytes;
}

function addKick(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  amp = 0.85,
  decaySec = 0.28,
  startHz = 148,
  endHz = 44
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(decaySec * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= left.length) break;
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * (6.2 / decaySec));
    const freq = endHz + (startHz - endHz) * Math.exp(-t * 28);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const click = t < 0.008 ? Math.sin(2 * Math.PI * 1200 * t) * Math.exp(-t * 400) * 0.22 : 0;
    const sample = (Math.sin(phase) * env + click) * amp;
    left[idx] += sample;
    right[idx] += sample;
  }
}

function addSnare(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  rng: () => number,
  amp = 0.46,
  decaySec = 0.17,
  bodyHz = 195
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(decaySec * SAMPLE_RATE);
  let hpPrev = 0;
  let noisePrev = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= left.length) break;
    const t = i / SAMPLE_RATE;
    const noiseEnv = Math.exp(-t * (7.2 / decaySec));
    const bodyEnv = Math.exp(-t * 26);
    const white = rng() * 2 - 1;
    // Simple high-pass filter for crisp snare wires
    const hp = 0.72 * (hpPrev + white - noisePrev);
    hpPrev = hp;
    noisePrev = white;
    const body = Math.sin(2 * Math.PI * bodyHz * t) * bodyEnv * 0.36;
    const val = (hp * noiseEnv * 0.75 + body) * amp;
    left[idx] += val * 0.98;
    right[idx] += val * 1.02;
  }
}

function addHat(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  rng: () => number,
  amp = 0.18,
  decaySec = 0.045,
  pan = 0.12
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(decaySec * SAMPLE_RATE);
  let prev = 0;
  let hp = 0;
  const lGain = 1 - Math.max(0, pan);
  const rGain = 1 + Math.min(0, pan);
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= left.length) break;
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * (5.8 / decaySec));
    const white = rng() * 2 - 1;
    hp = 0.86 * (hp + white - prev);
    prev = white;
    const metallic =
      0.22 * Math.sin(2 * Math.PI * 6450 * t) +
      0.16 * Math.sin(2 * Math.PI * 8920 * t);
    const val = (hp * 0.82 + metallic) * env * amp;
    left[idx] += val * lGain;
    right[idx] += val * rGain;
  }
}

function add808Glide(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  durSec: number,
  fromMidi: number,
  toMidi: number,
  amp = 0.62
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const f0 = midiToHz(fromMidi);
  const f1 = midiToHz(toMidi);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= left.length) break;
    const t = i / SAMPLE_RATE;
    const glide = Math.min(1, t / Math.min(0.14, durSec * 0.45));
    const freq = f0 + (f1 - f0) * glide * glide;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const atk = Math.min(1, t / 0.008);
    const rel = t > durSec - 0.04 ? Math.max(0, (durSec - t) / 0.04) : 1;
    const dec = Math.exp(-t * 1.45);
    const sub = Math.sin(phase) + 0.28 * Math.sin(phase * 2) * Math.exp(-t * 4.5);
    const sample = Math.tanh(sub * 1.35) * atk * rel * dec * amp;
    left[idx] += sample;
    right[idx] += sample;
  }
}

function addRhodesChord(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  durSec: number,
  midis: number[],
  amp = 0.11
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const freqs = midis.map(midiToHz);
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= left.length) break;
    const t = i / SAMPLE_RATE;
    const atk = Math.min(1, t / 0.025);
    const rel = t > durSec - 0.12 ? Math.max(0, (durSec - t) / 0.12) : 1;
    const env = Math.exp(-t * 0.95) * atk * rel;
    let sumL = 0;
    let sumR = 0;
    for (let n = 0; n < freqs.length; n++) {
      const f = freqs[n];
      const tine = Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 4.8) * 0.18;
      const fundamental = Math.sin(2 * Math.PI * f * t + 0.25 * Math.sin(2 * Math.PI * f * t));
      const pan = n % 2 === 0 ? 0.85 : 1.15;
      sumL += (fundamental + tine) * pan;
      sumR += (fundamental + tine) * (2 - pan);
    }
    const norm = amp / Math.max(1, freqs.length);
    left[idx] += sumL * env * norm;
    right[idx] += sumR * env * norm;
  }
}

function addPianoStab(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  durSec: number,
  midis: number[],
  amp = 0.13
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const freqs = midis.map(midiToHz);
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= left.length) break;
    const t = i / SAMPLE_RATE;
    const atk = Math.min(1, t / 0.006);
    const rel = t > durSec - 0.05 ? Math.max(0, (durSec - t) / 0.05) : 1;
    const env = Math.exp(-t * 2.8) * atk * rel;
    let sL = 0;
    let sR = 0;
    for (let n = 0; n < freqs.length; n++) {
      const f = freqs[n];
      const tone =
        Math.sin(2 * Math.PI * f * t) +
        0.48 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 5) +
        0.22 * Math.sin(2 * Math.PI * f * 3 * t) * Math.exp(-t * 9);
      const widen = n % 2 === 0 ? 0.82 : 1.18;
      sL += tone * widen;
      sR += tone * (2 - widen);
    }
    const scale = amp / Math.max(1, freqs.length);
    left[idx] += sL * env * scale;
    right[idx] += sR * env * scale;
  }
}

function addBrassLeadNote(
  left: Float32Array,
  right: Float32Array,
  startSec: number,
  durSec: number,
  midi: number,
  amp = 0.1
): void {
  const startIdx = Math.floor(startSec * SAMPLE_RATE);
  const len = Math.floor(durSec * SAMPLE_RATE);
  const f = midiToHz(midi);
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx < 0 || idx >= left.length) break;
    const t = i / SAMPLE_RATE;
    const atk = Math.min(1, t / 0.015);
    const rel = t > durSec - 0.04 ? Math.max(0, (durSec - t) / 0.04) : 1;
    const env = Math.exp(-t * 2.4) * atk * rel;
    // Warm band-limited sawtooth approximation
    const wave =
      Math.sin(2 * Math.PI * f * t) +
      0.5 * Math.sin(2 * Math.PI * f * 2 * t) +
      0.3 * Math.sin(2 * Math.PI * f * 3 * t) +
      0.16 * Math.sin(2 * Math.PI * f * 4 * t);
    const detune = 0.45 * Math.sin(2 * Math.PI * (f * 1.004) * t);
    left[idx] += (wave + detune) * env * amp * 0.6;
    right[idx] += (wave - detune) * env * amp * 0.6;
  }
}

function synthesizeHipHop(durationSec: number): Uint8Array {
  const totalSamples = Math.ceil(durationSec * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = createRng(0x1a2b3c4d);
  const bpm = 94;
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const totalBars = Math.ceil(durationSec / barSec);

  const chords = [
    [53, 56, 60, 63, 67], // Fm9
    [49, 53, 56, 60, 63], // Dbmaj9
    [51, 55, 58, 62, 65], // Eb9
    [48, 51, 55, 58, 62], // Cm9
  ];
  const bassNotes = [41, 37, 39, 36];

  for (let bar = 0; bar < totalBars; bar++) {
    const t0 = bar * barSec;
    const chord = chords[bar % chords.length];
    const bass = bassNotes[bar % bassNotes.length];

    // Warm soulful Rhodes chord pad
    addRhodesChord(left, right, t0, barSec * 0.96, chord, 0.24);
    if (bar % 2 === 1) {
      addRhodesChord(left, right, t0 + beatSec * 2.5, beatSec * 1.2, chord, 0.12);
    }

    // Smooth boom-bap bassline
    add808Glide(left, right, t0, beatSec * 1.6, bass, bass, 0.44);
    add808Glide(left, right, t0 + beatSec * 2.5, beatSec * 1.1, bass, bass + 2, 0.34);

    // Classic West African boom-bap drums
    addKick(left, right, t0, 0.88, 0.3, 145, 42);
    addKick(left, right, t0 + beatSec * 1.75, 0.65, 0.24, 138, 45);
    addKick(left, right, t0 + beatSec * 2.5, 0.82, 0.28, 142, 43);

    addSnare(left, right, t0 + beatSec * 1, rng, 0.5, 0.18, 190);
    addSnare(left, right, t0 + beatSec * 3, rng, 0.52, 0.19, 185);

    // Swung 8th/16th hi-hats
    for (let s = 0; s < 8; s++) {
      const swing = s % 2 === 1 ? 0.024 : 0;
      const amp = s % 2 === 0 ? 0.2 : 0.11;
      addHat(left, right, t0 + s * (beatSec / 2) + swing, rng, amp, 0.048, s % 2 === 0 ? -0.18 : 0.22);
    }
  }

  return encodeStereoWav16(left, right);
}

function synthesizeDrill(durationSec: number): Uint8Array {
  const totalSamples = Math.ceil(durationSec * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = createRng(0x55aa77cc);
  const bpm = 140;
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const totalBars = Math.ceil(durationSec / barSec);

  const stabs = [
    [50, 53, 57, 62], // Dm
    [46, 50, 53, 58], // Bb
    [43, 46, 50, 55], // Gm
    [45, 49, 52, 57], // A
  ];
  const bassRoot = [38, 34, 31, 33];

  for (let bar = 0; bar < totalBars; bar++) {
    const t0 = bar * barSec;
    const stab = stabs[bar % stabs.length];
    const root = bassRoot[bar % bassRoot.length];

    // Dark piano chord stabs
    addPianoStab(left, right, t0, beatSec * 1.4, stab, 0.26);
    addPianoStab(left, right, t0 + beatSec * 2.5, beatSec * 1.0, stab, 0.18);

    // Signature sliding Drill 808 glides
    add808Glide(left, right, t0, beatSec * 1.5, root, root, 0.62);
    add808Glide(left, right, t0 + beatSec * 1.75, beatSec * 0.9, root, root + 12, 0.52);
    add808Glide(left, right, t0 + beatSec * 2.75, beatSec * 1.15, root + 7, root, 0.58);

    // Punchy Drill kicks & off-beat snares (beats 2 and 3.5)
    addKick(left, right, t0, 0.92, 0.26, 155, 44);
    addKick(left, right, t0 + beatSec * 1.5, 0.78, 0.22, 150, 48);
    addKick(left, right, t0 + beatSec * 2.75, 0.85, 0.24, 152, 46);

    addSnare(left, right, t0 + beatSec * 1, rng, 0.54, 0.14, 220);
    addSnare(left, right, t0 + beatSec * 3.5, rng, 0.5, 0.13, 235);

    // Syncopated Drill hi-hat bounce (3-3-2 feel + fast rolls)
    const drillHats = [0, 0.75, 1.5, 2.0, 2.5, 2.75, 3.0, 3.25, 3.5, 3.75];
    for (let h = 0; h < drillHats.length; h++) {
      const pos = drillHats[h];
      const amp = pos % 1 === 0 ? 0.2 : 0.13;
      addHat(left, right, t0 + pos * beatSec, rng, amp, 0.036, h % 2 === 0 ? 0.28 : -0.24);
    }
    if (bar % 2 === 1) {
      for (let r = 0; r < 4; r++) {
        addHat(left, right, t0 + (3.25 + r * 0.125) * beatSec, rng, 0.12, 0.028, 0.15);
      }
    }
  }

  return encodeStereoWav16(left, right);
}

function synthesizeRap(durationSec: number): Uint8Array {
  const totalSamples = Math.ceil(durationSec * SAMPLE_RATE);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = createRng(0x9f8e7d6c);
  const bpm = 118;
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const totalBars = Math.ceil(durationSec / barSec);

  const riffs = [
    [69, 72, 76, 72], // Am motif
    [65, 69, 72, 69], // F motif
    [60, 64, 67, 72], // C motif
    [67, 71, 74, 71], // G motif
  ];
  const bassRoot = [45, 41, 36, 43];

  for (let bar = 0; bar < totalBars; bar++) {
    const t0 = bar * barSec;
    const riff = riffs[bar % riffs.length];
    const root = bassRoot[bar % bassRoot.length];

    // Energetic Afro-Rap brassy hook riff
    riff.forEach((midi, idx) => {
      addBrassLeadNote(left, right, t0 + idx * beatSec, beatSec * 0.65, midi, 0.11);
    });
    if (bar % 2 === 1) {
      addBrassLeadNote(left, right, t0 + beatSec * 3.5, beatSec * 0.4, riff[0] + 12, 0.09);
    }

    // Driving 808 rap bass
    add808Glide(left, right, t0, beatSec * 1.15, root, root, 0.56);
    add808Glide(left, right, t0 + beatSec * 1.5, beatSec * 0.85, root, root, 0.44);
    add808Glide(left, right, t0 + beatSec * 2.5, beatSec * 1.2, root, root - 2, 0.52);

    // Crisp rap drums + snare clap
    addKick(left, right, t0, 0.9, 0.25, 160, 44);
    addKick(left, right, t0 + beatSec * 1.5, 0.72, 0.22, 148, 46);
    addKick(left, right, t0 + beatSec * 2.5, 0.86, 0.24, 154, 44);
    addKick(left, right, t0 + beatSec * 3.25, 0.58, 0.18, 145, 48);

    addSnare(left, right, t0 + beatSec * 1, rng, 0.56, 0.16, 205);
    addSnare(left, right, t0 + beatSec * 3, rng, 0.58, 0.17, 200);

    // Rolling trap hi-hats (16ths with crisp accents)
    for (let s = 0; s < 16; s++) {
      const pos = s * 0.25 * beatSec;
      const amp = s % 4 === 0 ? 0.19 : s % 2 === 0 ? 0.12 : 0.08;
      addHat(left, right, t0 + pos, rng, amp, 0.032, s % 2 === 0 ? -0.22 : 0.24);
    }
    // Trap roll burst at bar end
    for (let r = 0; r < 6; r++) {
      addHat(left, right, t0 + (3.5 + r * (0.5 / 6)) * beatSec, rng, 0.11, 0.025, 0.1);
    }
  }

  return encodeStereoWav16(left, right);
}

export function synthesizeAudioAdBeatWav(style: AudioAdStyleId, durationSec = 20): Uint8Array {
  if (style === 'drill') return synthesizeDrill(durationSec);
  if (style === 'rap') return synthesizeRap(durationSec);
  return synthesizeHipHop(durationSec);
}
