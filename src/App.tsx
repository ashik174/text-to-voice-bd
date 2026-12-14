import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Eraser,
  Loader2,
  Moon,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { AdminModal } from './components/AdminModal';
import { BgmStudioPanel, type SelectedBgmSource } from './components/BgmStudioPanel';
import { ClipLibrary } from './components/ClipLibrary';
import { DialogueEditor } from './components/DialogueEditor';
import { VoiceSelector } from './components/VoiceSelector';
import { WaveformPlayer } from './components/WaveformPlayer';
import { BGM_TRACK_PRESETS } from './data/bgmTracks';
import { EXPRESSIVE_CUES, SCRIPT_PRESETS, STYLE_PRESETS } from './data/voices';
import type {
  BgmMixSettings,
  DialogueLine,
  DialogueSpeaker,
  GeneratedClip,
  ScriptPreset,
  StudioMode,
  VoiceId,
} from './types/tts';
import { mixVoiceWithBgm, renderPresetBgmBuffer } from './utils/audioMixer';
import {
  base64ToUint8Array,
  computeWavMetrics,
  countWords,
  deleteClipFromDb,
  estimateSpokenDurationSec,
  formatTimecode,
  loadClipsFromDb,
  saveClipToDb,
} from './utils/audioStorage';

const DEFAULT_TEXT =
  'আসসালামু আলাইকুম! আপনার লেখা যেকোনো বাংলা বা ইংরেজি টেক্সট এখন মুহূর্তেই স্বাভাবিক ও স্পষ্ট কণ্ঠস্বরে রূপান্তর করতে পারেন।';

const DEFAULT_SPEAKERS: [DialogueSpeaker, DialogueSpeaker] = [
  {
    name: 'Arafat',
    voiceName: 'Puck',
    style: 'Friendly, curious Bengali podcast host',
  },
  {
    name: 'Nadia',
    voiceName: 'Kore',
    style: 'Thoughtful, articulate Bengali co-host',
  },
];

const DEFAULT_LINES: DialogueLine[] = [
  {
    id: 'line-1',
    speaker: 'Arafat',
    text: 'কেমন আছো নাদিয়া? <breath> আজকে আমরা দেখব কীভাবে টেক্সট থেকে প্রাকৃতিক ভয়েস তৈরি করা যায়।',
  },
  {
    id: 'line-2',
    speaker: 'Nadia',
    text: '|yeah| একদম! বাংলা ও ইংরেজি দুই ভাষাতেই এখন স্পষ্ট উচ্চারণে অডিও তৈরি করা সম্ভব।',
  },
];

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('svara_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage access errors
    }
    return true;
  });

  const [mode, setMode] = useState<StudioMode>('single');
  const [activeNav, setActiveNav] = useState<'single' | 'dialogue' | 'bgm' | 'presets' | 'library'>('single');

  // Single & BGM speaker state
  const [text, setText] = useState(DEFAULT_TEXT);
  const [voiceName, setVoiceName] = useState<VoiceId>('Kore');
  const [styleDirection, setStyleDirection] = useState(STYLE_PRESETS[0].direction);
  const [expressiveMode, setExpressiveMode] = useState(false);

  // BGM studio state
  const [selectedBgm, setSelectedBgm] = useState<SelectedBgmSource>({
    kind: 'preset',
    presetId: BGM_TRACK_PRESETS[0].id,
    label: BGM_TRACK_PRESETS[0].name,
  });
  const [bgmSettings, setBgmSettings] = useState<BgmMixSettings>({
    bgmVolume: 0.22,
    introSec: 1,
    outroSec: 2,
    autoDuck: true,
  });
  const [lastRawVoice, setLastRawVoice] = useState<{
    audioBase64: string;
    textPreview: string;
    voiceName: VoiceId;
    style: string;
    model: string;
  } | null>(null);
  const [isMixing, setIsMixing] = useState(false);
  const bgmPresetBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());

  // Dialogue state
  const [speakers, setSpeakers] = useState<[DialogueSpeaker, DialogueSpeaker]>(DEFAULT_SPEAKERS);
  const [lines, setLines] = useState<DialogueLine[]>(DEFAULT_LINES);

  // Playback & library state
  const [clips, setClips] = useState<GeneratedClip[]>([]);
  const [activeClip, setActiveClip] = useState<GeneratedClip | null>(null);
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Admin panel state (5-click trigger on brand title; token kept in memory only)
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const brandClickStateRef = useRef<{ count: number; lastClickAt: number }>({
    count: 0,
    lastClickAt: 0,
  });

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const presetsSectionRef = useRef<HTMLElement | null>(null);
  const librarySectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('svara_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    loadClipsFromDb().then((stored) => {
      setClips(stored);
      if (stored.length > 0) {
        setActiveClip(stored[0]);
      }
    });
  }, []);

  const combinedText = useMemo(() => {
    if (mode === 'dialogue') return lines.map((l) => l.text).join(' ');
    return text;
  }, [mode, text, lines]);

  const totalCharacters = combinedText.length;
  const wordCount = useMemo(() => countWords(combinedText), [combinedText]);
  const estimatedSeconds = useMemo(
    () => estimateSpokenDurationSec(combinedText),
    [combinedText]
  );

  const handleApplyPreset = (preset: ScriptPreset) => {
    setErrorMessage(null);
    if (preset.mode === 'single') {
      setMode('single');
      setActiveNav('single');
      setText(preset.text || '');
      if (preset.voiceName) setVoiceName(preset.voiceName);
      if (preset.style) setStyleDirection(preset.style);
      setExpressiveMode(Boolean(preset.expressive));
    } else {
      setMode('dialogue');
      setActiveNav('dialogue');
      if (preset.speakers) setSpeakers(preset.speakers);
      if (preset.lines) {
        setLines(
          preset.lines.map((l, idx) => ({
            id: `preset-${Date.now()}-${idx}`,
            speaker: l.speaker,
            text: l.text,
          }))
        );
      }
    }
  };

  const handleImportScript = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const content = await file.text();
      const trimmed = content.trim();
      if (!trimmed) {
        setErrorMessage('The selected file is empty.');
        return;
      }
      setErrorMessage(null);
      setMode('single');
      setActiveNav('single');
      setText(trimmed.slice(0, 4000));
    } catch {
      setErrorMessage('Could not read the selected script file.');
    }
  };

  const handleInsertTag = (token: string) => {
    if (!expressiveMode) setExpressiveMode(true);
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${token} `);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const needsLeadingSpace =
      before.length > 0 && !before.endsWith(' ') && !before.endsWith('\n');
    const insertion = `${needsLeadingSpace ? ' ' : ''}${token} `;
    const nextText = `${before}${insertion}${after}`;
    setText(nextText);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = before.length + insertion.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const resolveBgmBuffer = async (): Promise<AudioBuffer> => {
    if (selectedBgm.kind === 'upload' && selectedBgm.customBuffer) {
      return selectedBgm.customBuffer;
    }
    const cached = bgmPresetBufferCacheRef.current.get(selectedBgm.presetId);
    if (cached) return cached;
    const rendered = await renderPresetBgmBuffer(selectedBgm.presetId);
    bgmPresetBufferCacheRef.current.set(selectedBgm.presetId, rendered);
    return rendered;
  };

  const handleInstantRemix = async () => {
    if (!lastRawVoice || isMixing || isGenerating) return;
    setErrorMessage(null);
    setIsMixing(true);

    try {
      const bgmBuffer = await resolveBgmBuffer();
      const mixed = await mixVoiceWithBgm({
        voiceBase64: lastRawVoice.audioBase64,
        bgmBuffer,
        settings: bgmSettings,
      });

      const rawPreview = lastRawVoice.textPreview;
      const firstWords = rawPreview.replace(/\s+/g, ' ').slice(0, 36);
      const baseTitle =
        firstWords.length < rawPreview.length ? `${firstWords}...` : firstWords;

      const newClip: GeneratedClip = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: `${baseTitle || 'Voice Mix'} · ${selectedBgm.label}`,
        mode: 'bgm',
        textPreview: rawPreview.slice(0, 140),
        voiceLabel: `${lastRawVoice.voiceName} + ${selectedBgm.label}`,
        style: lastRawVoice.style || 'Voice + BGM Mix',
        model: lastRawVoice.model,
        audioBase64: mixed.audioBase64,
        durationSec: mixed.durationSec,
        byteSize: mixed.byteSize,
        peakDb: mixed.peakDb,
        createdAt: Date.now(),
      };

      setClips((prev) => [newClip, ...prev]);
      setActiveClip(newClip);
      setAutoPlaySignal((s) => s + 1);
      void saveClipToDb(newClip);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to mix BGM with voice.';
      setErrorMessage(msg);
    } finally {
      setIsMixing(false);
    }
  };

  const handleGenerate = async () => {
    if (isGenerating || isMixing) return;
    setErrorMessage(null);

    if ((mode === 'single' || mode === 'bgm') && !text.trim()) {
      setErrorMessage('Enter text in Bengali, English, or any language before generating audio.');
      return;
    }
    if (mode === 'dialogue' && lines.every((l) => !l.text.trim())) {
      setErrorMessage('Add at least one spoken line in the dialogue script.');
      return;
    }
    if (totalCharacters > 4000) {
      setErrorMessage('Script exceeds the 4,000-character limit per generation.');
      return;
    }

    setIsGenerating(true);

    try {
      const endpoint = mode === 'dialogue' ? '/api/tts/dialogue' : '/api/tts/single';
      const payload =
        mode === 'dialogue'
          ? {
              speakers,
              lines: lines.map((l) => ({ speaker: l.speaker, text: l.text })),
            }
          : {
              text: text.trim(),
              voiceName,
              style: styleDirection.trim(),
              expressive: expressiveMode,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        audioBase64?: string;
        model?: string;
        voiceName?: string;
        error?: string;
      };

      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Could not generate speech for this script.');
      }

      const rawPreview =
        mode === 'dialogue'
          ? lines
              .filter((l) => l.text.trim())
              .map((l) => `${l.speaker}: ${l.text.trim()}`)
              .join(' ')
          : text.trim();

      if (mode === 'bgm') {
        const voiceModel = data.model || 'gemini-3.8-flash-lite-tts';
        setLastRawVoice({
          audioBase64: data.audioBase64,
          textPreview: rawPreview,
          voiceName,
          style: styleDirection,
          model: voiceModel,
        });

        const bgmBuffer = await resolveBgmBuffer();
        const mixed = await mixVoiceWithBgm({
          voiceBase64: data.audioBase64,
          bgmBuffer,
          settings: bgmSettings,
        });

        const firstWords = rawPreview.replace(/\s+/g, ' ').slice(0, 36);
        const baseTitle =
          firstWords.length < rawPreview.length ? `${firstWords}...` : firstWords;

        const mixedClip: GeneratedClip = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: `${baseTitle || 'Voice Mix'} · ${selectedBgm.label}`,
          mode: 'bgm',
          textPreview: rawPreview.slice(0, 140),
          voiceLabel: `${voiceName} + ${selectedBgm.label}`,
          style: styleDirection || 'Voice + BGM Mix',
          model: voiceModel,
          audioBase64: mixed.audioBase64,
          durationSec: mixed.durationSec,
          byteSize: mixed.byteSize,
          peakDb: mixed.peakDb,
          createdAt: Date.now(),
        };

        setClips((prev) => [mixedClip, ...prev]);
        setActiveClip(mixedClip);
        setAutoPlaySignal((s) => s + 1);
        void saveClipToDb(mixedClip);
        return;
      }

      const bytes = base64ToUint8Array(data.audioBase64);
      const { durationSec, peakDb } = computeWavMetrics(bytes);

      const firstWords = rawPreview.replace(/\s+/g, ' ').slice(0, 42);
      const title =
        firstWords.length < rawPreview.length ? `${firstWords}...` : firstWords;

      const newClip: GeneratedClip = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: title || 'Voice Recording',
        mode,
        textPreview: rawPreview.slice(0, 140),
        voiceLabel:
          mode === 'single'
            ? voiceName
            : `${speakers[0].name} (${speakers[0].voiceName}) & ${speakers[1].name} (${speakers[1].voiceName})`,
        style: mode === 'single' ? styleDirection : 'Dual-speaker dialogue',
        model: data.model || 'gemini-3.8-flash-lite-tts',
        audioBase64: data.audioBase64,
        durationSec,
        byteSize: bytes.byteLength,
        peakDb,
        createdAt: Date.now(),
      };

      setClips((prev) => [newClip, ...prev]);
      setActiveClip(newClip);
      setAutoPlaySignal((s) => s + 1);
      void saveClipToDb(newClip);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speech synthesis failed.';
      setErrorMessage(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectClip = (clip: GeneratedClip) => {
    setActiveClip(clip);
    setAutoPlaySignal((s) => s + 1);
  };

  const handleRenameClip = (id: string, newTitle: string) => {
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, title: newTitle };
        void saveClipToDb(updated);
        if (activeClip?.id === id) setActiveClip(updated);
        return updated;
      })
    );
  };

  const handleDeleteClip = (id: string) => {
    setClips((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (activeClip?.id === id) {
        setActiveClip(next[0] || null);
      }
      return next;
    });
    void deleteClipFromDb(id);
  };

  const handleNavClick = (target: 'single' | 'dialogue' | 'bgm' | 'presets' | 'library') => {
    setActiveNav(target);
    if (target === 'single') {
      setMode('single');
    } else if (target === 'dialogue') {
      setMode('dialogue');
    } else if (target === 'bgm') {
      setMode('bgm');
    } else if (target === 'presets') {
      presetsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (target === 'library') {
      librarySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleBrandClick = () => {
    const now = Date.now();
    const state = brandClickStateRef.current;
    if (now - state.lastClickAt > 2500) {
      state.count = 1;
    } else {
      state.count += 1;
    }
    state.lastClickAt = now;

    if (state.count >= 5) {
      state.count = 0;
      setAdminModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1400px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={handleBrandClick}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded"
          >
            Text to Voice BD
          </button>

          <nav
            aria-label="Primary studio navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            <button
              type="button"
              onClick={() => handleNavClick('single')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNav === 'single'
                  ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Single Voice
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('dialogue')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNav === 'dialogue'
                  ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Dialogue
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('bgm')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNav === 'bgm'
                  ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Voice + BGM
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('presets')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNav === 'presets'
                  ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Quick Presets
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('library')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeNav === 'library'
                  ? 'border-blue-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Takes Library
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || isMixing}
              className="h-10 px-5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {isGenerating || isMixing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{mode === 'bgm' ? 'Mixing Audio...' : 'Synthesizing...'}</span>
                </>
              ) : (
                <>
                  <AudioLines className="w-4 h-4" />
                  <span>{mode === 'bgm' ? 'Generate + Mix BGM' : 'Generate Voice'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto px-6 py-7">
        {/* Studio Workspace Toolbar */}
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6 mb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Voice Synthesis Workstation
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Produce 24 kHz studio narration and two-speaker dialogue in Bengali, English, and global languages.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <div
              className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg"
              role="tablist"
              aria-label="Synthesis mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'single'}
                onClick={() => {
                  setMode('single');
                  setActiveNav('single');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'single'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Single Speaker
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'dialogue'}
                onClick={() => {
                  setMode('dialogue');
                  setActiveNav('dialogue');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'dialogue'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Dual-Speaker
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'bgm'}
                onClick={() => {
                  setMode('bgm');
                  setActiveNav('bgm');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'bgm'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Voice + BGM
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.srt,text/plain"
              onChange={handleImportScript}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Script</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Switch to light studio theme' : 'Switch to dark studio theme'}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary Script & Waveform Column (8 cols) */}
          <div className="lg:col-span-8 space-y-6">
            {/* Master Waveform Transport Deck */}
            <WaveformPlayer
              clip={activeClip}
              isGenerating={isGenerating}
              autoPlaySignal={autoPlaySignal}
              isDark={isDark}
            />

            {/* Error Banner */}
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-800 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Script Editor Area */}
            {mode === 'single' || mode === 'bgm' ? (
              <div className="space-y-6">
                <section
                  aria-label="Script editor"
                  className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {mode === 'bgm' ? 'Voiceover Script for BGM Mix' : 'Script Editor'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpressiveMode((v) => !v)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          expressiveMode
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          Expressive Cues: {expressiveMode ? 'On' : 'Off'}
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {wordCount} words
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        ~{formatTimecode(estimatedSeconds)} est.
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          totalCharacters > 3800 ? 'text-amber-600 dark:text-amber-400' : ''
                        }`}
                      >
                        {totalCharacters.toLocaleString()} / 4,000
                      </span>
                      {text.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setText('')}
                          className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Eraser className="w-3.5 h-3.5" />
                          <span>Clear</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {expressiveMode && (
                    <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                        Insert vocal cue:
                      </span>
                      {EXPRESSIVE_CUES.map((cue) => (
                        <button
                          key={cue.token}
                          type="button"
                          onClick={() => handleInsertTag(cue.token)}
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {cue.token}
                        </button>
                      ))}
                    </div>
                  )}

                  <textarea
                    ref={textareaRef}
                    rows={mode === 'bgm' ? 6 : 8}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void handleGenerate();
                      }
                    }}
                    placeholder="আপনার বাংলা বা ইংরেজি টেক্সট এখানে লিখুন অথবা পেস্ট করুন..."
                    className={`w-full p-5 bg-white dark:bg-slate-900 text-base leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 resize-y focus:outline-none ${
                      mode === 'bgm' ? 'min-h-[160px]' : 'min-h-[220px]'
                    }`}
                  />

                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Press Ctrl + Enter (or Cmd + Enter) to {mode === 'bgm' ? 'synthesize and mix with BGM' : 'synthesize audio'}
                    </span>

                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={isGenerating || isMixing || !text.trim()}
                      className="h-10 px-5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isGenerating || isMixing ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{mode === 'bgm' ? 'Mixing Voice + BGM...' : 'Synthesizing...'}</span>
                        </>
                      ) : (
                        <>
                          <AudioLines className="w-4 h-4" />
                          <span>{mode === 'bgm' ? 'Generate Voice + BGM' : 'Synthesize Voice'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </section>

                {mode === 'bgm' && (
                  <BgmStudioPanel
                    selectedBgm={selectedBgm}
                    onSelectBgm={setSelectedBgm}
                    settings={bgmSettings}
                    onChangeSettings={setBgmSettings}
                    canInstantRemix={Boolean(lastRawVoice)}
                    isMixing={isMixing}
                    onInstantRemix={handleInstantRemix}
                  />
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <DialogueEditor
                  speakers={speakers}
                  lines={lines}
                  onChangeSpeaker={(idx, updated) => {
                    setSpeakers((prev) =>
                      idx === 0 ? [updated, prev[1]] : [prev[0], updated]
                    );
                  }}
                  onChangeLines={setLines}
                />

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>{wordCount} words</span>
                    <span aria-hidden="true">·</span>
                    <span>~{formatTimecode(estimatedSeconds)} est.</span>
                    <span aria-hidden="true">·</span>
                    <span>{totalCharacters.toLocaleString()} / 4,000 chars</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={isGenerating}
                    className="h-10 px-5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Synthesizing Dialogue...</span>
                      </>
                    ) : (
                      <>
                        <AudioLines className="w-4 h-4" />
                        <span>Synthesize Dialogue</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Quick Presets Section */}
            <section
              ref={presetsSectionRef}
              aria-label="Quick start script presets"
              className="pt-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Studio Templates
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Load Bengali or English scripts into the editor
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {SCRIPT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-500 dark:hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-blue-950/30 transition-colors cursor-pointer flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {preset.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                        <span>{preset.languageLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {preset.mode === 'single' ? preset.voiceName : '2 Speakers'}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Right Studio Inspector & Clips Rail (4 cols) */}
          <aside className="lg:col-span-4 space-y-6">
            {(mode === 'single' || mode === 'bgm') && (
              <div className="space-y-5">
                <VoiceSelector
                  selectedVoice={voiceName}
                  onSelectVoice={setVoiceName}
                />

                <div className="space-y-2.5">
                  <label
                    htmlFor="style-direction-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Tone & Delivery Direction
                  </label>

                  <div className="flex flex-wrap gap-1.5">
                    {STYLE_PRESETS.map((preset) => {
                      const active = styleDirection === preset.direction;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setStyleDirection(preset.direction)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    id="style-direction-input"
                    type="text"
                    value={styleDirection}
                    onChange={(e) => setStyleDirection(e.target.value)}
                    placeholder="Describe tone, pacing, or accent..."
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            )}

            <div ref={librarySectionRef}>
              <ClipLibrary
                clips={clips}
                activeClipId={activeClip?.id || null}
                onSelectClip={handleSelectClip}
                onRenameClip={handleRenameClip}
                onDeleteClip={handleDeleteClip}
              />
            </div>
          </aside>
        </div>
      </main>

      <AdminModal
        isOpen={adminModalOpen}
        token={adminToken}
        adminUsername={adminUsername}
        onAuthenticated={(token, username) => {
          setAdminToken(token);
          setAdminUsername(username);
        }}
        onLogout={() => {
          setAdminToken(null);
          setAdminUsername(null);
        }}
        onClose={() => setAdminModalOpen(false)}
      />
    </div>
  );
}
