import React, { useState } from 'react';
import { X, Upload, Link as LinkIcon, Loader2, FileVideo } from 'lucide-react';
import { Folder } from '../types';

interface ImportModalProps {
  folders: Folder[];
  onClose: () => void;
  onImportFiles: (paths: string[], folderId: string | null) => Promise<void>;
  onImportUrl: (url: string, folderId: string | null) => Promise<void>;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  folders,
  onClose,
  onImportFiles,
  onImportUrl,
}) => {
  const [url, setUrl] = useState('');
  const [folderId, setFolderId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePickFiles = async () => {
    setError(null);
    const paths = await window.screenvault.pickImportFiles();
    if (!paths.length) return;
    setBusy(true);
    try {
      await onImportFiles(paths, folderId || null);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await onImportUrl(url.trim(), folderId || null);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-700/80 bg-canvas-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-bold text-white">Import Video, Audio, or URL</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-canvas-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-400">Destination Folder (optional)</label>
            <select value={folderId} onChange={(e) => setFolderId(e.target.value)} className="input-field py-2 text-xs">
              <option value="">No Folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </div>

          <button
            onClick={handlePickFiles}
            disabled={busy}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-700 bg-canvas-850/80 px-6 py-8 text-center transition hover:border-indigo-500 hover:bg-indigo-500/5"
          >
            <FileVideo className="h-9 w-9 text-indigo-400" />
            <div className="text-sm font-semibold text-white">Choose Local Media Files</div>
            <div className="text-xs text-slate-400">MP4, WebM, MOV, MKV, AVI, MP3, WAV, M4A, OGG, FLAC</div>
          </button>

          <div className="relative flex items-center">
            <div className="flex-1 border-t border-slate-800" />
            <span className="px-3 text-[11px] font-semibold uppercase text-slate-500">Or Import from URL</span>
            <div className="flex-1 border-t border-slate-800" />
          </div>

          <form onSubmit={handleUrlImport} className="space-y-2.5">
            <div className="relative">
              <LinkIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/meeting.mp4 or YouTube/Vimeo link..."
                className="input-field pl-9 py-2.5 text-xs"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Direct media links work out of the box. YouTube/Vimeo/Loom links work automatically if <code className="text-slate-300">yt-dlp</code> is installed.
            </p>
            <button type="submit" disabled={busy || !url.trim()} className="btn-primary w-full py-2.5 text-xs">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {busy ? 'Importing...' : 'Import from URL'}
            </button>
          </form>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
