import React, { useState } from 'react';
import {
  Video,
  FolderOpen,
  Star,
  Trash2,
  Settings,
  Plus,
  Upload,
  Infinity as InfinityIcon,
  Folder as FolderIcon,
  Sparkles,
  Mic,
  HardDrive,
  X,
} from 'lucide-react';
import { Folder } from '../types';
import { formatBytes, formatDuration } from '../utils/format';

export type NavSection =
  | { kind: 'recorder' }
  | { kind: 'all' }
  | { kind: 'starred' }
  | { kind: 'audio' }
  | { kind: 'trash' }
  | { kind: 'folder'; folderId: string };

interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  folders: Folder[];
  onCreateFolder: (name: string, color: string) => void;
  onDeleteFolder: (id: string) => void;
  onOpenImport: () => void;
  onOpenSettings: () => void;
  counts: { all: number; starred: number; audio: number; trash: number; byFolder: Record<string, number> };
  storageStats: { totalBytes: number; totalDuration: number; activeCount: number };
  isRecording: boolean;
}

const FOLDER_COLORS = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#f43f5e'];

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  folders,
  onCreateFolder,
  onDeleteFolder,
  onOpenImport,
  onOpenSettings,
  counts,
  storageStats,
  isRecording,
}) => {
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newColor, setNewColor] = useState(FOLDER_COLORS[0]);

  const submitFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    onCreateFolder(newFolderName.trim(), newColor);
    setNewFolderName('');
    setAddingFolder(false);
  };

  const navItemClass = (active: boolean) =>
    `group flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
      active
        ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/30'
        : 'text-slate-400 hover:bg-canvas-800/80 hover:text-slate-200'
    }`;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-800/80 bg-canvas-900/95">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-500 shadow-lg shadow-indigo-500/25">
            <Video className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold tracking-tight text-white">ScreenVault</span>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-medium text-emerald-400">
              <InfinityIcon className="h-3 w-3" />
              <span>Free &amp; Unlimited</span>
            </div>
          </div>
        </div>
      </div>

      {/* Primary CTAs */}
      <div className="space-y-2 px-3 pb-4">
        <button
          onClick={() => onSelectNav({ kind: 'recorder' })}
          className={`w-full ${isRecording ? 'btn-danger animate-pulse' : 'btn-primary'}`}
        >
          {isRecording ? (
            <>
              <span className="h-2.5 w-2.5 rounded-full bg-white" />
              Recording Live...
            </>
          ) : (
            <>
              <Video className="h-4 w-4" />
              New Recording
            </>
          )}
        </button>
        <button onClick={onOpenImport} className="btn-secondary w-full py-2 text-xs">
          <Upload className="h-3.5 w-3.5" />
          Import Video / Audio / URL
        </button>
      </div>

      {/* Nav Links */}
      <div className="flex-1 overflow-y-auto px-3 space-y-5">
        <div className="space-y-1">
          <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Library
          </div>
          <button onClick={() => onSelectNav({ kind: 'all' })} className={navItemClass(activeNav.kind === 'all')}>
            <span className="flex items-center gap-2.5">
              <FolderOpen className="h-4 w-4" />
              All Recordings
            </span>
            <span className="rounded-md bg-canvas-800 px-1.5 py-0.5 text-[11px] text-slate-400">{counts.all}</span>
          </button>
          <button onClick={() => onSelectNav({ kind: 'starred' })} className={navItemClass(activeNav.kind === 'starred')}>
            <span className="flex items-center gap-2.5">
              <Star className="h-4 w-4" />
              Starred
            </span>
            <span className="rounded-md bg-canvas-800 px-1.5 py-0.5 text-[11px] text-slate-400">{counts.starred}</span>
          </button>
          <button onClick={() => onSelectNav({ kind: 'audio' })} className={navItemClass(activeNav.kind === 'audio')}>
            <span className="flex items-center gap-2.5">
              <Mic className="h-4 w-4" />
              Voice &amp; Audio
            </span>
            <span className="rounded-md bg-canvas-800 px-1.5 py-0.5 text-[11px] text-slate-400">{counts.audio}</span>
          </button>
          <button onClick={() => onSelectNav({ kind: 'trash' })} className={navItemClass(activeNav.kind === 'trash')}>
            <span className="flex items-center gap-2.5">
              <Trash2 className="h-4 w-4" />
              Trash
            </span>
            {counts.trash > 0 && (
              <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[11px] text-rose-400">{counts.trash}</span>
            )}
          </button>
        </div>

        {/* Folders */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-3 pb-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Folders</span>
            <button
              onClick={() => setAddingFolder((v) => !v)}
              className="rounded p-0.5 text-slate-500 hover:bg-canvas-800 hover:text-slate-200"
              title="New Folder"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingFolder && (
            <form onSubmit={submitFolder} className="mb-2 space-y-2 rounded-xl border border-slate-700/70 bg-canvas-850 p-2.5">
              <input
                autoFocus
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name..."
                className="input-field py-1.5 text-xs"
              />
              <div className="flex items-center justify-between">
                <div className="flex gap-1">
                  {FOLDER_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setNewColor(c)}
                      className={`h-4 w-4 rounded-full transition ${newColor === c ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <button type="submit" className="rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-400">
                  Add
                </button>
              </div>
            </form>
          )}

          {folders.map((folder) => {
            const isActive = activeNav.kind === 'folder' && activeNav.folderId === folder.id;
            return (
              <div key={folder.id} className="group relative flex items-center">
                <button
                  onClick={() => onSelectNav({ kind: 'folder', folderId: folder.id })}
                  className={navItemClass(isActive)}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <FolderIcon className="h-4 w-4 shrink-0" style={{ color: folder.color }} />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  <span className="rounded-md bg-canvas-800 px-1.5 py-0.5 text-[11px] text-slate-400 group-hover:opacity-0">
                    {counts.byFolder[folder.id] || 0}
                  </span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteFolder(folder.id);
                  }}
                  className="absolute right-2 rounded p-1 text-slate-500 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-400 group-hover:opacity-100"
                  title="Delete folder"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Stats & Settings */}
      <div className="border-t border-slate-800/80 p-3 space-y-2">
        <div className="rounded-xl bg-canvas-850/90 border border-slate-800/80 px-3 py-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5 font-medium text-slate-300">
              <HardDrive className="h-3.5 w-3.5 text-cyan-400" />
              Local Storage
            </span>
            <span className="flex items-center gap-1 text-emerald-400 font-medium">
              <Sparkles className="h-3 w-3" />
              Private
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between text-xs">
            <span className="font-semibold text-white">{formatBytes(storageStats.totalBytes)}</span>
            <span className="text-slate-500">{formatDuration(storageStats.totalDuration)} total</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            No watermark · No time limits · Offline AI
          </div>
        </div>

        <button
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-400 transition hover:bg-canvas-800 hover:text-slate-100"
        >
          <Settings className="h-4 w-4" />
          Settings &amp; AI Models
        </button>
      </div>
    </aside>
  );
};
