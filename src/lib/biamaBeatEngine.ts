/**
 * Moteur instrumental Biama (Afro / Urbain ivoirien ~122 BPM) synthétisé en Web Audio API.
 * Fonctionne 100% hors-ligne, sans URL externe cassée, avec lecture fluide en boucle.
 */

export interface BiamaBeatController {
  start: () => void;
  stop: () => void;
  setVolume: (volume: number) => void;
  isPlaying: () => boolean;
}

export function createBiamaBeatController(initialVolume = 0.35): BiamaBeatController {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let timerId: number | null = null;
  let playing = false;
  let step = 0;
  let currentVolume = Math.max(0, Math.min(1, initialVolume));

  const bpm = 122;
  const stepSec = 60 / bpm / 4; // double-croche

  // Progressions d'accords lumineux style Biama / Coupé-Décalé moderne (Ré mineur / Fa / Do / Sol)
  const bassNotes = [73.42, 73.42, 87.31, 87.31, 65.41, 65.41, 98.0, 82.41];
  const chords = [
    [293.66, 349.23, 440.0], // Dm
    [293.66, 349.23, 440.0],
    [349.23, 440.0, 523.25], // F
    [349.23, 440.0, 523.25],
    [261.63, 329.63, 392.0], // C
    [261.63, 329.63, 392.0],
    [293.66, 392.0, 493.88], // G/D
    [261.63, 329.63, 440.0], // Am/C
  ];

  const triggerKick = (ac: AudioContext, out: AudioNode, time: number) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.13);
    g.gain.setValueAtTime(0.85, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + 0.22);
  };

  const triggerClap = (ac: AudioContext, out: AudioNode, time: number) => {
    const bufferSize = Math.floor(ac.sampleRate * 0.08);
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }
    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1850, time);
    filter.Q.setValueAtTime(1.4, time);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.32, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    noise.connect(filter);
    filter.connect(g);
    g.connect(out);
    noise.start(time);
  };

  const triggerHat = (ac: AudioContext, out: AudioNode, time: number, accent: boolean) => {
    const bufferSize = Math.floor(ac.sampleRate * 0.035);
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.2));
    }
    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7200, time);
    const g = ac.createGain();
    g.gain.setValueAtTime(accent ? 0.16 : 0.08, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
    noise.connect(filter);
    filter.connect(g);
    g.connect(out);
    noise.start(time);
  };

  const triggerLogBass = (ac: AudioContext, out: AudioNode, time: number, freq: number) => {
    const osc = ac.createOscillator();
    const sub = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(freq * 2, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.05);
    sub.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.34, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
    osc.connect(g);
    sub.connect(g);
    g.connect(out);
    osc.start(time);
    sub.start(time);
    osc.stop(time + 0.3);
    sub.stop(time + 0.3);
  };

  const triggerPluckChord = (ac: AudioContext, out: AudioNode, time: number, freqs: number[]) => {
    freqs.forEach((f, idx) => {
      const osc = ac.createOscillator();
      const filter = ac.createBiquadFilter();
      const g = ac.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, time + idx * 0.008);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, time);
      filter.frequency.exponentialRampToValueAtTime(650, time + 0.24);
      g.gain.setValueAtTime(0.065, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
      osc.connect(filter);
      filter.connect(g);
      g.connect(out);
      osc.start(time + idx * 0.008);
      osc.stop(time + 0.3);
    });
  };

  const tick = () => {
    if (!playing || !ctx || !masterGain) return;
    const now = ctx.currentTime + 0.02;
    const barStep = step % 16;
    const barIndex = Math.floor(step / 16) % 8;

    // Kick Afro/Biama 4-on-the-floor + bounce
    if (barStep === 0 || barStep === 4 || barStep === 8 || barStep === 12 || barStep === 14) {
      triggerKick(ctx, masterGain, now);
    }
    // Syncopated clap / rimshot
    if (barStep === 3 || barStep === 6 || barStep === 10 || barStep === 12) {
      triggerClap(ctx, masterGain, now);
    }
    // Shakers / hats
    if (barStep % 2 === 0 || barStep === 15) {
      triggerHat(ctx, masterGain, now, barStep % 4 === 2);
    }
    // Log bass groove
    if (barStep === 0 || barStep === 3 || barStep === 6 || barStep === 10 || barStep === 13) {
      const f = bassNotes[barIndex];
      triggerLogBass(ctx, masterGain, now, barStep === 13 ? f * 1.122 : f);
    }
    // Bright chord stabs (Biama melody pulse)
    if (barStep === 0 || barStep === 6 || barStep === 10) {
      triggerPluckChord(ctx, masterGain, now, chords[barIndex]);
    }

    step += 1;
  };

  return {
    start() {
      if (playing) return;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!ctx) {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(currentVolume, ctx.currentTime);
        masterGain.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      playing = true;
      tick();
      timerId = window.setInterval(tick, stepSec * 1000);
    },
    stop() {
      playing = false;
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    },
    setVolume(volume: number) {
      currentVolume = Math.max(0, Math.min(1, volume));
      if (ctx && masterGain) {
        masterGain.gain.setTargetAtTime(currentVolume, ctx.currentTime, 0.04);
      }
    },
    isPlaying() {
      return playing;
    },
  };
}
