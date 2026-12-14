import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GeneratedClip } from '../types/tts';
import {
  base64ToUint8Array,
  base64ToWavUrl,
  formatBytes,
  formatTimecode,
} from '../utils/audioStorage';

interface WaveformPlayerProps {
  clip: GeneratedClip | null;
  isGenerating: boolean;
  autoPlaySignal: number;
  isDark: boolean;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5];
const BAR_COUNT = 96;

function extractWaveformPeaks(wavBytes: Uint8Array, barCount: number): number[] {
  const dataOffset = 44;
  if (wavBytes.byteLength <= dataOffset + 2) {
    return new Array(barCount).fill(0.14);
  }
  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  const totalSamples = Math.floor((wavBytes.byteLength - dataOffset) / 2);
  const samplesPerBar = Math.max(1, Math.floor(totalSamples / barCount));
  const peaks: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const startSample = i * samplesPerBar;
    const endSample = Math.min(totalSamples, startSample + samplesPerBar);
    let maxVal = 0;
    const step = Math.max(1, Math.floor((endSample - startSample) / 32));
    for (let s = startSample; s < endSample; s += step) {
      const offset = dataOffset + s * 2;
      if (offset + 1 < wavBytes.byteLength) {
        const sample = Math.abs(view.getInt16(offset, true)) / 32768;
        if (sample > maxVal) maxVal = sample;
      }
    }
    peaks.push(Math.max(0.08, Math.min(1, maxVal)));
  }

  return peaks;
}

export function WaveformPlayer({
  clip,
  isGenerating,
  autoPlaySignal,
  isDark,
}: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  const audioAsset = useMemo(() => {
    if (!clip) return null;
    const { url, byteSize, estimatedDurationSec, peakDb } = base64ToWavUrl(clip.audioBase64);
    const bytes = base64ToUint8Array(clip.audioBase64);
    const peaks = extractWaveformPeaks(bytes, BAR_COUNT);
    return { url, byteSize, estimatedDurationSec, peakDb, peaks };
  }, [clip]);

  useEffect(() => {
    return () => {
      if (audioAsset?.url) {
        URL.revokeObjectURL(audioAsset.url);
      }
    };
  }, [audioAsset]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioAsset) return;

    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(clip?.durationSec || audioAsset.estimatedDurationSec);
    audio.src = audioAsset.url;
    audio.playbackRate = playbackRate;
    audio.muted = isMuted;
    audio.loop = isLooping;

    if (autoPlaySignal > 0) {
      const playPromise = audio.play();
      if (playPromise) {
        playPromise
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    }
  }, [audioAsset, autoPlaySignal, clip?.durationSec]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isLooping;
    }
  }, [isLooping]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const peaks = audioAsset?.peaks || new Array(BAR_COUNT).fill(0.14);
    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const gap = 2.5;
    const barWidth = Math.max(2, (width - gap * (peaks.length - 1)) / peaks.length);

    peaks.forEach((peak, idx) => {
      const x = idx * (barWidth + gap);
      const barRatio = idx / peaks.length;
      const barHeight = Math.max(4, peak * (height - 10));
      const y = (height - barHeight) / 2;

      if (!audioAsset) {
        ctx.fillStyle = isDark ? '#1E293B' : '#E2E8F0';
      } else if (barRatio <= progress) {
        ctx.fillStyle = isDark ? '#3B82F6' : '#2563EB';
      } else if (hoverRatio !== null && barRatio <= hoverRatio && barRatio > progress) {
        ctx.fillStyle = isDark ? '#475569' : '#94A3B8';
      } else {
        ctx.fillStyle = isDark ? '#334155' : '#CBD5E1';
      }

      const radius = Math.min(2, barWidth / 2);
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, radius);
      ctx.fill();
    });

    // Subtle playhead hairline
    if (audioAsset && duration > 0) {
      const playheadX = Math.max(1, Math.min(width - 1, progress * width));
      ctx.fillStyle = isDark ? '#93C5FD' : '#1D4ED8';
      ctx.fillRect(playheadX - 0.75, 2, 1.5, height - 4);
    }

    // Hover scrubber hairline
    if (audioAsset && hoverRatio !== null) {
      const hoverX = Math.max(1, Math.min(width - 1, hoverRatio * width));
      ctx.fillStyle = isDark ? 'rgba(248, 250, 252, 0.35)' : 'rgba(15, 23, 42, 0.25)';
      ctx.fillRect(hoverX - 0.5, 0, 1, height);
    }
  }, [audioAsset, currentTime, duration, hoverRatio, isDark]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !audioAsset) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const skipBy = (deltaSec: number) => {
    const audio = audioRef.current;
    if (!audio || !audioAsset || duration <= 0) return;
    const nextTime = Math.max(0, Math.min(duration, audio.currentTime + deltaSec));
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleWaveformClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const audio = audioRef.current;
    const canvas = canvasRef.current;
    if (!audio || !canvas || !audioAsset || duration <= 0) return;

    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = ratio * duration;
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handleWaveformMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !audioAsset || duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverRatio(ratio);
  };

  const handleDownload = () => {
    if (!clip || !audioAsset) return;
    const safeTitle =
      clip.title
        .toLowerCase()
        .replace(/[^a-z0-9\u0980-\u09FF]+/gi, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'text-to-voice-bd';
    const link = document.createElement('a');
    link.href = audioAsset.url;
    link.download = `${safeTitle}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const effectivePeakDb = clip?.peakDb ?? audioAsset?.peakDb;

  return (
    <section
      aria-label="Master audio output monitor"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onEnded={() => {
          if (!isLooping) setIsPlaying(false);
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {isGenerating
              ? 'Synthesizing studio audio...'
              : clip
                ? clip.title
                : 'Master Audio Monitor'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {isGenerating ? (
              'Rendering 24 kHz 16-bit mono WAV master'
            ) : clip ? (
              <span className="inline-flex items-center gap-1.5 flex-wrap">
                <span>{clip.voiceLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">24 kHz WAV</span>
                {typeof effectivePeakDb === 'number' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Peak {effectivePeakDb.toFixed(1)} dBFS
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatBytes(clip.byteSize)}</span>
              </span>
            ) : (
              'Synthesize a script or select a recording from the library to monitor waveform and export'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div
            className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5"
            role="group"
            aria-label="Playback speed"
          >
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`px-2 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  playbackRate === rate
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {rate}×
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsLooping((l) => !l)}
            disabled={!clip}
            aria-label={isLooping ? 'Disable loop' : 'Enable loop'}
            aria-pressed={isLooping}
            title="Loop playback"
            className={`h-9 w-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
              isLooping
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Repeat className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            disabled={!clip}
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!clip || isGenerating}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export WAV</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => skipBy(-5)}
            disabled={!clip || isGenerating}
            aria-label="Rewind 5 seconds"
            title="-5s"
            className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            disabled={!clip || isGenerating}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="h-11 w-11 shrink-0 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => skipBy(5)}
            disabled={!clip || isGenerating}
            aria-label="Forward 5 seconds"
            title="+5s"
            className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 min-w-0 relative">
          {isGenerating ? (
            <div className="h-14 flex items-center gap-1 px-1" aria-hidden="true">
              {Array.from({ length: 48 }).map((_, i) => (
                <div
                  key={i}
                  className="flex-1 bg-slate-200 dark:bg-slate-800 rounded-full animate-pulse"
                  style={{ height: `${22 + ((i * 19) % 58)}%` }}
                />
              ))}
            </div>
          ) : (
            <>
              <canvas
                ref={canvasRef}
                onClick={handleWaveformClick}
                onMouseMove={handleWaveformMove}
                onMouseLeave={() => setHoverRatio(null)}
                aria-label="Audio waveform scrubber"
                className={`w-full h-14 block ${clip ? 'cursor-pointer' : 'cursor-default'}`}
              />
              {clip && hoverRatio !== null && duration > 0 && (
                <div
                  className="pointer-events-none absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-mono text-[10px] tabular-nums shadow-xs"
                  style={{ left: `${Math.max(4, Math.min(96, hoverRatio * 100))}%` }}
                >
                  {formatTimecode(hoverRatio * duration)}
                </div>
              )}
            </>
          )}
        </div>

        <div className="shrink-0 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
          <span>{formatTimecode(currentTime)}</span>
          <span className="text-slate-400 dark:text-slate-600 mx-1">/</span>
          <span>{formatTimecode(duration)}</span>
        </div>
      </div>
    </section>
  );
}
