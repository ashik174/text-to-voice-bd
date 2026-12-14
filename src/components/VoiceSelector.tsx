import { useEffect, useRef, useState } from 'react';
import { Loader2, Square, Volume2 } from 'lucide-react';
import { VOICE_PROFILES } from '../data/voices';
import type { VoiceId } from '../types/tts';
import {
  base64ToWavUrl,
  loadVoiceSampleFromDb,
  saveVoiceSampleToDb,
} from '../utils/audioStorage';

interface VoiceSelectorProps {
  selectedVoice: VoiceId;
  onSelectVoice: (voice: VoiceId) => void;
  label?: string;
}

export function VoiceSelector({
  selectedVoice,
  onSelectVoice,
  label = 'Voice Profile',
}: VoiceSelectorProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const [auditioningVoice, setAuditioningVoice] = useState<VoiceId | null>(null);
  const [loadingVoice, setLoadingVoice] = useState<VoiceId | null>(null);
  const [auditionError, setAuditionError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
    };
  }, []);

  const stopCurrentAudition = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setAuditioningVoice(null);
  };

  const handleAudition = async (
    voiceId: VoiceId,
    sampleLine: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    setAuditionError(null);

    if (auditioningVoice === voiceId) {
      stopCurrentAudition();
      return;
    }

    stopCurrentAudition();
    setLoadingVoice(voiceId);

    try {
      let audioBase64 = await loadVoiceSampleFromDb(voiceId);
      if (!audioBase64) {
        const res = await fetch('/api/tts/single', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: sampleLine,
            voiceName: voiceId,
            style: 'Clear, natural Bengali studio voice sample',
            expressive: false,
          }),
        });
        const data = (await res.json()) as { audioBase64?: string; error?: string };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Could not audition voice.');
        }
        audioBase64 = data.audioBase64;
        void saveVoiceSampleToDb(voiceId, audioBase64);
      }

      const { url } = base64ToWavUrl(audioBase64);
      activeUrlRef.current = url;

      if (!audioRef.current) {
        audioRef.current = new Audio();
        audioRef.current.onended = () => {
          setAuditioningVoice(null);
        };
      }
      audioRef.current.src = url;
      setAuditioningVoice(voiceId);
      await audioRef.current.play();
    } catch (err) {
      setAuditioningVoice(null);
      setAuditionError(err instanceof Error ? err.message : 'Audition failed.');
    } finally {
      setLoadingVoice(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
        </span>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
          {selectedVoice}
        </span>
      </div>

      {auditionError && (
        <p className="text-xs text-red-600 dark:text-red-400 mb-2">{auditionError}</p>
      )}

      <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {VOICE_PROFILES.map((voice) => {
          const isSelected = voice.id === selectedVoice;
          const isPlayingThis = auditioningVoice === voice.id;
          const isLoadingThis = loadingVoice === voice.id;

          return (
            <div
              key={voice.id}
              onClick={() => onSelectVoice(voice.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectVoice(voice.id);
                }
              }}
              className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 ${
                isSelected
                  ? 'bg-blue-50/70 dark:bg-blue-950/40'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm">
                  <span
                    className={`font-semibold ${
                      isSelected
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {voice.name}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {voice.register}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {voice.character}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => handleAudition(voice.id, voice.sampleLine, e)}
                  aria-label={isPlayingThis ? `Stop ${voice.name} sample` : `Audition ${voice.name}`}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isPlayingThis
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {isLoadingThis ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isPlayingThis ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isPlayingThis ? 'Stop' : 'Sample'}</span>
                </button>

                <span
                  className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                    isSelected
                      ? 'border-blue-600 bg-blue-600'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                  }`}
                  aria-hidden="true"
                >
                  {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
