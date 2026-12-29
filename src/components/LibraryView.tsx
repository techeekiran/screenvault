import React, { useMemo, useState } from 'react';
import {
  Search,
  Grid,
  List,
  Star,
  Trash2,
  RotateCcw,
  Mic,
  Video,
  Clock,
  FileText,
  Sparkles,
  Upload,
  FolderOpen,
  Play,
  Share2,
} from 'lucide-react';
import { Folder, Recording } from '../types';
import { formatBytes, formatDuration, formatRelativeDate, mediaUrl } from '../utils/format';
import { NavSection } from './Sidebar';

interface LibraryViewProps {
  nav: NavSection;
  recordings: Recording[];
  folders: Folder[];
  onOpenRecording: (id: string) => void;
  onToggleStar: (rec: Recording) => void;
  onMoveToTrash: (rec: Recording) => void;
  onRestore: (rec: Recording) => void;
  onDeleteForever: (rec: Recording) => void;
  onOpenImport: () => void;
  onStartNewRecording: () => void;
  onDropFiles: (paths: string[]) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  nav,
  recordings,
  folders,
  onOpenRecording,
  onToggleStar,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
  onOpenImport,
  onStartNewRecording,
  onDropFiles,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'duration' | 'title'>('newest');
  const [dragOver, setDragOver] = useState(false);

  const heading = useMemo(() => {
    if (nav.kind === 'starred') return 'Starred Recordings';
    if (nav.kind === 'audio') return 'Voice & Audio';
    if (nav.kind === 'trash') return 'Trash';
    if (nav.kind === 'folder') {
      const f = folders.find((x) => x.id === nav.folderId);
      return f ? f.name : 'Folder';
    }
    return 'All Recordings';
  }, [nav, folders]);

  const filtered = useMemo(() => {
    let list = recordings.filter((r) => {
      if (nav.kind === 'trash') return r.trashed;
      if (r.trashed) return false;
      if (nav.kind === 'starred') return r.starred;
      if (nav.kind === 'audio') return r.mediaType === 'audio';
      if (nav.kind === 'folder') return r.folderId === nav.folderId;
      return true;
    });

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        if (r.title.toLowerCase().includes(q)) return true;
        if (r.description?.toLowerCase().includes(q)) return true;
        if (r.tags.some((t) => t.toLowerCase().includes(q))) return true;
        if (r.notes?.toLowerCase().includes(q)) return true;
        if (r.aiSummary?.tldr?.toLowerCase().includes(q)) return true;
        if (r.aiSummary?.overview?.toLowerCase().includes(q)) return true;
        if (r.transcript.some((s) => s.text.toLowerCase().includes(q))) return true;
        return false;
      });
    }

    list = [...list].sort((a, b) => {
      if (sortBy === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (sortBy === 'duration') return (b.duration || 0) - (a.duration || 0);
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return list;
  }, [recordings, nav, searchQuery, sortBy]);

  const getTranscriptMatchSnippet = (rec: Recording): string | null => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const hit = rec.transcript.find((s) => s.text.toLowerCase().includes(q));
    if (hit) return `"...${hit.text.slice(0, 90)}..."`;
    return null;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files) as Array<File & { path?: string }>;
    const paths = files.map((f) => f.path).filter((p): p is string => Boolean(p));
    if (paths.length) onDropFiles(paths);
  };

  return (
    <div
      className={`relative flex h-full flex-col overflow-hidden p-6 lg:p-8 space-y-5 animate-fade-in ${
        dragOver ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-500/5' : ''
      }`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-indigo-400 bg-canvas-950/85 backdrop-blur">
          <div className="text-center space-y-2">
            <Upload className="mx-auto h-10 w-10 text-indigo-400" />
            <div className="text-lg font-semibold text-white">Drop video or audio files to import</div>
            <div className="text-xs text-slate-400">MP4, WebM, MOV, MKV, MP3, WAV, M4A, OGG, FLAC</div>
          </div>
        </div>
      )}

      {/* Header & Search */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">{heading}</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {filtered.length} {filtered.length === 1 ? 'recording' : 'recordings'} · Full-text search includes transcripts &amp; AI summaries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, transcripts, tags..."
              className="input-field w-64 sm:w-72 py-2 pl-9 text-xs"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="input-field w-auto py-2 text-xs"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="duration">Longest</option>
            <option value="title">Title (A–Z)</option>
          </select>

          <div className="flex rounded-xl border border-slate-800 bg-canvas-900 p-0.5">
            <button
              onClick={() => setViewMode('grid')}
              className={`rounded-lg p-1.5 transition ${viewMode === 'grid' ? 'bg-canvas-750 text-white' : 'text-slate-400'}`}
              title="Grid View"
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`rounded-lg p-1.5 transition ${viewMode === 'list' ? 'bg-canvas-750 text-white' : 'text-slate-400'}`}
              title="List View"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-canvas-900/40 p-12 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-400 mb-4">
            <FolderOpen className="h-8 w-8" />
          </div>
          <h3 className="text-lg font-semibold text-white">
            {searchQuery ? 'No matching recordings found' : nav.kind === 'trash' ? 'Trash is empty' : 'Your ScreenVault library is ready'}
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-400">
            {searchQuery
              ? 'Try searching for another keyword from a title, tag, summary, or spoken transcript.'
              : 'Record your screen, camera, or voice with unlimited time and zero watermarks — or drag & drop existing media files here.'}
          </p>
          {!searchQuery && nav.kind !== 'trash' && (
            <div className="mt-6 flex flex-wrap gap-3">
              <button onClick={onStartNewRecording} className="btn-primary">
                <Video className="h-4 w-4" />
                Start Recording
              </button>
              <button onClick={onOpenImport} className="btn-secondary">
                <Upload className="h-4 w-4" />
                Import File or URL
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="flex-1 overflow-y-auto pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 pb-6">
            {filtered.map((rec) => {
              const snippet = getTranscriptMatchSnippet(rec);
              return (
                <div
                  key={rec.id}
                  onClick={() => onOpenRecording(rec.id)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-canvas-900/90 transition hover:border-indigo-500/50 hover:shadow-xl hover:shadow-indigo-500/10 cursor-pointer"
                >
                  {/* Thumbnail */}
                  <div className="relative aspect-video w-full overflow-hidden bg-black">
                    {rec.thumbnailPath ? (
                      <img
                        src={mediaUrl(rec.thumbnailPath)}
                        alt={rec.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-indigo-950 via-canvas-900 to-cyan-950">
                        {rec.mediaType === 'audio' ? (
                          <Mic className="h-10 w-10 text-indigo-400/80" />
                        ) : (
                          <Video className="h-10 w-10 text-slate-600" />
                        )}
                      </div>
                    )}

                    <div className="absolute inset-0 bg-black/0 transition group-hover:bg-black/30 flex items-center justify-center">
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-slate-900 opacity-0 scale-90 shadow-lg transition group-hover:opacity-100 group-hover:scale-100">
                        <Play className="h-5 w-5 fill-current ml-0.5" />
                      </div>
                    </div>

                    <div className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur">
                      {formatDuration(rec.duration)}
                    </div>

                    <div className="absolute top-2 left-2 flex gap-1">
                      {rec.mediaType === 'audio' && (
                        <span className="rounded-md bg-cyan-500/80 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur">AUDIO</span>
                      )}
                      {rec.width >= 3840 && (
                        <span className="rounded-md bg-amber-500/80 px-1.5 py-0.5 text-[10px] font-bold text-black">4K</span>
                      )}
                      {rec.shareEnabled && (
                        <span className="rounded-md bg-emerald-500/80 px-1.5 py-0.5 text-[10px] font-bold text-white inline-flex items-center gap-0.5">
                          <Share2 className="h-2.5 w-2.5" /> Shared
                        </span>
                      )}
                    </div>

                    <div
                      className="absolute top-2 right-2 flex gap-1 opacity-0 transition group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!rec.trashed ? (
                        <>
                          <button
                            onClick={() => onToggleStar(rec)}
                            className="rounded-lg bg-black/70 p-1.5 text-slate-200 hover:bg-black hover:text-amber-400 backdrop-blur"
                            title={rec.starred ? 'Unstar' : 'Star'}
                          >
                            <Star className={`h-3.5 w-3.5 ${rec.starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                          </button>
                          <button
                            onClick={() => onMoveToTrash(rec)}
                            className="rounded-lg bg-black/70 p-1.5 text-slate-200 hover:bg-rose-600 backdrop-blur"
                            title="Move to trash"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => onRestore(rec)}
                            className="rounded-lg bg-emerald-600/90 p-1.5 text-white hover:bg-emerald-500"
                            title="Restore"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => onDeleteForever(rec)}
                            className="rounded-lg bg-rose-600/90 p-1.5 text-white hover:bg-rose-500"
                            title="Delete permanently"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Body */}
                  <div className="flex flex-1 flex-col p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-1 text-sm font-semibold text-white group-hover:text-indigo-200">
                        {rec.title}
                      </h3>
                      {rec.starred && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400 mt-0.5" />}
                    </div>

                    {snippet && (
                      <p className="line-clamp-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 px-2 py-1 text-[11px] text-indigo-200 italic">
                        {snippet}
                      </p>
                    )}

                    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                      {rec.transcript.length > 0 && (
                        <span className="badge bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 text-[10px]">
                          <FileText className="h-2.5 w-2.5" /> Transcript
                        </span>
                      )}
                      {rec.aiSummary && (
                        <span className="badge bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 text-[10px]">
                          <Sparkles className="h-2.5 w-2.5" /> AI Notes
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-800/70">
                      <span>{formatRelativeDate(rec.createdAt)}</span>
                      <span>{formatBytes(rec.fileSize)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-2 pb-6">
          {filtered.map((rec) => (
            <div
              key={rec.id}
              onClick={() => onOpenRecording(rec.id)}
              className="group flex items-center gap-4 rounded-xl border border-slate-800/80 bg-canvas-900/90 px-3.5 py-2.5 transition hover:border-indigo-500/40 cursor-pointer"
            >
              <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-black flex items-center justify-center">
                {rec.thumbnailPath ? (
                  <img src={mediaUrl(rec.thumbnailPath)} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Mic className="h-5 w-5 text-indigo-400" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold text-white">{rec.title}</span>
                  {rec.starred && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {formatDuration(rec.duration)}
                  </span>
                  <span>{formatBytes(rec.fileSize)}</span>
                  <span>{formatRelativeDate(rec.createdAt)}</span>
                  {rec.transcript.length > 0 && <span className="text-cyan-400">Transcribed</span>}
                  {rec.aiSummary && <span className="text-indigo-400">AI Summarized</span>}
                </div>
              </div>
              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                {!rec.trashed ? (
                  <>
                    <button onClick={() => onToggleStar(rec)} className="rounded-lg p-2 text-slate-400 hover:bg-canvas-800 hover:text-amber-400">
                      <Star className={`h-4 w-4 ${rec.starred ? 'fill-amber-400 text-amber-400' : ''}`} />
                    </button>
                    <button onClick={() => onMoveToTrash(rec)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => onRestore(rec)} className="btn-secondary py-1.5 text-xs">Restore</button>
                    <button onClick={() => onDeleteForever(rec)} className="btn-danger py-1.5 text-xs">Delete</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
