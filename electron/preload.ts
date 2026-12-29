import { contextBridge, ipcRenderer } from 'electron';
import { AppSettings, CaptureSource, JobProgress, Recording } from './types';

const api = {
  // System
  getSystemInfo: () => ipcRenderer.invoke('system:info'),
  openExternal: (url: string) => ipcRenderer.invoke('system:open-external', url),
  revealFile: (filePath: string) => ipcRenderer.invoke('system:reveal-file', filePath),
  chooseFolder: () => ipcRenderer.invoke('system:choose-folder'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  restoreWindow: () => ipcRenderer.invoke('window:restore'),
  setAlwaysOnTop: (flag: boolean) => ipcRenderer.invoke('window:toggle-always-on-top', flag),

  // Settings
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> => ipcRenderer.invoke('settings:update', patch),

  // Folders
  listFolders: () => ipcRenderer.invoke('folders:list'),
  createFolder: (name: string, color?: string) => ipcRenderer.invoke('folders:create', name, color),
  updateFolder: (id: string, patch: { name?: string; color?: string }) => ipcRenderer.invoke('folders:update', id, patch),
  deleteFolder: (id: string) => ipcRenderer.invoke('folders:delete', id),

  // Recordings
  listRecordings: (): Promise<Recording[]> => ipcRenderer.invoke('recordings:list'),
  getRecording: (id: string): Promise<Recording | null> => ipcRenderer.invoke('recordings:get', id),
  updateRecording: (id: string, patch: Partial<Recording>): Promise<Recording | null> => ipcRenderer.invoke('recordings:update', id, patch),
  deleteRecording: (id: string, deleteFiles = true): Promise<boolean> => ipcRenderer.invoke('recordings:delete', id, deleteFiles),
  searchRecordings: (query: string) => ipcRenderer.invoke('recordings:search', query),
  getStorageStats: () => ipcRenderer.invoke('recordings:stats'),

  // Capture & Disk-streaming Recorder
  getCaptureSources: (): Promise<CaptureSource[]> => ipcRenderer.invoke('capture:sources'),
  setSelectedSource: (sourceId: string | null, systemAudio = true) => ipcRenderer.invoke('capture:set-selected-source', sourceId, systemAudio),
  startRecorderSession: (payload: { title?: string; sourceType?: 'screen' | 'camera' | 'audio'; ext?: string }) =>
    ipcRenderer.invoke('recorder:start', payload),
  writeRecorderChunk: (sessionId: string, chunk: Uint8Array) => ipcRenderer.invoke('recorder:chunk', sessionId, chunk),
  finishRecorderSession: (sessionId: string, durationSeconds: number, titleOverride?: string, folderId?: string | null): Promise<Recording> =>
    ipcRenderer.invoke('recorder:finish', sessionId, durationSeconds, titleOverride, folderId),
  cancelRecorderSession: (sessionId: string) => ipcRenderer.invoke('recorder:cancel', sessionId),

  // Imports
  pickImportFiles: (): Promise<string[]> => ipcRenderer.invoke('import:pick-files'),
  importFiles: (filePaths: string[], folderId?: string | null): Promise<Recording[]> => ipcRenderer.invoke('import:files', filePaths, folderId),
  importUrl: (url: string, folderId?: string | null): Promise<Recording> => ipcRenderer.invoke('import:url', url, folderId),

  // Transcription
  startTranscription: (recordingId: string, options?: { language?: string; task?: 'transcribe' | 'translate' }): Promise<Recording> =>
    ipcRenderer.invoke('transcribe:start', recordingId, options),
  cancelTranscription: (recordingId: string) => ipcRenderer.invoke('transcribe:cancel', recordingId),

  // AI
  generateSummary: (recordingId: string): Promise<Recording> => ipcRenderer.invoke('ai:summarize', recordingId),
  askRecording: (recordingId: string, question: string) => ipcRenderer.invoke('ai:ask', recordingId, question),
  clearChat: (recordingId: string): Promise<Recording> => ipcRenderer.invoke('ai:clear-chat', recordingId),
  extractKeyframes: (recordingId: string, count = 8): Promise<Recording> => ipcRenderer.invoke('ai:extract-keyframes', recordingId, count),
  analyzeVisuals: (recordingId: string): Promise<Recording> => ipcRenderer.invoke('ai:analyze-visuals', recordingId),
  testOllama: (url: string) => ipcRenderer.invoke('ai:test-ollama', url),

  // Media Edit & Export
  trimMedia: (recordingId: string, startSec: number, endSec: number, saveAsCopy = true, reencode = true): Promise<Recording> =>
    ipcRenderer.invoke('media:trim', recordingId, startSec, endSec, saveAsCopy, reencode),
  cutSegments: (recordingId: string, keepRanges: Array<{ start: number; end: number }>): Promise<Recording> =>
    ipcRenderer.invoke('media:cut-segments', recordingId, keepRanges),
  exportMedia: (recordingId: string, options: {
    format: 'mp4' | 'webm' | 'mp3' | 'wav' | 'gif';
    quality: 'high' | 'medium' | 'compact';
    maxHeight?: number;
    burnSubtitles?: boolean;
  }): Promise<string | null> => ipcRenderer.invoke('export:media', recordingId, options),
  exportDocument: (recordingId: string, format: 'txt' | 'srt' | 'vtt' | 'md' | 'json' | 'docx' | 'pdf' | 'html'): Promise<string | null> =>
    ipcRenderer.invoke('export:document', recordingId, format),

  // Share
  toggleShare: (recordingId: string, enable: boolean) => ipcRenderer.invoke('share:toggle', recordingId, enable),
  getShareUrl: (recordingId: string) => ipcRenderer.invoke('share:get-url', recordingId),

  // Events
  onJobProgress: (cb: (progress: JobProgress) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, progress: JobProgress) => cb(progress);
    ipcRenderer.on('job:progress', handler);
    return () => { ipcRenderer.removeListener('job:progress', handler); };
  },
  onHotkeyToggleRecord: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('hotkey:toggle-record', handler);
    return () => { ipcRenderer.removeListener('hotkey:toggle-record', handler); };
  },
  onHotkeyPauseResume: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('hotkey:pause-resume', handler);
    return () => { ipcRenderer.removeListener('hotkey:pause-resume', handler); };
  },
};

contextBridge.exposeInMainWorld('screenvault', api);

export type ScreenVaultAPI = typeof api;
