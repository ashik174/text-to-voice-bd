import type { BgmMixSettings } from '../types/tts';
import { base64ToUint8Array, computeWavMetrics } from './audioStorage';

const TARGET_SAMPLE_RATE = 24000;

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function audioBufferToWavBase64(buffer: AudioBuffer): {
  audioBase64: string;
  byteSize: number;
  durationSec: number;
  peakDb: number;
} {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataByteLength = samples.length * 2;
  const wavBytes = new Uint8Array(44 + dataByteLength);
  const view = new DataView(wavBytes.buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      wavBytes[offset + i] = str.charCodeAt(i);
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const { durationSec, peakDb } = computeWavMetrics(wavBytes);
  return {
    audioBase64: uint8ToBase64(wavBytes),
    byteSize: wavBytes.byteLength,
    durationSec,
    peakDb,
  };
}

export async function decodeAudioFileToBuffer(file: File): Promise<AudioBuffer> {
  const arrayBuffer = await file.arrayBuffer();
  const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close();
  }
}

export async function decodeWavBase64ToBuffer(base64: string): Promise<AudioBuffer> {
  const bytes = base64ToUint8Array(base64);
  const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
  try {
    return await ctx.decodeAudioData(bytes.buffer.slice(0));
  } finally {
    await ctx.close();
  }
}

export async function renderPresetBgmBuffer(presetId: string): Promise<AudioBuffer> {
  const durationSec = presetId === 'news-pulse' ? 12 : 16;
  const offline = new OfflineAudioContext(1, TARGET_SAMPLE_RATE * durationSec, TARGET_SAMPLE_RATE);

  const master = offline.createGain();
  master.gain.setValueAtTime(0.45, 0);

  const filter = offline.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(presetId === 'news-pulse' ? 1800 : 1200, 0);
  filter.Q.setValueAtTime(0.7, 0);

  filter.connect(master);
  master.connect(offline.destination);

  if (presetId === 'warm-ambient') {
    // Lush Cmaj7 -> Am7 -> Fmaj7 -> G6 pad
    const chords = [
      [130.81, 196.0, 246.94, 329.63],
      [110.0, 164.81, 220.0, 261.63],
      [87.31, 174.61, 220.0, 329.63],
      [98.0, 196.0, 246.94, 329.63],
    ];
    chords.forEach((chord, idx) => {
      const start = idx * 4;
      chord.forEach((freq, voiceIdx) => {
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = voiceIdx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(voiceIdx === 0 ? 0.18 : 0.11, start + 0.8);
        g.gain.setValueAtTime(voiceIdx === 0 ? 0.18 : 0.11, start + 3.1);
        g.gain.linearRampToValueAtTime(0.0001, start + 4.0);
        osc.connect(g);
        g.connect(filter);
        osc.start(start);
        osc.stop(start + 4.05);
      });
    });
  } else if (presetId === 'calm-acoustic') {
    // Gentle pentatonic chimes over soft drone
    const drone = offline.createOscillator();
    const droneGain = offline.createGain();
    drone.type = 'sine';
    drone.frequency.setValueAtTime(146.83, 0); // D3
    droneGain.gain.setValueAtTime(0.14, 0);
    drone.connect(droneGain);
    droneGain.connect(filter);
    drone.start(0);
    drone.stop(durationSec);

    const melody = [293.66, 329.63, 440.0, 587.33, 440.0, 392.0, 329.63, 293.66];
    for (let i = 0; i < 16; i++) {
      const t = i * 1.0;
      const freq = melody[i % melody.length];
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.4);
      osc.connect(g);
      g.connect(filter);
      osc.start(t);
      osc.stop(t + 1.45);
    }
  } else if (presetId === 'news-pulse') {
    // Clean corporate pulse at 100 BPM (0.6s per beat)
    const beat = 0.6;
    const notes = [130.81, 130.81, 164.81, 146.83];
    for (let i = 0; i < 20; i++) {
      const t = i * beat;
      if (t >= durationSec) break;
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(notes[Math.floor(i / 4) % notes.length] * (i % 2 === 0 ? 1 : 2), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(i % 4 === 0 ? 0.22 : 0.1, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(filter);
      osc.start(t);
      osc.stop(t + 0.48);
    }
  } else {
    // Soft Lo-Fi Rhodes electric keys progression
    const chords = [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
    ];
    chords.forEach((chord, idx) => {
      const start = idx * 4;
      chord.forEach((freq, vIdx) => {
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = vIdx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.13, start + 0.06);
        g.gain.exponentialRampToValueAtTime(0.02, start + 3.85);
        osc.connect(g);
        g.connect(filter);
        osc.start(start);
        osc.stop(start + 3.95);
      });
    });
  }

  return offline.startRendering();
}

export async function mixVoiceWithBgm(params: {
  voiceBase64: string;
  bgmBuffer: AudioBuffer;
  settings: BgmMixSettings;
}): Promise<{
  audioBase64: string;
  byteSize: number;
  durationSec: number;
  peakDb: number;
}> {
  const { voiceBase64, bgmBuffer, settings } = params;
  const voiceBuffer = await decodeWavBase64ToBuffer(voiceBase64);

  const introSec = Math.max(0, Math.min(4, settings.introSec));
  const outroSec = Math.max(0.4, Math.min(6, settings.outroSec));
  const totalDuration = introSec + voiceBuffer.duration + outroSec;
  const totalSamples = Math.ceil(totalDuration * TARGET_SAMPLE_RATE);

  const offline = new OfflineAudioContext(1, totalSamples, TARGET_SAMPLE_RATE);

  // Master compressor to keep mixed output clean and free of clipping
  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-2.5, 0);
  limiter.knee.setValueAtTime(6, 0);
  limiter.ratio.setValueAtTime(4, 0);
  limiter.attack.setValueAtTime(0.005, 0);
  limiter.release.setValueAtTime(0.12, 0);
  limiter.connect(offline.destination);

  // Voice track
  const voiceSource = offline.createBufferSource();
  voiceSource.buffer = voiceBuffer;
  const voiceGain = offline.createGain();
  voiceGain.gain.setValueAtTime(1.0, 0);
  voiceSource.connect(voiceGain);
  voiceGain.connect(limiter);
  voiceSource.start(introSec);

  // Looped BGM track with fade-in, optional auto-ducking during voice, and outro fade-out
  const bgmSource = offline.createBufferSource();
  bgmSource.buffer = bgmBuffer;
  bgmSource.loop = true;

  const bgmGain = offline.createGain();
  const baseVol = Math.max(0.02, Math.min(1.0, settings.bgmVolume));
  const duckedVol = settings.autoDuck ? baseVol * 0.42 : baseVol;
  const voiceStart = introSec;
  const voiceEnd = introSec + voiceBuffer.duration;

  const fadeInEnd = Math.min(0.6, totalDuration * 0.25);
  bgmGain.gain.setValueAtTime(0.0001, 0);
  bgmGain.gain.linearRampToValueAtTime(baseVol, fadeInEnd);

  if (settings.autoDuck) {
    const duckStart = Math.max(fadeInEnd, voiceStart - 0.25);
    const duckReach = Math.min(voiceEnd, voiceStart + 0.15);
    bgmGain.gain.setValueAtTime(baseVol, duckStart);
    bgmGain.gain.linearRampToValueAtTime(duckedVol, duckReach);
    bgmGain.gain.setValueAtTime(duckedVol, Math.max(duckReach, voiceEnd - 0.15));
    bgmGain.gain.linearRampToValueAtTime(baseVol * 0.9, Math.min(totalDuration - 0.15, voiceEnd + 0.45));
  }

  const fadeOutStart = Math.max(fadeInEnd + 0.1, totalDuration - Math.min(outroSec, 1.8));
  bgmGain.gain.setValueAtTime(
    settings.autoDuck ? baseVol * 0.9 : baseVol,
    fadeOutStart
  );
  bgmGain.gain.linearRampToValueAtTime(0.0001, totalDuration);

  bgmSource.connect(bgmGain);
  bgmGain.connect(limiter);
  bgmSource.start(0);
  bgmSource.stop(totalDuration);

  const rendered = await offline.startRendering();
  return audioBufferToWavBase64(rendered);
}
