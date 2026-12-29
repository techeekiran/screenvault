import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { v4 as uuidv4 } from 'uuid';

const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac', '.wma']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v', '.flv', '.wmv']);

export function detectMediaType(filePath: string): 'video' | 'audio' {
  const ext = path.extname(filePath).toLowerCase();
  if (AUDIO_EXTS.has(ext)) return 'audio';
  return 'video';
}

export function isSupportedMediaFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return AUDIO_EXTS.has(ext) || VIDEO_EXTS.has(ext);
}

export function hasYtDlp(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn('yt-dlp', ['--version'], { windowsHide: true });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

function isPlatformVideoUrl(url: string): boolean {
  return /(youtube\.com|youtu\.be|vimeo\.com|loom\.com|dailymotion\.com|twitch\.tv|drive\.google\.com)/i.test(url);
}

export async function downloadFromUrl(
  rawUrl: string,
  destDir: string,
  onProgress?: (percent: number, message: string) => void
): Promise<{ filePath: string; title: string; sourceUrl: string }> {
  fs.mkdirSync(destDir, { recursive: true });
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }

  // If it's a YouTube/Vimeo/etc. link, try yt-dlp if installed on the system
  if (isPlatformVideoUrl(trimmed)) {
    const available = await hasYtDlp();
    if (!available) {
      throw new Error(
        'Direct URL downloading works immediately for .mp4, .webm, .mp3, .wav, and .m4a links. To import from YouTube/Vimeo/Loom links, install the free CLI tool "yt-dlp" on your system (e.g., winget install yt-dlp / brew install yt-dlp / pip install yt-dlp).'
      );
    }

    const outTemplate = path.join(destDir, `import-${uuidv4().slice(0, 8)}-%(title).60s.%(ext)s`);
    onProgress?.(10, 'Downloading media via yt-dlp...');
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(
        'yt-dlp',
        ['-f', 'best[ext=mp4]/best', '--no-playlist', '-o', outTemplate, trimmed],
        { windowsHide: true }
      );
      let stderr = '';
      proc.stdout?.on('data', (d) => {
        const line = d.toString();
        const m = line.match(/(\d+(?:\.\d+)?)%/);
        if (m) onProgress?.(Math.min(95, Math.round(parseFloat(m[1]))), `Downloading... ${m[1]}%`);
      });
      proc.stderr?.on('data', (d) => { stderr += d.toString(); });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`yt-dlp failed: ${stderr.slice(-300)}`));
      });
    });

    const files = fs.readdirSync(destDir)
      .map((f) => ({ name: f, full: path.join(destDir, f), mtime: fs.statSync(path.join(destDir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    if (!files.length) throw new Error('yt-dlp completed but no downloaded file was found.');
    return {
      filePath: files[0].full,
      title: path.basename(files[0].name, path.extname(files[0].name)).replace(/^import-[a-f0-9]+-/, ''),
      sourceUrl: trimmed,
    };
  }

  // Direct media download
  onProgress?.(5, 'Connecting to media URL...');
  const res = await fetch(trimmed);
  if (!res.ok) {
    throw new Error(`Failed to fetch URL (${res.status} ${res.statusText})`);
  }

  const contentType = res.headers.get('content-type') || '';
  const urlObj = new URL(trimmed);
  let ext = path.extname(urlObj.pathname).toLowerCase();
  if (!ext || (!VIDEO_EXTS.has(ext) && !AUDIO_EXTS.has(ext))) {
    if (contentType.includes('audio/mpeg')) ext = '.mp3';
    else if (contentType.includes('audio/wav')) ext = '.wav';
    else if (contentType.includes('audio/')) ext = '.m4a';
    else if (contentType.includes('webm')) ext = '.webm';
    else ext = '.mp4';
  }

  const rawBase = path.basename(urlObj.pathname, path.extname(urlObj.pathname)) || 'Imported Media';
  const safeBase = decodeURIComponent(rawBase).replace(/[^a-zA-Z0-9_\- ]+/g, ' ').trim().slice(0, 60) || 'Imported Media';
  const filePath = path.join(destDir, `${safeBase.replace(/\s+/g, '-')}-${uuidv4().slice(0, 6)}${ext}`);

  const totalBytes = parseInt(res.headers.get('content-length') || '0', 10) || 0;
  const writer = fs.createWriteStream(filePath);
  const reader = res.body?.getReader();

  if (!reader) {
    const arr = new Uint8Array(await res.arrayBuffer());
    writer.write(arr);
    writer.end();
  } else {
    let received = 0;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        writer.write(value);
        received += value.length;
        if (totalBytes > 0) {
          const pct = Math.min(98, Math.round((received / totalBytes) * 100));
          onProgress?.(pct, `Downloading... ${pct}%`);
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
  }

  onProgress?.(100, 'Download complete');
  return { filePath, title: safeBase, sourceUrl: trimmed };
}
