import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  protocol,
  session,
  shell,
  systemPreferences,
  Tray,
} from 'electron';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { LocalDatabase } from './database';
import {
  checkFfmpegAvailable,
  convertMedia,
  cutAndConcatSegments,
  extractKeyframes,
  extractWaveformPeaks,
  generateThumbnail,
  probeMedia,
  remuxWebmWithDuration,
  trimMedia,
} from './ffmpegService';
import { cancelTranscription, runTranscription } from './transcriptionWorker';
import { analyzeVisualFrames, askRecording, generateAiSummary } from './aiService';
import {
  generateDocxFile,
  generateInteractiveHtml,
  generateJson,
  generateMarkdown,
  generatePdfFile,
  generateSrt,
  generateTxt,
  generateVtt,
} from './exportService';
import { LocalShareServer } from './shareServer';
import { detectMediaType, downloadFromUrl, hasYtDlp, isSupportedMediaFile } from './importService';
import { AppSettings, CaptureSource, JobProgress, Recording } from './types';

// Must be called before app is ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let db: LocalDatabase;
let shareServer: LocalShareServer;
let selectedDisplaySourceId: string | null = null;
let includeSystemAudioInNextCapture = true;

interface ActiveStreamWriter {
  sessionId: string;
  filePath: string;
  stream: fs.WriteStream;
  title: string;
  sourceType: 'screen' | 'camera' | 'audio';
  startedAt: number;
  bytesWritten: number;
}

const activeRecordings = new Map<string, ActiveStreamWriter>();

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
    '.flac': 'audio/flac',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  return map[ext] || 'application/octet-stream';
}

function sendProgress(progress: JobProgress) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('job:progress', progress);
  }
}

function registerMediaProtocol() {
  protocol.handle('media', async (request) => {
    try {
      const url = new URL(request.url);
      const rawPath = url.searchParams.get('path') || decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      const filePath = path.normalize(rawPath);

      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('File not found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      const total = stat.size;
      const mime = getMimeType(filePath);
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        const start = match?.[1] ? parseInt(match[1], 10) : 0;
        const end = match?.[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        if (start >= total || end < start) {
          return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
        }
        const chunkSize = end - start + 1;
        const nodeStream = fs.createReadStream(filePath, { start, end });
        const webStream = new ReadableStream({
          start(controller) {
            nodeStream.on('data', (chunk) => controller.enqueue(new Uint8Array(Buffer.from(chunk))));
            nodeStream.on('end', () => controller.close());
            nodeStream.on('error', (err) => controller.error(err));
          },
          cancel() {
            nodeStream.destroy();
          },
        });
        return new Response(webStream, {
          status: 206,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
          },
        });
      }

      const nodeStream = fs.createReadStream(filePath);
      const webStream = new ReadableStream({
        start(controller) {
          nodeStream.on('data', (chunk) => controller.enqueue(new Uint8Array(Buffer.from(chunk))));
          nodeStream.on('end', () => controller.close());
          nodeStream.on('error', (err) => controller.error(err));
        },
        cancel() {
          nodeStream.destroy();
        },
      });
      return new Response(webStream, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Content-Length': String(total),
          'Accept-Ranges': 'bytes',
        },
      });
    } catch (err) {
      return new Response(`Media error: ${(err as Error).message}`, { status: 500 });
    }
  });
}

function getAppIcon(): Electron.NativeImage {
  const pngPath = path.join(__dirname, '..', 'assets', 'icon.png');
  const svgPath = path.join(__dirname, '..', 'assets', 'icon.svg');
  if (fs.existsSync(pngPath)) return nativeImage.createFromPath(pngPath);
  if (fs.existsSync(svgPath)) return nativeImage.createFromPath(svgPath);
  return nativeImage.createEmpty();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#07090f',
    title: 'ScreenVault',
    icon: getAppIcon(),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // External links open in system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production' && process.argv.includes('--dev')
    ? true
    : fs.existsSync(path.join(__dirname, '..', 'dist', 'index.html'))
      ? false
      : true;

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupTray() {
  try {
    const icon = getAppIcon().resize({ width: 16, height: 16 });
    tray = new Tray(icon);
    tray.setToolTip('ScreenVault — Free AI Screen Recorder');
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Open ScreenVault', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
      { label: 'Start / Stop Recording', click: () => mainWindow?.webContents.send('hotkey:toggle-record') },
      { label: 'Pause / Resume', click: () => mainWindow?.webContents.send('hotkey:pause-resume') },
      { type: 'separator' },
      { label: 'Open Recordings Folder', click: () => shell.openPath(db.getSettings().storageDir) },
      { type: 'separator' },
      { label: 'Quit ScreenVault', click: () => app.quit() },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
  } catch (err) {
    console.warn('Tray initialization skipped:', err);
  }
}

function registerGlobalHotkeys() {
  globalShortcut.unregisterAll();
  const hotkeys = db.getSettings().hotkeys;
  try {
    if (hotkeys.toggleRecord) {
      globalShortcut.register(hotkeys.toggleRecord, () => {
        mainWindow?.webContents.send('hotkey:toggle-record');
      });
    }
    if (hotkeys.pauseResume) {
      globalShortcut.register(hotkeys.pauseResume, () => {
        mainWindow?.webContents.send('hotkey:pause-resume');
      });
    }
  } catch (err) {
    console.warn('Failed to register global shortcut:', err);
  }
}

function setupPermissionsAndDisplayHandler() {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['media', 'mediaKeySystem', 'display-capture', 'audioCapture', 'notifications', 'clipboard-read', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        if (!sources.length) {
          callback({});
          return;
        }
        const chosen = (selectedDisplaySourceId && sources.find((s) => s.id === selectedDisplaySourceId)) || sources[0];
        const response: any = { video: chosen };
        if (includeSystemAudioInNextCapture) {
          response.audio = 'loopback';
        }
        callback(response);
      } catch (err) {
        console.error('DisplayMedia handler error:', err);
        callback({});
      }
    },
    { useSystemPicker: false }
  );
}

async function finalizeAndIndexMedia(params: {
  filePath: string;
  title: string;
  sourceType: Recording['sourceType'];
  sourceUrl?: string;
  durationHint?: number;
  folderId?: string | null;
  tags?: string[];
  autoRemux?: boolean;
}): Promise<Recording> {
  const paths = db.getStoragePaths();
  let finalPath = params.filePath;

  // Remux WebM recorded by MediaRecorder so duration metadata & seeking are exact
  if (params.autoRemux && path.extname(params.filePath).toLowerCase() === '.webm') {
    const remuxPath = params.filePath.replace(/\.webm$/i, '-fixed.webm');
    try {
      await remuxWebmWithDuration(params.filePath, remuxPath);
      if (fs.existsSync(remuxPath) && fs.statSync(remuxPath).size > 0) {
        fs.unlinkSync(params.filePath);
        fs.renameSync(remuxPath, params.filePath);
        finalPath = params.filePath;
      }
    } catch (err) {
      console.warn('WebM remux skipped:', err);
      if (fs.existsSync(remuxPath)) fs.unlinkSync(remuxPath);
    }
  }

  const probe = await probeMedia(finalPath);
  const mediaType = probe.hasVideo ? detectMediaType(finalPath) : 'audio';
  const duration = probe.duration > 0 ? probe.duration : params.durationHint || 0;
  const recId = uuidv4();

  let thumbnailPath: string | null = null;
  if (mediaType === 'video') {
    const thumbOut = path.join(paths.thumbnails, `${recId}.jpg`);
    thumbnailPath = await generateThumbnail(finalPath, thumbOut, Math.min(2, duration / 3));
  }

  let waveformPeaks: number[] = [];
  if (probe.hasAudio) {
    waveformPeaks = await extractWaveformPeaks(finalPath, 140);
  }

  const recording = db.createRecording({
    id: recId,
    title: params.title,
    description: '',
    mediaPath: finalPath,
    thumbnailPath,
    mediaType,
    sourceType: params.sourceType,
    sourceUrl: params.sourceUrl,
    duration,
    fileSize: probe.fileSize,
    width: probe.width,
    height: probe.height,
    fps: probe.fps,
    hasAudio: probe.hasAudio,
    codec: probe.codec,
    folderId: params.folderId ?? null,
    tags: params.tags || [],
    starred: false,
    trashed: false,
    language: db.getSettings().defaultLanguage || 'auto',
    transcript: [],
    speakers: { speaker_1: 'Speaker 1' },
    transcriptionStatus: 'idle',
    aiSummary: null,
    aiStatus: 'idle',
    keyframes: [],
    waveformPeaks,
    chatHistory: [],
    bookmarks: [],
    notes: '',
    shareToken: null,
    shareEnabled: false,
  });

  // Optional auto-convert to MP4 in background if enabled
  const settings = db.getSettings();
  if (settings.autoConvertMp4 && mediaType === 'video' && path.extname(finalPath).toLowerCase() === '.webm') {
    const mp4Path = finalPath.replace(/\.webm$/i, '.mp4');
    convertMedia(finalPath, mp4Path, { format: 'mp4', quality: 'high', durationHint: duration, hasAudio: probe.hasAudio })
      .then(async () => {
        const mp4Probe = await probeMedia(mp4Path);
        db.updateRecording(recId, { mediaPath: mp4Path, fileSize: mp4Probe.fileSize, codec: mp4Probe.codec });
      })
      .catch((err) => console.warn('Auto MP4 conversion failed:', err));
  }

  return recording;
}

function registerIpcHandlers() {
  // System & diagnostics
  ipcMain.handle('system:info', async () => {
    const ffmpegStatus = checkFfmpegAvailable();
    const ytdlp = await hasYtDlp();
    let macScreenStatus = 'granted';
    let macMicStatus = 'granted';
    let macCamStatus = 'granted';
    if (process.platform === 'darwin') {
      try {
        macScreenStatus = systemPreferences.getMediaAccessStatus('screen');
        macMicStatus = systemPreferences.getMediaAccessStatus('microphone');
        macCamStatus = systemPreferences.getMediaAccessStatus('camera');
      } catch {
        // ignore
      }
    }
    return {
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      appVersion: app.getVersion(),
      ffmpeg: ffmpegStatus,
      ytdlp,
      permissions: { screen: macScreenStatus, microphone: macMicStatus, camera: macCamStatus },
      storage: db.getStorageStats(),
    };
  });

  ipcMain.handle('system:open-external', (_e, url: string) => shell.openExternal(url));
  ipcMain.handle('system:reveal-file', (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) shell.showItemInFolder(filePath);
    else shell.openPath(db.getSettings().storageDir);
  });
  ipcMain.handle('system:choose-folder', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    return res.canceled ? null : res.filePaths[0];
  });

  // Window controls for HUD/recording
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:restore', () => { mainWindow?.restore(); mainWindow?.show(); mainWindow?.focus(); });
  ipcMain.handle('window:toggle-always-on-top', (_e, flag: boolean) => mainWindow?.setAlwaysOnTop(flag));

  // Settings
  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const updated = db.updateSettings(patch);
    registerGlobalHotkeys();
    return updated;
  });

  // Folders
  ipcMain.handle('folders:list', () => db.getFolders());
  ipcMain.handle('folders:create', (_e, name: string, color?: string) => db.createFolder(name, color));
  ipcMain.handle('folders:update', (_e, id: string, patch: { name?: string; color?: string }) => db.updateFolder(id, patch));
  ipcMain.handle('folders:delete', (_e, id: string) => db.deleteFolder(id));

  // Recordings
  ipcMain.handle('recordings:list', () => db.getRecordings());
  ipcMain.handle('recordings:get', (_e, id: string) => db.getRecording(id));
  ipcMain.handle('recordings:update', (_e, id: string, patch: Partial<Recording>) => db.updateRecording(id, patch));
  ipcMain.handle('recordings:delete', (_e, id: string, deleteFiles = true) => db.deleteRecording(id, deleteFiles));
  ipcMain.handle('recordings:search', (_e, query: string) => db.searchRecordings(query));
  ipcMain.handle('recordings:stats', () => db.getStorageStats());

  // Capture sources
  ipcMain.handle('capture:sources', async (): Promise<CaptureSource[]> => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 420, height: 240 },
      fetchWindowIcons: true,
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnailDataUrl: s.thumbnail.toDataURL(),
      appIconDataUrl: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : undefined,
    }));
  });

  ipcMain.handle('capture:set-selected-source', (_e, sourceId: string | null, systemAudio = true) => {
    selectedDisplaySourceId = sourceId;
    includeSystemAudioInNextCapture = systemAudio;
    return true;
  });

  // Unlimited disk-streaming recording
  ipcMain.handle('recorder:start', (_e, payload: { title?: string; sourceType?: 'screen' | 'camera' | 'audio'; ext?: string }) => {
    const paths = db.getStoragePaths();
    const sessionId = uuidv4();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const ext = payload.ext || 'webm';
    const title = payload.title?.trim() || `${payload.sourceType === 'audio' ? 'Voice Note' : payload.sourceType === 'camera' ? 'Camera Recording' : 'Screen Recording'} ${timestamp.replace('T', ' ')}`;
    const safePrefix = title.replace(/[^a-zA-Z0-9_\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 48) || 'recording';
    const filePath = path.join(paths.root, `${safePrefix}-${sessionId.slice(0, 6)}.${ext}`);
    const stream = fs.createWriteStream(filePath);

    activeRecordings.set(sessionId, {
      sessionId,
      filePath,
      stream,
      title,
      sourceType: payload.sourceType || 'screen',
      startedAt: Date.now(),
      bytesWritten: 0,
    });

    if (db.getSettings().hideMainOnRecord) {
      mainWindow?.minimize();
    }

    return { sessionId, filePath, title };
  });

  ipcMain.handle('recorder:chunk', async (_e, sessionId: string, chunk: Uint8Array) => {
    const writer = activeRecordings.get(sessionId);
    if (!writer) return false;
    const buf = Buffer.from(chunk);
    writer.bytesWritten += buf.length;
    return new Promise<boolean>((resolve) => {
      if (!writer.stream.write(buf)) {
        writer.stream.once('drain', () => resolve(true));
      } else {
        resolve(true);
      }
    });
  });

  ipcMain.handle('recorder:finish', async (_e, sessionId: string, durationSeconds: number, titleOverride?: string, folderId?: string | null) => {
    const writer = activeRecordings.get(sessionId);
    if (!writer) throw new Error('Recording session not found');
    activeRecordings.delete(sessionId);

    await new Promise<void>((resolve, reject) => {
      writer.stream.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });

    if (db.getSettings().hideMainOnRecord && mainWindow) {
      mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }

    const recording = await finalizeAndIndexMedia({
      filePath: writer.filePath,
      title: titleOverride?.trim() || writer.title,
      sourceType: writer.sourceType,
      durationHint: durationSeconds,
      folderId: folderId ?? null,
      autoRemux: true,
    });

    return recording;
  });

  ipcMain.handle('recorder:cancel', async (_e, sessionId: string) => {
    const writer = activeRecordings.get(sessionId);
    if (!writer) return false;
    activeRecordings.delete(sessionId);
    writer.stream.destroy();
    try {
      if (fs.existsSync(writer.filePath)) fs.unlinkSync(writer.filePath);
    } catch {
      // ignore
    }
    if (db.getSettings().hideMainOnRecord && mainWindow) {
      mainWindow.restore();
      mainWindow.show();
    }
    return true;
  });

  // Import local files
  ipcMain.handle('import:pick-files', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media Files', extensions: ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('import:files', async (_e, filePaths: string[], folderId?: string | null) => {
    const imported: Recording[] = [];
    const paths = db.getStoragePaths();
    for (let i = 0; i < filePaths.length; i++) {
      const src = filePaths[i];
      if (!src || !fs.existsSync(src) || !isSupportedMediaFile(src)) continue;
      const baseName = path.basename(src, path.extname(src));
      const destName = `${baseName.replace(/[^a-zA-Z0-9_\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 48) || 'import'}-${uuidv4().slice(0, 6)}${path.extname(src)}`;
      const destPath = path.join(paths.root, destName);
      sendProgress({ jobId: `import-${i}`, type: 'import', percent: Math.round(((i + 0.3) / filePaths.length) * 100), message: `Importing ${baseName}...`, status: 'running' });
      fs.copyFileSync(src, destPath);
      const rec = await finalizeAndIndexMedia({
        filePath: destPath,
        title: baseName,
        sourceType: 'import',
        folderId: folderId ?? null,
      });
      imported.push(rec);
    }
    sendProgress({ jobId: 'import-all', type: 'import', percent: 100, message: `Imported ${imported.length} file(s)`, status: 'done' });
    return imported;
  });

  ipcMain.handle('import:url', async (_e, url: string, folderId?: string | null) => {
    const jobId = `import-url-${uuidv4().slice(0, 6)}`;
    try {
      const paths = db.getStoragePaths();
      const dl = await downloadFromUrl(url, paths.root, (percent, message) => {
        sendProgress({ jobId, type: 'import', percent, message, status: 'running' });
      });
      const rec = await finalizeAndIndexMedia({
        filePath: dl.filePath,
        title: dl.title,
        sourceType: 'url',
        sourceUrl: dl.sourceUrl,
        folderId: folderId ?? null,
      });
      sendProgress({ jobId, recordingId: rec.id, type: 'import', percent: 100, message: 'URL import complete!', status: 'done' });
      return rec;
    } catch (err) {
      sendProgress({ jobId, type: 'import', percent: 0, message: (err as Error).message, status: 'error', error: (err as Error).message });
      throw err;
    }
  });

  // Transcription (offline Whisper or cloud API)
  ipcMain.handle('transcribe:start', async (_e, recordingId: string, options?: { language?: string; task?: 'transcribe' | 'translate' }) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const jobId = `transcribe-${recordingId}`;
    db.updateRecording(recordingId, { transcriptionStatus: 'processing', transcriptionError: undefined });

    try {
      const result = await runTranscription(
        rec,
        db.getSettings(),
        db.getStoragePaths().temp,
        { jobId, language: options?.language, task: options?.task },
        (percent, message) => {
          sendProgress({ jobId, recordingId, type: 'transcribe', percent, message, status: 'running' });
        }
      );

      const updated = db.updateRecording(recordingId, {
        transcript: result.segments,
        speakers: result.speakers,
        language: result.language,
        transcriptionStatus: 'done',
        transcriptionError: undefined,
      });

      sendProgress({ jobId, recordingId, type: 'transcribe', percent: 100, message: `Transcribed ${result.segments.length} segments!`, status: 'done' });
      return updated;
    } catch (err) {
      const msg = (err as Error).message;
      db.updateRecording(recordingId, { transcriptionStatus: 'error', transcriptionError: msg });
      sendProgress({ jobId, recordingId, type: 'transcribe', percent: 0, message: msg, status: 'error', error: msg });
      throw err;
    }
  });

  ipcMain.handle('transcribe:cancel', (_e, recordingId: string) => {
    cancelTranscription(`transcribe-${recordingId}`);
    db.updateRecording(recordingId, { transcriptionStatus: 'idle' });
    return true;
  });

  // AI Summary, Chat & Visual Keyframes
  ipcMain.handle('ai:summarize', async (_e, recordingId: string) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const jobId = `ai-${recordingId}`;
    db.updateRecording(recordingId, { aiStatus: 'processing', aiError: undefined });
    sendProgress({ jobId, recordingId, type: 'ai', percent: 25, message: 'Generating AI summary, chapters & action items...', status: 'running' });

    try {
      const summary = await generateAiSummary(rec, db.getSettings());
      const updated = db.updateRecording(recordingId, {
        aiSummary: summary,
        aiStatus: 'done',
        tags: rec.tags.length ? rec.tags : summary.topics.slice(0, 4),
      });
      sendProgress({ jobId, recordingId, type: 'ai', percent: 100, message: 'AI Summary ready!', status: 'done' });
      return updated;
    } catch (err) {
      const msg = (err as Error).message;
      db.updateRecording(recordingId, { aiStatus: 'error', aiError: msg });
      sendProgress({ jobId, recordingId, type: 'ai', percent: 0, message: msg, status: 'error', error: msg });
      throw err;
    }
  });

  ipcMain.handle('ai:ask', async (_e, recordingId: string, question: string) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const userMsg = {
      id: `msg-${uuidv4().slice(0, 8)}`,
      role: 'user' as const,
      content: question,
      createdAt: new Date().toISOString(),
    };
    const reply = await askRecording(rec, question, rec.chatHistory || [], db.getSettings());
    const nextHistory = [...(rec.chatHistory || []), userMsg, reply];
    const updated = db.updateRecording(recordingId, { chatHistory: nextHistory });
    return { recording: updated, reply };
  });

  ipcMain.handle('ai:clear-chat', (_e, recordingId: string) => {
    return db.updateRecording(recordingId, { chatHistory: [] });
  });

  ipcMain.handle('ai:extract-keyframes', async (_e, recordingId: string, count = 8) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    if (rec.mediaType !== 'video') throw new Error('Keyframes are only available for video recordings.');
    const jobId = `kf-${recordingId}`;
    const outDir = path.join(db.getStoragePaths().keyframes, recordingId);
    const keyframes = await extractKeyframes(rec.mediaPath, outDir, rec.duration, count, (percent, message) => {
      sendProgress({ jobId, recordingId, type: 'keyframes', percent, message, status: 'running' });
    });
    const updated = db.updateRecording(recordingId, { keyframes });
    sendProgress({ jobId, recordingId, type: 'keyframes', percent: 100, message: `Extracted ${keyframes.length} frames`, status: 'done' });
    return updated;
  });

  ipcMain.handle('ai:analyze-visuals', async (_e, recordingId: string) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const visualAnalysis = await analyzeVisualFrames(rec, db.getSettings());
    const currentSummary = rec.aiSummary || {
      tldr: `Visual analysis for ${rec.title}`,
      overview: visualAnalysis,
      keyPoints: [],
      actionItems: [],
      decisions: [],
      questions: [],
      chapters: [],
      topics: [],
      meetingMinutes: '',
      sentiment: 'neutral' as const,
      generatedAt: new Date().toISOString(),
      provider: db.getSettings().aiProvider,
    };
    return db.updateRecording(recordingId, { aiSummary: { ...currentSummary, visualAnalysis } });
  });

  // Trimming & Cutting
  ipcMain.handle('media:trim', async (_e, recordingId: string, startSec: number, endSec: number, saveAsCopy = true, reencode = true) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const paths = db.getStoragePaths();
    const ext = path.extname(rec.mediaPath) || '.webm';
    const outPath = path.join(paths.root, `${path.basename(rec.mediaPath, ext)}-trim-${Date.now()}${ext}`);
    const jobId = `trim-${recordingId}`;

    await trimMedia(rec.mediaPath, outPath, startSec, endSec, reencode, (percent, message) => {
      sendProgress({ jobId, recordingId, type: 'trim', percent, message, status: 'running' });
    });

    if (saveAsCopy) {
      const copy = await finalizeAndIndexMedia({
        filePath: outPath,
        title: `${rec.title} (Trimmed)`,
        sourceType: rec.sourceType,
        folderId: rec.folderId,
        tags: rec.tags,
      });
      // Shift transcript segments inside the trimmed window
      const trimmedTranscript = (rec.transcript || [])
        .filter((s) => s.end >= startSec && s.start <= endSec)
        .map((s) => ({
          ...s,
          start: Math.max(0, Math.round((s.start - startSec) * 100) / 100),
          end: Math.max(0.1, Math.round((Math.min(endSec, s.end) - startSec) * 100) / 100),
        }));
      const updatedCopy = db.updateRecording(copy.id, { transcript: trimmedTranscript, speakers: rec.speakers });
      sendProgress({ jobId, recordingId, type: 'trim', percent: 100, message: 'Trimmed copy saved!', status: 'done' });
      return updatedCopy;
    }

    // Replace original
    fs.unlinkSync(rec.mediaPath);
    fs.renameSync(outPath, rec.mediaPath);
    const probe = await probeMedia(rec.mediaPath);
    const peaks = probe.hasAudio ? await extractWaveformPeaks(rec.mediaPath, 140) : [];
    const updated = db.updateRecording(recordingId, {
      duration: probe.duration,
      fileSize: probe.fileSize,
      waveformPeaks: peaks,
    });
    sendProgress({ jobId, recordingId, type: 'trim', percent: 100, message: 'Recording trimmed!', status: 'done' });
    return updated;
  });

  ipcMain.handle('media:cut-segments', async (_e, recordingId: string, keepRanges: Array<{ start: number; end: number }>) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const paths = db.getStoragePaths();
    const ext = path.extname(rec.mediaPath) || '.mp4';
    const outPath = path.join(paths.root, `${path.basename(rec.mediaPath, ext)}-edited-${Date.now()}${ext}`);
    const jobId = `cut-${recordingId}`;

    await cutAndConcatSegments(rec.mediaPath, outPath, keepRanges, paths.temp, (percent, message) => {
      sendProgress({ jobId, recordingId, type: 'trim', percent, message, status: 'running' });
    });

    const edited = await finalizeAndIndexMedia({
      filePath: outPath,
      title: `${rec.title} (Edited)`,
      sourceType: rec.sourceType,
      folderId: rec.folderId,
      tags: rec.tags,
    });
    sendProgress({ jobId, recordingId, type: 'trim', percent: 100, message: 'Edited video saved!', status: 'done' });
    return edited;
  });

  // Export media (MP4, WebM, GIF, MP3, WAV) with optional burned-in subtitles
  ipcMain.handle('export:media', async (_e, recordingId: string, options: {
    format: 'mp4' | 'webm' | 'mp3' | 'wav' | 'gif';
    quality: 'high' | 'medium' | 'compact';
    maxHeight?: number;
    burnSubtitles?: boolean;
  }) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const safeTitle = rec.title.replace(/[^a-zA-Z0-9_\- ]+/g, '').trim() || 'recording';
    const saveRes = await dialog.showSaveDialog({
      defaultPath: path.join(db.getStoragePaths().exports, `${safeTitle}.${options.format}`),
      filters: [{ name: options.format.toUpperCase(), extensions: [options.format] }],
    });
    if (saveRes.canceled || !saveRes.filePath) return null;

    let tempSrt: string | undefined;
    const jobId = `export-${recordingId}`;
    try {
      if (options.burnSubtitles && rec.transcript.length) {
        tempSrt = path.join(db.getStoragePaths().temp, `burn-${rec.id}-${Date.now()}.srt`);
        fs.writeFileSync(tempSrt, generateSrt(rec), 'utf-8');
      }

      await convertMedia(
        rec.mediaPath,
        saveRes.filePath,
        {
          format: options.format,
          quality: options.quality,
          maxHeight: options.maxHeight,
          durationHint: rec.duration,
          subtitleSrtPath: tempSrt,
          hasAudio: rec.hasAudio,
        },
        (percent, message) => sendProgress({ jobId, recordingId, type: 'export', percent, message, status: 'running' })
      );

      sendProgress({ jobId, recordingId, type: 'export', percent: 100, message: `Exported ${options.format.toUpperCase()}!`, status: 'done' });
      return saveRes.filePath;
    } finally {
      if (tempSrt && fs.existsSync(tempSrt)) fs.unlinkSync(tempSrt);
    }
  });

  // Export transcripts & meeting notes (TXT, SRT, VTT, MD, JSON, DOCX, PDF, HTML)
  ipcMain.handle('export:document', async (_e, recordingId: string, format: 'txt' | 'srt' | 'vtt' | 'md' | 'json' | 'docx' | 'pdf' | 'html') => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const safeTitle = rec.title.replace(/[^a-zA-Z0-9_\- ]+/g, '').trim() || 'recording';
    const saveRes = await dialog.showSaveDialog({
      defaultPath: path.join(db.getStoragePaths().exports, `${safeTitle}.${format}`),
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (saveRes.canceled || !saveRes.filePath) return null;

    if (format === 'txt') fs.writeFileSync(saveRes.filePath, generateTxt(rec), 'utf-8');
    else if (format === 'srt') fs.writeFileSync(saveRes.filePath, generateSrt(rec), 'utf-8');
    else if (format === 'vtt') fs.writeFileSync(saveRes.filePath, generateVtt(rec), 'utf-8');
    else if (format === 'md') fs.writeFileSync(saveRes.filePath, generateMarkdown(rec), 'utf-8');
    else if (format === 'json') fs.writeFileSync(saveRes.filePath, generateJson(rec), 'utf-8');
    else if (format === 'docx') await generateDocxFile(rec, saveRes.filePath);
    else if (format === 'pdf') await generatePdfFile(rec, saveRes.filePath);
    else if (format === 'html') fs.writeFileSync(saveRes.filePath, generateInteractiveHtml(rec), 'utf-8');

    return saveRes.filePath;
  });

  // Instant LAN Share Links
  ipcMain.handle('share:toggle', async (_e, recordingId: string, enable: boolean) => {
    const rec = db.getRecording(recordingId);
    if (!rec) throw new Error('Recording not found');
    const token = rec.shareToken || uuidv4().replace(/-/g, '').slice(0, 12);
    const updated = db.updateRecording(recordingId, { shareEnabled: enable, shareToken: token });
    if (enable) {
      const urls = await shareServer.getShareUrl(token);
      return { recording: updated, ...urls };
    }
    return { recording: updated, url: null, localUrl: null, port: 0 };
  });

  ipcMain.handle('share:get-url', async (_e, recordingId: string) => {
    const rec = db.getRecording(recordingId);
    if (!rec || !rec.shareEnabled || !rec.shareToken) return null;
    return shareServer.getShareUrl(rec.shareToken);
  });

  // Test Ollama connection
  ipcMain.handle('ai:test-ollama', async (_e, url: string) => {
    try {
      const res = await fetch(`${(url || 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/tags`);
      if (!res.ok) return { ok: false, models: [], error: `HTTP ${res.status}` };
      const data = await res.json() as any;
      const models = Array.isArray(data.models) ? data.models.map((m: any) => m.name) : [];
      return { ok: true, models };
    } catch (err) {
      return { ok: false, models: [], error: (err as Error).message };
    }
  });
}

app.whenReady().then(() => {
  db = new LocalDatabase();
  shareServer = new LocalShareServer(db);
  registerMediaProtocol();
  setupPermissionsAndDisplayHandler();
  registerIpcHandlers();
  createWindow();
  setupTray();
  registerGlobalHotkeys();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  shareServer?.stop();
  for (const writer of activeRecordings.values()) {
    try { writer.stream.end(); } catch { /* ignore */ }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
