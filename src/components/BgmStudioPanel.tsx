import { useEffect, useRef, useState } from 'react';
import { Loader2, Music2, RefreshCw, Square, Upload, Volume2 } from 'lucide-react';
import { BGM_TRACK_PRESETS } from '../data/bgmTracks';
import type { BgmMixSettings } from '../types/tts';
import {
  audioBufferToWavBase64,
  decodeAudioFileToBuffer,
  renderPresetBgmBuffer,
} from '../utils/audioMixer';
import { base64ToWavUrl, formatTimecode } from '../utils/audioStorage';

export interface SelectedBgmSource {
  kind: 'preset' | 'upload';
  presetId: string;
  label: string;
  customFileName?: string;
  customBuffer?: AudioBuffer;
}

interface BgmStudioPanelProps {
  selectedBgm: SelectedBgmSource;
  onSelectBgm: (source: SelectedBgmSource) => void;
  settings: BgmMixSettings;
  onChangeSettings: (next: BgmMixSettings) => void;
  canInstantRemix: boolean;
  isMixing: boolean;
  onInstantRemix: () => void;
}

export function BgmStudioPanel({
  selectedBgm,
  onSelectBgm,
  settings,
  onChangeSettings,
  canInstantRemix,
  isMixing,
  onInstantRemix,
}: BgmStudioPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const presetBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [bgmError, setBgmError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewingId(null);
  };

  const playBufferPreview = async (id: string, buffer: AudioBuffer) => {
    stopPreview();
    const { audioBase64 } = audioBufferToWavBase64(buffer);
    const { url } = base64ToWavUrl(audioBase64);
    previewUrlRef.current = url;
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
      previewAudioRef.current.onended = () => setPreviewingId(null);
    }
    previewAudioRef.current.src = url;
    previewAudioRef.current.volume = 0.7;
    setPreviewingId(id);
    await previewAudioRef.current.play();
  };

  const handlePreviewPreset = async (presetId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setBgmError(null);
    if (previewingId === presetId) {
      stopPreview();
      return;
    }
    setLoadingId(presetId);
    try {
      let buffer = presetBufferCacheRef.current.get(presetId);
      if (!buffer) {
        buffer = await renderPresetBgmBuffer(presetId);
        presetBufferCacheRef.current.set(presetId, buffer);
      }
      await playBufferPreview(presetId, buffer);
    } catch {
      setBgmError('Could not preview this BGM track.');
    } finally {
      setLoadingId(null);
    }
  };

  const handlePreviewCustom = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!selectedBgm.customBuffer) return;
    if (previewingId === '__custom__') {
      stopPreview();
      return;
    }
    try {
      await playBufferPreview('__custom__', selectedBgm.customBuffer);
    } catch {
      setBgmError('Could not preview uploaded audio file.');
    }
  };

  const handleUploadBgm = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBgmError(null);
    setLoadingId('__upload__');

    try {
      const buffer = await decodeAudioFileToBuffer(file);
      onSelectBgm({
        kind: 'upload',
        presetId: selectedBgm.presetId,
        label: file.name.replace(/\.[^.]+$/, ''),
        customFileName: file.name,
        customBuffer: buffer,
      });
    } catch {
      setBgmError('Unsupported audio format. Please upload an MP3, WAV, M4A, or OGG file.');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <section
      aria-label="Background music mixer settings"
      className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Music2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Background Music (BGM) Mixer
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
            onChange={handleUploadBgm}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loadingId === '__upload__'}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loadingId === '__upload__' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>Upload BGM</span>
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5">
        {bgmError && (
          <p className="text-xs text-red-600 dark:text-red-400">{bgmError}</p>
        )}

        {/* Uploaded Custom BGM Card when active or present */}
        {selectedBgm.customBuffer && (
          <div
            onClick={() =>
              onSelectBgm({
                ...selectedBgm,
                kind: 'upload',
              })
            }
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectBgm({ ...selectedBgm, kind: 'upload' });
              }
            }}
            className={`px-3.5 py-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
              selectedBgm.kind === 'upload'
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                Custom Track: {selectedBgm.customFileName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                {formatTimecode(selectedBgm.customBuffer.duration)} · Auto-looped to match voice
              </div>
            </div>

            <button
              type="button"
              onClick={handlePreviewCustom}
              className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                previewingId === '__custom__'
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {previewingId === '__custom__' ? (
                <Square className="w-3 h-3 fill-current" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>{previewingId === '__custom__' ? 'Stop' : 'Preview'}</span>
            </button>
          </div>
        )}

        {/* Built-in Studio BGM Presets */}
        <div>
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            Built-in Studio Beds
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {BGM_TRACK_PRESETS.map((preset) => {
              const isSelected =
                selectedBgm.kind === 'preset' && selectedBgm.presetId === preset.id;
              const isPreviewing = previewingId === preset.id;
              const isLoading = loadingId === preset.id;

              return (
                <div
                  key={preset.id}
                  onClick={() =>
                    onSelectBgm({
                      ...selectedBgm,
                      kind: 'preset',
                      presetId: preset.id,
                      label: preset.name,
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectBgm({
                        ...selectedBgm,
                        kind: 'preset',
                        presetId: preset.id,
                        label: preset.name,
                      });
                    }
                  }}
                  className={`p-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2.5 ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-semibold truncate ${
                        isSelected
                          ? 'text-blue-700 dark:text-blue-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {preset.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {preset.mood}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handlePreviewPreset(preset.id, e)}
                    aria-label={isPreviewing ? `Stop ${preset.name}` : `Preview ${preset.name}`}
                    className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                      isPreviewing
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : isPreviewing ? (
                      <Square className="w-2.5 h-2.5 fill-current" />
                    ) : (
                      <Volume2 className="w-3 h-3" />
                    )}
                    <span>{isPreviewing ? 'Stop' : 'Play'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Mix Level, Padding, and Auto-Ducking */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                BGM Volume
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {Math.round(settings.bgmVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={80}
              step={1}
              value={Math.round(settings.bgmVolume * 100)}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  bgmVolume: Number(e.target.value) / 100,
                })
              }
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="bgm-intro-select"
                className="block text-xs text-slate-700 dark:text-slate-300 font-medium mb-1"
              >
                Intro Lead
              </label>
              <select
                id="bgm-intro-select"
                value={settings.introSec}
                onChange={(e) =>
                  onChangeSettings({ ...settings, introSec: Number(e.target.value) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                <option value={0}>0s</option>
                <option value={1}>1s</option>
                <option value={2}>2s</option>
                <option value={3}>3s</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="bgm-outro-select"
                className="block text-xs text-slate-700 dark:text-slate-300 font-medium mb-1"
              >
                Outro Fade
              </label>
              <select
                id="bgm-outro-select"
                value={settings.outroSec}
                onChange={(e) =>
                  onChangeSettings({ ...settings, outroSec: Number(e.target.value) })
                }
                className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                <option value={1}>1s</option>
                <option value={2}>2s</option>
                <option value={3}>3s</option>
                <option value={4}>4s</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between md:justify-end gap-3">
            <button
              type="button"
              onClick={() =>
                onChangeSettings({ ...settings, autoDuck: !settings.autoDuck })
              }
              aria-pressed={settings.autoDuck}
              className={`h-8 px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                settings.autoDuck
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              Auto-Duck: {settings.autoDuck ? 'On' : 'Off'}
            </button>

            {canInstantRemix && (
              <button
                type="button"
                onClick={onInstantRemix}
                disabled={isMixing}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isMixing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Re-Mix</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
