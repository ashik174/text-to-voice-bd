import { Plus, Trash2 } from 'lucide-react';
import { EXPRESSIVE_CUES, VOICE_PROFILES } from '../data/voices';
import type { DialogueLine, DialogueSpeaker, VoiceId } from '../types/tts';

interface DialogueEditorProps {
  speakers: [DialogueSpeaker, DialogueSpeaker];
  lines: DialogueLine[];
  onChangeSpeaker: (index: 0 | 1, updated: DialogueSpeaker) => void;
  onChangeLines: (lines: DialogueLine[]) => void;
}

export function DialogueEditor({
  speakers,
  lines,
  onChangeSpeaker,
  onChangeLines,
}: DialogueEditorProps) {
  const handleAddLine = () => {
    const lastLine = lines[lines.length - 1];
    const nextSpeaker =
      lastLine && lastLine.speaker === speakers[0].name
        ? speakers[1].name
        : speakers[0].name;

    onChangeLines([
      ...lines,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        speaker: nextSpeaker,
        text: '',
      },
    ]);
  };

  const handleUpdateLine = (id: string, patch: Partial<DialogueLine>) => {
    onChangeLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleRemoveLine = (id: string) => {
    if (lines.length <= 1) return;
    onChangeLines(lines.filter((l) => l.id !== id));
  };

  const handleInsertCue = (id: string, token: string) => {
    const target = lines.find((l) => l.id === id);
    if (!target) return;
    const spacer = target.text && !target.text.endsWith(' ') ? ' ' : '';
    handleUpdateLine(id, { text: `${target.text}${spacer}${token} ` });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {([0, 1] as const).map((idx) => {
          const sp = speakers[idx];
          return (
            <div
              key={idx}
              className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Speaker {idx + 1}
                </span>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {sp.voiceName}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Name
                  </label>
                  <input
                    type="text"
                    value={sp.name}
                    maxLength={24}
                    onChange={(e) => {
                      const prevName = sp.name;
                      const nextName = e.target.value;
                      onChangeSpeaker(idx, { ...sp, name: nextName });
                      if (prevName !== nextName) {
                        onChangeLines(
                          lines.map((l) =>
                            l.speaker === prevName ? { ...l, speaker: nextName } : l
                          )
                        );
                      }
                    }}
                    placeholder={`Speaker ${idx + 1}`}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Voice
                  </label>
                  <select
                    value={sp.voiceName}
                    onChange={(e) =>
                      onChangeSpeaker(idx, {
                        ...sp,
                        voiceName: e.target.value as VoiceId,
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950 focus:outline-none focus:border-blue-600 cursor-pointer"
                  >
                    {VOICE_PROFILES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.register})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Delivery style
                </label>
                <input
                  type="text"
                  value={sp.style}
                  onChange={(e) => onChangeSpeaker(idx, { ...sp, style: e.target.value })}
                  placeholder="e.g. Warm, curious host"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
        {lines.map((line, index) => (
          <div key={line.id} className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums w-5">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
                  {speakers.map((sp, spIdx) => {
                    const active = line.speaker === sp.name;
                    return (
                      <button
                        key={spIdx}
                        type="button"
                        onClick={() => handleUpdateLine(line.id, { speaker: sp.name })}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {sp.name || `Speaker ${spIdx + 1}`}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {EXPRESSIVE_CUES.map((cue) => (
                  <button
                    key={cue.token}
                    type="button"
                    onClick={() => handleInsertCue(line.id, cue.token)}
                    className="px-2 py-1 text-xs font-mono text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title={`Insert ${cue.token}`}
                  >
                    {cue.token}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleRemoveLine(line.id)}
                  disabled={lines.length <= 1}
                  aria-label="Delete dialogue line"
                  className="ml-1 h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <textarea
              rows={2}
              value={line.text}
              onChange={(e) => handleUpdateLine(line.id, { text: e.target.value })}
              placeholder="Write dialogue line in Bengali, English, or any language..."
              className="w-full resize-y rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
            />
          </div>
        ))}

        <div className="p-3 bg-slate-50/70 dark:bg-slate-900/80 rounded-b-xl">
          <button
            type="button"
            onClick={handleAddLine}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Dialogue Line</span>
          </button>
        </div>
      </div>
    </div>
  );
}
