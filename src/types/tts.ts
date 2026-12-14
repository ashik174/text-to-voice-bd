export type VoiceId = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type StudioMode = 'single' | 'dialogue' | 'bgm';

export interface VoiceProfile {
  id: VoiceId;
  name: string;
  register: string;
  character: string;
  bestFor: string;
  sampleLine: string;
}

export interface StylePreset {
  id: string;
  label: string;
  direction: string;
}

export interface DialogueSpeaker {
  name: string;
  voiceName: VoiceId;
  style: string;
}

export interface DialogueLine {
  id: string;
  speaker: string;
  text: string;
}

export interface ScriptPreset {
  id: string;
  title: string;
  languageLabel: string;
  mode: 'single' | 'dialogue';
  voiceName?: VoiceId;
  style?: string;
  expressive?: boolean;
  text?: string;
  speakers?: [DialogueSpeaker, DialogueSpeaker];
  lines?: Array<{ speaker: string; text: string }>;
}

export interface BgmTrackPreset {
  id: string;
  name: string;
  mood: string;
  tempoBpm: number;
  durationSec: number;
}

export interface BgmMixSettings {
  bgmVolume: number; // 0.05 to 1.0
  introSec: number; // 0 to 4
  outroSec: number; // 0.5 to 5
  autoDuck: boolean;
}

export interface GeneratedClip {
  id: string;
  title: string;
  mode: StudioMode;
  textPreview: string;
  voiceLabel: string;
  style: string;
  model: string;
  audioBase64: string;
  durationSec: number;
  byteSize: number;
  peakDb?: number;
  createdAt: number;
}
