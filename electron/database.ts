import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { v4 as uuidv4 } from 'uuid';
import { AppSettings, DatabaseSchema, Folder, Recording } from './types';

function getDefaultStorageDir(): string {
  try {
    return path.join(app.getPath('videos'), 'ScreenVault');
  } catch {
    return path.join(app.getPath('userData'), 'recordings');
  }
}

export function getDefaultSettings(): AppSettings {
  return {
    storageDir: getDefaultStorageDir(),
    defaultResolution: '1080p',
    defaultFps: 30,
    defaultFormat: 'webm',
    includeSystemAudio: true,
    includeMic: true,
    includeCamera: false,
    countdownSeconds: 3,
    autoTranscribe: false,
    autoSummarize: true,
    autoConvertMp4: false,
    hideMainOnRecord: false,
    showRecordingHud: true,
    whisperModel: 'onnx-community/whisper-base',
    defaultLanguage: 'auto',
    transcriptionProvider: 'local',
    transcriptionApiKey: '',
    transcriptionBaseUrl: 'https://api.openai.com/v1',
    transcriptionModel: 'whisper-1',
    aiProvider: 'local',
    ollamaUrl: 'http://127.0.0.1:11434',
    ollamaModel: 'llama3.2',
    aiApiKey: '',
    aiBaseUrl: 'https://api.openai.com/v1',
    aiModel: 'gpt-4o-mini',
    speakerDiarization: true,
    hotkeys: {
      toggleRecord: 'CommandOrControl+Shift+R',
      pauseResume: 'CommandOrControl+Shift+P',
    },
  };
}

export class LocalDatabase {
  private dbPath: string;
  private data: DatabaseSchema;

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.dbPath = path.join(userData, 'screenvault-db.json');
    this.data = this.load();
    this.ensureDirectories();
  }

  private ensureDirectories() {
    try {
      fs.mkdirSync(this.data.settings.storageDir, { recursive: true });
      fs.mkdirSync(path.join(this.data.settings.storageDir, 'thumbnails'), { recursive: true });
      fs.mkdirSync(path.join(this.data.settings.storageDir, 'keyframes'), { recursive: true });
      fs.mkdirSync(path.join(this.data.settings.storageDir, 'exports'), { recursive: true });
      fs.mkdirSync(path.join(this.data.settings.storageDir, 'temp'), { recursive: true });
    } catch (err) {
      console.error('Failed to create storage directories:', err);
    }
  }

  private load(): DatabaseSchema {
    const defaults: DatabaseSchema = {
      version: 1,
      recordings: [],
      folders: [
        { id: 'folder-meetings', name: 'Meetings', color: '#6366f1', createdAt: new Date().toISOString() },
        { id: 'folder-tutorials', name: 'Tutorials', color: '#06b6d4', createdAt: new Date().toISOString() },
        { id: 'folder-demos', name: 'Product Demos', color: '#10b981', createdAt: new Date().toISOString() },
      ],
      settings: getDefaultSettings(),
    };

    try {
      if (fs.existsSync(this.dbPath)) {
        const raw = fs.readFileSync(this.dbPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        return {
          version: parsed.version || 1,
          recordings: Array.isArray(parsed.recordings) ? parsed.recordings : [],
          folders: Array.isArray(parsed.folders) ? parsed.folders : defaults.folders,
          settings: {
            ...getDefaultSettings(),
            ...(parsed.settings || {}),
            hotkeys: {
              ...getDefaultSettings().hotkeys,
              ...(parsed.settings?.hotkeys || {}),
            },
          },
        };
      }
    } catch (err) {
      console.error('Error loading DB, using defaults:', err);
    }
    return defaults;
  }

  private save() {
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  getSettings(): AppSettings {
    return { ...this.data.settings };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.data.settings = {
      ...this.data.settings,
      ...patch,
      hotkeys: {
        ...this.data.settings.hotkeys,
        ...(patch.hotkeys || {}),
      },
    };
    this.ensureDirectories();
    this.save();
    return this.getSettings();
  }

  getStoragePaths() {
    const root = this.data.settings.storageDir;
    this.ensureDirectories();
    return {
      root,
      thumbnails: path.join(root, 'thumbnails'),
      keyframes: path.join(root, 'keyframes'),
      exports: path.join(root, 'exports'),
      temp: path.join(root, 'temp'),
    };
  }

  getFolders(): Folder[] {
    return [...this.data.folders];
  }

  createFolder(name: string, color = '#6366f1'): Folder {
    const folder: Folder = {
      id: `folder-${uuidv4().slice(0, 8)}`,
      name: name.trim() || 'Untitled Folder',
      color,
      createdAt: new Date().toISOString(),
    };
    this.data.folders.push(folder);
    this.save();
    return folder;
  }

  updateFolder(id: string, patch: Partial<Pick<Folder, 'name' | 'color'>>): Folder | null {
    const idx = this.data.folders.findIndex((f) => f.id === id);
    if (idx === -1) return null;
    this.data.folders[idx] = { ...this.data.folders[idx], ...patch };
    this.save();
    return this.data.folders[idx];
  }

  deleteFolder(id: string): boolean {
    const before = this.data.folders.length;
    this.data.folders = this.data.folders.filter((f) => f.id !== id);
    this.data.recordings.forEach((r) => {
      if (r.folderId === id) r.folderId = null;
    });
    this.save();
    return this.data.folders.length < before;
  }

  getRecordings(): Recording[] {
    return [...this.data.recordings].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getRecording(id: string): Recording | null {
    return this.data.recordings.find((r) => r.id === id) || null;
  }

  getRecordingByShareToken(token: string): Recording | null {
    return this.data.recordings.find((r) => r.shareToken === token && r.shareEnabled && !r.trashed) || null;
  }

  createRecording(rec: Omit<Recording, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Recording {
    const now = new Date().toISOString();
    const record: Recording = {
      ...rec,
      id: rec.id || uuidv4(),
      createdAt: now,
      updatedAt: now,
    };
    this.data.recordings.unshift(record);
    this.save();
    return record;
  }

  updateRecording(id: string, patch: Partial<Recording>): Recording | null {
    const idx = this.data.recordings.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    this.data.recordings[idx] = {
      ...this.data.recordings[idx],
      ...patch,
      id: this.data.recordings[idx].id,
      updatedAt: new Date().toISOString(),
    };
    this.save();
    return this.data.recordings[idx];
  }

  deleteRecording(id: string, deleteFiles = true): boolean {
    const rec = this.getRecording(id);
    if (!rec) return false;
    if (deleteFiles) {
      const safeUnlink = (p?: string | null) => {
        if (!p) return;
        try {
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch (err) {
          console.warn('Could not delete file:', p, err);
        }
      };
      safeUnlink(rec.mediaPath);
      safeUnlink(rec.thumbnailPath);
      for (const kf of rec.keyframes || []) {
        safeUnlink(kf.path);
      }
      if (rec.keyframes?.length) {
        const kfDir = path.dirname(rec.keyframes[0].path);
        try {
          if (fs.existsSync(kfDir) && fs.readdirSync(kfDir).length === 0) {
            fs.rmdirSync(kfDir);
          }
        } catch {
          // ignore
        }
      }
    }
    this.data.recordings = this.data.recordings.filter((r) => r.id !== id);
    this.save();
    return true;
  }

  searchRecordings(query: string): Array<{ recording: Recording; matches: Array<{ type: string; snippet: string; timestamp?: number }> }> {
    const q = query.trim().toLowerCase();
    if (!q) {
      return this.getRecordings().filter((r) => !r.trashed).map((recording) => ({ recording, matches: [] }));
    }

    const results: Array<{ recording: Recording; matches: Array<{ type: string; snippet: string; timestamp?: number }> }> = [];

    for (const rec of this.getRecordings()) {
      if (rec.trashed) continue;
      const matches: Array<{ type: string; snippet: string; timestamp?: number }> = [];

      if (rec.title.toLowerCase().includes(q)) {
        matches.push({ type: 'title', snippet: rec.title });
      }
      if (rec.description?.toLowerCase().includes(q)) {
        matches.push({ type: 'description', snippet: rec.description });
      }
      if (rec.tags.some((t) => t.toLowerCase().includes(q))) {
        matches.push({ type: 'tag', snippet: rec.tags.join(', ') });
      }
      if (rec.notes?.toLowerCase().includes(q)) {
        matches.push({ type: 'notes', snippet: rec.notes.slice(0, 140) });
      }
      if (rec.aiSummary?.tldr?.toLowerCase().includes(q) || rec.aiSummary?.overview?.toLowerCase().includes(q)) {
        matches.push({ type: 'summary', snippet: rec.aiSummary.tldr || rec.aiSummary.overview.slice(0, 140) });
      }
      for (const seg of rec.transcript || []) {
        if (seg.text.toLowerCase().includes(q)) {
          matches.push({ type: 'transcript', snippet: seg.text, timestamp: seg.start });
          if (matches.length >= 6) break;
        }
      }

      if (matches.length > 0) {
        results.push({ recording: rec, matches });
      }
    }
    return results;
  }

  getStorageStats() {
    let totalBytes = 0;
    let totalDuration = 0;
    let activeCount = 0;
    let trashedCount = 0;

    for (const r of this.data.recordings) {
      totalBytes += r.fileSize || 0;
      totalDuration += r.duration || 0;
      if (r.trashed) trashedCount++;
      else activeCount++;
    }

    return {
      totalBytes,
      totalDuration,
      activeCount,
      trashedCount,
      storageDir: this.data.settings.storageDir,
    };
  }
}
