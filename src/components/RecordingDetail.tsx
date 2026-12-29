import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Star,
  Share2,
  Download,
  Scissors,
  FolderOpen,
  FileText,
  Sparkles,
  Bookmark as BookmarkIcon,
  Subtitles,
  Plus,
  Trash2,
  StickyNote,
  Tag,
} from 'lucide-react';
import { AppSettings, Folder, Recording, TranscriptSegment } from '../types';
import { formatBytes, formatDuration, mediaUrl } from '../utils/format';
import { TranscriptPanel } from './TranscriptPanel';
import { AiPanel } from './AiPanel';
import { VideoTrimmer } from './VideoTrimmer';

interface RecordingDetailProps {
  recording: Recording;
  settings: AppSettings;
  folders: Folder[];
  isTranscribing: boolean;
  transcribeProgress?: { percent: number; message: string };
  isSummarizing: boolean;
  isExtractingFrames: boolean;
  onBack: () => void;
  onUpdate: (patch: Partial<Recording>) => Promise<void>;
  onStartTranscribe: (language: string, task: 'transcribe' | 'translate') => void;
  onCancelTranscribe: () => void;
  onGenerateSummary: () => void;
  onAskQuestion: (q: string) => Promise<void>;
  onClearChat: () => void;
  onExtractKeyframes: () => void;
  onAnalyzeVisuals: () => void;
  onTrim: (start: number, end: number, saveAsCopy: boolean) => Promise<void>;
  onOpenExportShare: () => void;
  onQuickExportDoc: (fmt: 'txt' | 'srt' | 'vtt' | 'docx' | 'pdf') => void;
  onDelete: () => void;
}

export const RecordingDetail: React.FC<RecordingDetailProps> = ({
  recording,
  settings,
  folders,
  isTranscribing,
  transcribeProgress,
  isSummarizing,
  isExtractingFrames,
  onBack,
  onUpdate,
  onStartTranscribe,
  onCancelTranscribe,
  onGenerateSummary,
  onAskQuestion,
  onClearChat,
  onExtractKeyframes,
  onAnalyzeVisuals,
  onTrim,
  onOpenExportShare,
  onQuickExportDoc,
  onDelete,
}) => {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [showTrimmer, setShowTrimmer] = useState(false);
  const [sideTab, setSideTab] = useState<'transcript' | 'ai' | 'notes'>('transcript');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(recording.title);
  const [newTag, setNewTag] = useState('');
  const [notesDraft, setNotesDraft] = useState(recording.notes || '');

  useEffect(() => {
    setTitleDraft(recording.title);
    setNotesDraft(recording.notes || '');
  }, [recording.id, recording.title, recording.notes]);

  useEffect(() => {
    if (mediaRef.current) {
      mediaRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const handleSeek = (t: number) => {
    if (mediaRef.current) {
      mediaRef.current.currentTime = Math.max(0, Math.min(recording.duration || t, t));
      mediaRef.current.play().catch(() => {});
    }
  };

  const activeCaption = recording.transcript.find(
    (s) => currentTime >= s.start && currentTime <= Math.max(s.end, s.start + 1.5)
  );

  const handleSaveTitle = () => {
    setEditingTitle(false);
    if (titleDraft.trim() && titleDraft.trim() !== recording.title) {
      onUpdate({ title: titleDraft.trim() });
    }
  };

  const handleAddBookmark = () => {
    const label = `Bookmark @ ${formatDuration(currentTime)}`;
    const next = [
      ...(recording.bookmarks || []),
      { id: `bm-${Date.now()}`, timestamp: Math.round(currentTime * 10) / 10, label, color: '#6366f1' },
    ].sort((a, b) => a.timestamp - b.timestamp);
    onUpdate({ bookmarks: next });
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const t = newTag.trim();
    if (!t || recording.tags.includes(t)) return;
    onUpdate({ tags: [...recording.tags, t] });
    setNewTag('');
  };

  const handleToggleActionItem = (id: string) => {
    if (!recording.aiSummary) return;
    const nextItems = recording.aiSummary.actionItems.map((a) =>
      a.id === id ? { ...a, completed: !a.completed } : a
    );
    onUpdate({ aiSummary: { ...recording.aiSummary, actionItems: nextItems } });
  };

  const handleUpdateTranscript = (segments: TranscriptSegment[], speakers: Record<string, string>) => {
    onUpdate({ transcript: segments, speakers });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden animate-fade-in">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-canvas-900/90 px-5 py-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            onClick={onBack}
            className="btn-secondary p-2 shrink-0"
            title="Back to Library"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1">
            {editingTitle ? (
              <input
                autoFocus
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={handleSaveTitle}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveTitle()}
                className="input-field py-1 text-base font-semibold max-w-md"
              />
            ) : (
              <h1
                onClick={() => setEditingTitle(true)}
                className="truncate text-base font-bold text-white cursor-pointer hover:text-indigo-200"
                title="Click to rename"
              >
                {recording.title}
              </h1>
            )}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span>{new Date(recording.createdAt).toLocaleString()}</span>
              <span>•</span>
              <span className="font-mono">{formatDuration(recording.duration)}</span>
              <span>•</span>
              <span>{formatBytes(recording.fileSize)}</span>
              {recording.width > 0 && (
                <>
                  <span>•</span>
                  <span>{recording.width}×{recording.height}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onUpdate({ starred: !recording.starred })}
            className={`btn-secondary p-2 ${recording.starred ? 'text-amber-400 border-amber-500/30' : ''}`}
            title={recording.starred ? 'Unstar' : 'Star'}
          >
            <Star className={`h-4 w-4 ${recording.starred ? 'fill-amber-400' : ''}`} />
          </button>

          <button
            onClick={() => window.screenvault.revealFile(recording.mediaPath)}
            className="btn-secondary p-2"
            title="Show file in folder"
          >
            <FolderOpen className="h-4 w-4" />
          </button>

          <button
            onClick={() => setShowTrimmer((v) => !v)}
            className={`btn-secondary py-2 px-3 text-xs ${showTrimmer ? 'border-indigo-500/50 text-indigo-300' : ''}`}
          >
            <Scissors className="h-3.5 w-3.5" /> Trim
          </button>

          <button onClick={onOpenExportShare} className="btn-primary py-2 px-3.5 text-xs">
            <Share2 className="h-3.5 w-3.5" />
            Export &amp; Share
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 overflow-hidden flex-col lg:flex-row">
        {/* Left: Player + Trimmer + Metadata */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Media Player Card */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-black shadow-2xl">
            {recording.mediaType === 'video' ? (
              <video
                ref={mediaRef as React.RefObject<HTMLVideoElement>}
                src={mediaUrl(recording.mediaPath)}
                controls
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className="w-full max-h-[58vh] object-contain bg-black"
              />
            ) : (
              <div className="flex flex-col items-center justify-center bg-gradient-to-br from-indigo-950/80 via-canvas-900 to-cyan-950/80 px-8 py-14 space-y-6">
                <div className="flex items-center gap-1 h-16">
                  {(recording.waveformPeaks?.length ? recording.waveformPeaks.slice(0, 48) : Array.from({ length: 40 }, (_, i) => 0.25 + 0.5 * Math.abs(Math.sin(i * 0.6)))).map((p, i) => (
                    <div
                      key={i}
                      className="w-1.5 rounded-full bg-indigo-400/80"
                      style={{ height: `${Math.max(12, Math.round(p * 100))}%` }}
                    />
                  ))}
                </div>
                <audio
                  ref={mediaRef as React.RefObject<HTMLAudioElement>}
                  src={mediaUrl(recording.mediaPath)}
                  controls
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  className="w-full max-w-xl"
                />
              </div>
            )}

            {/* Live CC Subtitle Overlay */}
            {showCaptions && activeCaption && recording.mediaType === 'video' && (
              <div className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 max-w-[85%] rounded-lg bg-black/80 px-4 py-1.5 text-center text-sm font-medium text-white backdrop-blur shadow-lg">
                {activeCaption.text}
              </div>
            )}
          </div>

          {/* Player Extra Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-canvas-900/70 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-400">Speed:</span>
              {[0.75, 1, 1.25, 1.5, 2, 2.5].map((spd) => (
                <button
                  key={spd}
                  onClick={() => setPlaybackRate(spd)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    playbackRate === spd ? 'bg-indigo-500 text-white' : 'bg-canvas-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {recording.mediaType === 'video' && (
                <button
                  onClick={() => setShowCaptions((v) => !v)}
                  className={`btn-secondary py-1 px-2.5 text-[11px] ${showCaptions ? 'border-indigo-500/40 text-indigo-300' : ''}`}
                >
                  <Subtitles className="h-3.5 w-3.5" /> CC
                </button>
              )}
              <button onClick={handleAddBookmark} className="btn-secondary py-1 px-2.5 text-[11px]">
                <BookmarkIcon className="h-3.5 w-3.5" /> Bookmark
              </button>
              <button onClick={onOpenExportShare} className="btn-secondary py-1 px-2.5 text-[11px]">
                <Download className="h-3.5 w-3.5" /> Download
              </button>
            </div>
          </div>

          {/* Trimmer */}
          {showTrimmer && (
            <VideoTrimmer
              recording={recording}
              currentTime={currentTime}
              onSeek={handleSeek}
              onTrim={onTrim}
              onClose={() => setShowTrimmer(false)}
            />
          )}

          {/* Bookmarks Strip */}
          {recording.bookmarks?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500">Bookmarks:</span>
              {recording.bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] text-indigo-200"
                >
                  <button onClick={() => handleSeek(bm.timestamp)} className="font-mono font-semibold hover:underline">
                    {formatDuration(bm.timestamp)}
                  </button>
                  <span>{bm.label}</span>
                  <button
                    onClick={() => onUpdate({ bookmarks: recording.bookmarks.filter((b) => b.id !== bm.id) })}
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Folder, Tags & Quick Delete */}
          <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={recording.folderId || ''}
                onChange={(e) => onUpdate({ folderId: e.target.value || null })}
                className="input-field w-auto py-1.5 text-xs"
              >
                <option value="">No Folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>

              <div className="flex flex-wrap items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-slate-500" />
                {recording.tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-md bg-canvas-800 px-2 py-0.5 text-[11px] text-slate-200"
                  >
                    #{t}
                    <button
                      onClick={() => onUpdate({ tags: recording.tags.filter((x) => x !== t) })}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <form onSubmit={handleAddTag} className="inline-flex items-center gap-1">
                  <input
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="Add tag..."
                    className="w-24 rounded-md border border-slate-700 bg-canvas-900 px-2 py-0.5 text-[11px] text-slate-200 outline-none focus:border-indigo-500"
                  />
                  <button type="submit" className="rounded bg-canvas-800 p-1 text-slate-400 hover:text-white">
                    <Plus className="h-3 w-3" />
                  </button>
                </form>
              </div>
            </div>

            <button
              onClick={onDelete}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" /> Move to Trash
            </button>
          </div>
        </div>

        {/* Right Side Panel: Transcript / AI / Notes */}
        <aside className="flex h-[48vh] lg:h-full w-full lg:w-[430px] xl:w-[470px] shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-slate-800/80 bg-canvas-950/90">
          <div className="grid grid-cols-3 border-b border-slate-800/80 bg-canvas-900/90 p-1.5 gap-1">
            <button
              onClick={() => setSideTab('transcript')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                sideTab === 'transcript'
                  ? 'bg-indigo-500 text-white shadow'
                  : 'text-slate-400 hover:bg-canvas-800 hover:text-slate-200'
              }`}
            >
              <FileText className="h-3.5 w-3.5" /> Transcript
            </button>
            <button
              onClick={() => setSideTab('ai')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                sideTab === 'ai'
                  ? 'bg-indigo-500 text-white shadow'
                  : 'text-slate-400 hover:bg-canvas-800 hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> AI Assistant
            </button>
            <button
              onClick={() => setSideTab('notes')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                sideTab === 'notes'
                  ? 'bg-indigo-500 text-white shadow'
                  : 'text-slate-400 hover:bg-canvas-800 hover:text-slate-200'
              }`}
            >
              <StickyNote className="h-3.5 w-3.5" /> Notes
            </button>
          </div>

          <div className="flex-1 overflow-hidden">
            {sideTab === 'transcript' && (
              <TranscriptPanel
                recording={recording}
                settings={settings}
                currentTime={currentTime}
                isTranscribing={isTranscribing}
                progressMessage={transcribeProgress?.message}
                progressPercent={transcribeProgress?.percent}
                onSeek={handleSeek}
                onStartTranscribe={onStartTranscribe}
                onCancelTranscribe={onCancelTranscribe}
                onUpdateTranscript={handleUpdateTranscript}
                onQuickExport={onQuickExportDoc}
              />
            )}
            {sideTab === 'ai' && (
              <AiPanel
                recording={recording}
                settings={settings}
                isSummarizing={isSummarizing}
                onGenerateSummary={onGenerateSummary}
                onAskQuestion={onAskQuestion}
                onClearChat={onClearChat}
                onToggleActionItem={handleToggleActionItem}
                onSeek={handleSeek}
                onExtractKeyframes={onExtractKeyframes}
                onAnalyzeVisuals={onAnalyzeVisuals}
                isExtractingFrames={isExtractingFrames}
              />
            )}
            {sideTab === 'notes' && (
              <div className="flex h-full flex-col p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Personal Notes</span>
                  <button
                    onClick={() => onUpdate({ notes: notesDraft })}
                    className="btn-primary py-1 px-3 text-xs"
                  >
                    Save Notes
                  </button>
                </div>
                <textarea
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  onBlur={() => onUpdate({ notes: notesDraft })}
                  placeholder="Write meeting notes, follow-ups, or observations here..."
                  className="input-field flex-1 resize-none text-xs leading-relaxed"
                />
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
