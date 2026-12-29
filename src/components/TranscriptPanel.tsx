import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Languages,
  Copy,
  Check,
  Edit3,
  Trash2,
  Plus,
  Loader2,
  Users,
  Sparkles,
  StopCircle,
  Download,
} from 'lucide-react';
import { AppSettings, Recording, TranscriptSegment } from '../types';
import { formatDuration, WHISPER_LANGUAGES } from '../utils/format';

interface TranscriptPanelProps {
  recording: Recording;
  settings: AppSettings;
  currentTime: number;
  isTranscribing: boolean;
  progressMessage?: string;
  progressPercent?: number;
  onSeek: (time: number) => void;
  onStartTranscribe: (language: string, task: 'transcribe' | 'translate') => void;
  onCancelTranscribe: () => void;
  onUpdateTranscript: (segments: TranscriptSegment[], speakers: Record<string, string>) => void;
  onQuickExport: (fmt: 'txt' | 'srt' | 'vtt' | 'docx' | 'pdf') => void;
}

const SPEAKER_COLORS = ['text-indigo-300', 'text-cyan-300', 'text-emerald-300', 'text-amber-300', 'text-pink-300'];

export const TranscriptPanel: React.FC<TranscriptPanelProps> = ({
  recording,
  settings,
  currentTime,
  isTranscribing,
  progressMessage,
  progressPercent,
  onSeek,
  onStartTranscribe,
  onCancelTranscribe,
  onUpdateTranscript,
  onQuickExport,
}) => {
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState(recording.language || settings.defaultLanguage || 'auto');
  const [task, setTask] = useState<'transcribe' | 'translate'>('transcribe');
  const [autoScroll, setAutoScroll] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [showSpeakerEditor, setShowSpeakerEditor] = useState(false);
  const [copied, setCopied] = useState(false);
  const activeRef = useRef<HTMLDivElement | null>(null);

  const activeSeg = recording.transcript.find((s) => currentTime >= s.start && currentTime <= Math.max(s.end, s.start + 1));

  useEffect(() => {
    if (autoScroll && activeRef.current && !editingId) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeSeg?.id, autoScroll, editingId]);

  const filteredSegments = recording.transcript.filter(
    (s) => !search.trim() || s.text.toLowerCase().includes(search.toLowerCase()) || (recording.speakers[s.speaker] || s.speaker).toLowerCase().includes(search.toLowerCase())
  );

  const speakerKeys = Object.keys(recording.speakers || { speaker_1: 'Speaker 1' });
  const getSpeakerColor = (key: string) => {
    const idx = speakerKeys.indexOf(key);
    return SPEAKER_COLORS[(idx >= 0 ? idx : 0) % SPEAKER_COLORS.length];
  };

  const handleCopyAll = () => {
    const text = recording.transcript
      .map((s) => `[${formatDuration(s.start)}] ${recording.speakers[s.speaker] || s.speaker}: ${s.text}`)
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveEdit = (id: string) => {
    const next = recording.transcript.map((s) => (s.id === id ? { ...s, text: editDraft.trim() || s.text } : s));
    onUpdateTranscript(next, recording.speakers);
    setEditingId(null);
  };

  const handleCycleSpeaker = (seg: TranscriptSegment) => {
    const keys = speakerKeys.length ? speakerKeys : ['speaker_1'];
    const idx = keys.indexOf(seg.speaker);
    const nextKey = keys[(idx + 1) % keys.length];
    const next = recording.transcript.map((s) => (s.id === seg.id ? { ...s, speaker: nextKey } : s));
    onUpdateTranscript(next, recording.speakers);
  };

  const handleDeleteSegment = (id: string) => {
    onUpdateTranscript(recording.transcript.filter((s) => s.id !== id), recording.speakers);
  };

  const handleAddSpeaker = () => {
    const nextNum = speakerKeys.length + 1;
    const key = `speaker_${Date.now().toString(36)}`;
    onUpdateTranscript(recording.transcript, { ...recording.speakers, [key]: `Speaker ${nextNum}` });
  };

  const handleRenameSpeaker = (key: string, label: string) => {
    onUpdateTranscript(recording.transcript, { ...recording.speakers, [key]: label });
  };

  const handleAddManualLine = () => {
    const newSeg: TranscriptSegment = {
      id: `seg-${Date.now()}`,
      start: Math.round(currentTime * 10) / 10,
      end: Math.round((currentTime + 4) * 10) / 10,
      text: 'New transcript note...',
      speaker: speakerKeys[0] || 'speaker_1',
    };
    const next = [...recording.transcript, newSeg].sort((a, b) => a.start - b.start);
    onUpdateTranscript(next, recording.speakers);
    setEditingId(newSeg.id);
    setEditDraft(newSeg.text);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Controls bar */}
      <div className="border-b border-slate-800/80 p-3 space-y-2.5 bg-canvas-900/60">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
            <Languages className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="input-field py-1.5 text-xs"
            >
              {WHISPER_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </div>
          <select
            value={task}
            onChange={(e) => setTask(e.target.value as 'transcribe' | 'translate')}
            className="input-field w-auto py-1.5 text-xs"
          >
            <option value="transcribe">Transcribe</option>
            <option value="translate">Translate → EN</option>
          </select>

          {isTranscribing ? (
            <button onClick={onCancelTranscribe} className="btn-danger py-1.5 px-3 text-xs">
              <StopCircle className="h-3.5 w-3.5" /> Cancel
            </button>
          ) : (
            <button
              onClick={() => onStartTranscribe(language, task)}
              className="btn-primary py-1.5 px-3 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {recording.transcript.length ? 'Re-Transcribe' : 'Transcribe'}
            </button>
          )}
        </div>

        {/* Progress indicator */}
        {isTranscribing && (
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-indigo-200">
              <span className="flex items-center gap-1.5 truncate">
                <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                {progressMessage || 'Running Whisper speech recognition...'}
              </span>
              <span className="font-mono font-bold">{progressPercent || 0}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas-900">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-300"
                style={{ width: `${Math.max(4, progressPercent || 0)}%` }}
              />
            </div>
          </div>
        )}

        {recording.transcriptionError && !isTranscribing && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            {recording.transcriptionError}
          </div>
        )}

        {/* Search + toolbar */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transcript..."
              className="input-field py-1.5 pl-8 text-xs"
            />
          </div>
          <button
            onClick={() => setShowSpeakerEditor((v) => !v)}
            className={`btn-secondary p-1.5 ${showSpeakerEditor ? 'border-indigo-500/50 text-indigo-300' : ''}`}
            title="Manage Speakers"
          >
            <Users className="h-3.5 w-3.5" />
          </button>
          <button onClick={handleAddManualLine} className="btn-secondary p-1.5" title="Add line at current time">
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button onClick={handleCopyAll} className="btn-secondary p-1.5" title="Copy transcript">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Speaker Rename Drawer */}
        {showSpeakerEditor && (
          <div className="rounded-xl border border-slate-700/80 bg-canvas-850 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">Rename Speakers</span>
              <button onClick={handleAddSpeaker} className="text-[11px] text-indigo-400 hover:underline">+ Add Speaker</button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {speakerKeys.map((key) => (
                <input
                  key={key}
                  value={recording.speakers[key] || ''}
                  onChange={(e) => handleRenameSpeaker(key, e.target.value)}
                  className="input-field py-1 text-xs"
                  placeholder="Speaker name"
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Segments List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {recording.transcript.length === 0 && !isTranscribing ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center space-y-3">
            <Sparkles className="h-9 w-9 text-indigo-400/70" />
            <div>
              <p className="text-sm font-semibold text-white">No transcript yet</p>
              <p className="mt-1 text-xs text-slate-400 max-w-xs">
                Click <strong>Transcribe</strong> to generate speaker-labeled, timestamped text in 100+ languages using the free{' '}
                {settings.transcriptionProvider === 'local' ? 'offline Whisper engine' : `${settings.transcriptionProvider} API`}.
              </p>
            </div>
            <p className="text-[10px] text-slate-500">
              First offline run downloads the Whisper model once (~40–140MB) and works offline forever.
            </p>
          </div>
        ) : (
          filteredSegments.map((seg) => {
            const isActive = activeSeg?.id === seg.id;
            const isEditing = editingId === seg.id;
            return (
              <div
                key={seg.id}
                ref={isActive ? activeRef : null}
                onClick={() => !isEditing && onSeek(seg.start)}
                className={`group rounded-xl border p-2.5 transition cursor-pointer ${
                  isActive
                    ? 'border-indigo-500/50 bg-indigo-500/15'
                    : 'border-transparent bg-canvas-900/50 hover:border-slate-700 hover:bg-canvas-800/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-indigo-400 bg-indigo-500/10 px-1.5 py-0.5 rounded">
                      {formatDuration(seg.start)}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCycleSpeaker(seg);
                      }}
                      className={`text-[11px] font-semibold hover:underline ${getSpeakerColor(seg.speaker)}`}
                      title="Click to switch speaker"
                    >
                      {recording.speakers[seg.speaker] || seg.speaker}
                    </button>
                  </div>
                  <div
                    className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => {
                        setEditingId(seg.id);
                        setEditDraft(seg.text);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-canvas-750 hover:text-white"
                      title="Edit text"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => handleDeleteSegment(seg.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400"
                      title="Delete line"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                    <textarea
                      autoFocus
                      rows={2}
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="input-field py-1.5 text-xs"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => setEditingId(null)} className="btn-secondary py-1 px-2 text-[11px]">
                        Cancel
                      </button>
                      <button onClick={() => handleSaveEdit(seg.id)} className="btn-primary py-1 px-2.5 text-[11px]">
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs leading-relaxed text-slate-200">{seg.text}</p>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Quick Export Footer */}
      {recording.transcript.length > 0 && (
        <div className="border-t border-slate-800/80 px-3 py-2 bg-canvas-900/80 flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="accent-indigo-500"
            />
            Auto-sync
          </label>
          <div className="flex items-center gap-1">
            {(['txt', 'srt', 'vtt', 'docx', 'pdf'] as const).map((fmt) => (
              <button
                key={fmt}
                onClick={() => onQuickExport(fmt)}
                className="inline-flex items-center gap-1 rounded-lg bg-canvas-800 px-2 py-1 text-[10px] font-semibold uppercase text-slate-300 hover:bg-indigo-500 hover:text-white transition"
              >
                <Download className="h-2.5 w-2.5" />
                {fmt}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
