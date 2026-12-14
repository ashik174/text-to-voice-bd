import { useMemo, useState } from 'react';
import { Check, Download, Pencil, Play, Search, Trash2, Volume2, X } from 'lucide-react';
import type { GeneratedClip, StudioMode } from '../types/tts';
import { base64ToWavUrl, formatTimecode } from '../utils/audioStorage';

interface ClipLibraryProps {
  clips: GeneratedClip[];
  activeClipId: string | null;
  onSelectClip: (clip: GeneratedClip) => void;
  onRenameClip: (id: string, newTitle: string) => void;
  onDeleteClip: (id: string) => void;
}

type FilterTab = 'all' | StudioMode;

export function ClipLibrary({
  clips,
  activeClipId,
  onSelectClip,
  onRenameClip,
  onDeleteClip,
}: ClipLibraryProps) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterTab>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const filteredClips = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clips.filter((c) => {
      if (filterMode !== 'all' && c.mode !== filterMode) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.textPreview.toLowerCase().includes(q) ||
        c.voiceLabel.toLowerCase().includes(q)
      );
    });
  }, [clips, query, filterMode]);

  const handleQuickDownload = (clip: GeneratedClip, e: React.MouseEvent) => {
    e.stopPropagation();
    const { url } = base64ToWavUrl(clip.audioBase64);
    const safeName =
      clip.title
        .toLowerCase()
        .replace(/[^a-z0-9\u0980-\u09FF]+/gi, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'text-to-voice-bd';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const startRename = (clip: GeneratedClip, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(clip.id);
    setDraftTitle(clip.title);
  };

  const commitRename = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameClip(id, trimmed);
    }
    setEditingId(null);
  };

  const cancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(null);
  };

  return (
    <section aria-label="Generated audio library" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Takes & Library
        </h3>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {clips.length} saved
        </span>
      </div>

      {clips.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
            {(['all', 'single', 'dialogue', 'bgm'] as const).map((tab) => {
              const active = filterMode === tab;
              const label =
                tab === 'all'
                  ? 'All'
                  : tab === 'single'
                    ? 'Single'
                    : tab === 'dialogue'
                      ? 'Dialogue'
                      : 'BGM Mix';
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterMode(tab)}
                  className={`flex-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search takes by title, text, or voice..."
              aria-label="Search saved audio clips"
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      )}

      {clips.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-6 text-center">
          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 mx-auto flex items-center justify-center mb-2.5">
            <Volume2 className="w-4 h-4" />
          </div>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No takes recorded yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Every synthesized track is archived locally for instant waveform playback, renaming, and WAV export.
          </p>
        </div>
      ) : filteredClips.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 text-center">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No clips match the current filter.
          </p>
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {filteredClips.map((clip) => {
            const isActive = clip.id === activeClipId;
            const isEditing = editingId === clip.id;

            return (
              <div
                key={clip.id}
                onClick={() => {
                  if (!isEditing) onSelectClip(clip);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectClip(clip);
                  }
                }}
                className={`px-3.5 py-3 transition-colors cursor-pointer flex items-start justify-between gap-2.5 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-blue-50/70 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span
                    className={`mt-0.5 h-7 w-7 rounded-md shrink-0 inline-flex items-center justify-center ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 ml-0.5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div
                        className="flex items-center gap-1 mb-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          autoFocus
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(clip.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="w-full h-7 px-2 rounded border border-blue-500 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={(e) => commitRename(clip.id, e)}
                          aria-label="Save clip title"
                          className="h-7 w-7 inline-flex items-center justify-center rounded bg-blue-600 text-white shrink-0 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelRename}
                          aria-label="Cancel rename"
                          className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 shrink-0 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {clip.title}
                      </p>
                    )}

                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {clip.textPreview}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      <span className="truncate">{clip.voiceLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatTimecode(clip.durationSec)}
                      </span>
                    </div>
                  </div>
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => startRename(clip, e)}
                      aria-label={`Rename ${clip.title}`}
                      className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleQuickDownload(clip, e)}
                      aria-label={`Download ${clip.title}`}
                      className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteClip(clip.id);
                      }}
                      aria-label={`Delete ${clip.title}`}
                      className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
