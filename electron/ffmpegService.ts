import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Keyframe } from './types';

function fixAsarPath(p: string): string {
  if (p.includes('app.asar') && !p.includes('app.asar.unpacked')) {
    return p.replace('app.asar', 'app.asar.unpacked');
  }
  return p;
}

let cachedFfmpegPath: string | null = null;
let cachedFfprobePath: string | null = null;

export function getFfmpegPath(): string {
  if (cachedFfmpegPath) return cachedFfmpegPath;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ffmpegStatic = require('ffmpeg-static');
    if (ffmpegStatic && typeof ffmpegStatic === 'string') {
      const fixed = fixAsarPath(ffmpegStatic);
      if (fs.existsSync(fixed)) {
        cachedFfmpegPath = fixed;
        return fixed;
      }
    }
  } catch {
    // fallback to system ffmpeg
  }
  cachedFfmpegPath = 'ffmpeg';
  return 'ffmpeg';
}

export function getFfprobePath(): string {
  if (cachedFfprobePath) return cachedFfprobePath;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ffprobeStatic = require('ffprobe-static');
    if (ffprobeStatic?.path && typeof ffprobeStatic.path === 'string') {
      const fixed = fixAsarPath(ffprobeStatic.path);
      if (fs.existsSync(fixed)) {
        cachedFfprobePath = fixed;
        return fixed;
      }
    }
  } catch {
    // fallback to system ffprobe
  }
  cachedFfprobePath = 'ffprobe';
  return 'ffprobe';
}

export interface MediaProbeResult {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasVideo: boolean;
  hasAudio: boolean;
  codec: string;
  fileSize: number;
}

function parseTimeToSeconds(timeStr: string): number {
  const parts = timeStr.trim().split(':');
  if (parts.length !== 3) return 0;
  const h = parseFloat(parts[0]) || 0;
  const m = parseFloat(parts[1]) || 0;
  const s = parseFloat(parts[2]) || 0;
  return h * 3600 + m * 60 + s;
}

export function runFfmpeg(
  args: string[],
  durationHint = 0,
  onProgress?: (percent: number, message: string) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const bin = getFfmpegPath();
    const proc = spawn(bin, ['-y', ...args], { windowsHide: true });
    let stderr = '';
    let stdout = '';

    proc.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    proc.stderr?.on('data', (chunk) => {
      const text = chunk.toString();
      stderr += text;
      if (onProgress && durationHint > 0) {
        const match = text.match(/time=(\d+:\d+:\d+\.\d+)/);
        if (match) {
          const secs = parseTimeToSeconds(match[1]);
          const pct = Math.min(99, Math.max(1, Math.round((secs / durationHint) * 100)));
          onProgress(pct, `Processing media... ${pct}%`);
        }
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`FFmpeg failed to start (${bin}): ${err.message}`));
    });

    proc.on('close', (code) => {
      if (code === 0) {
        onProgress?.(100, 'Complete');
        resolve(stdout || stderr);
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-800)}`));
      }
    });
  });
}

export async function probeMedia(filePath: string): Promise<MediaProbeResult> {
  const fileSize = fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;

  return new Promise((resolve) => {
    const bin = getFfprobePath();
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath,
    ];
    const proc = spawn(bin, args, { windowsHide: true });
    let output = '';

    proc.stdout?.on('data', (chunk) => {
      output += chunk.toString();
    });

    proc.on('error', () => {
      resolve({ duration: 0, width: 0, height: 0, fps: 0, hasVideo: true, hasAudio: false, codec: 'unknown', fileSize });
    });

    proc.on('close', (code) => {
      if (code !== 0 || !output) {
        resolve({ duration: 0, width: 0, height: 0, fps: 0, hasVideo: true, hasAudio: false, codec: 'unknown', fileSize });
        return;
      }
      try {
        const info = JSON.parse(output);
        const streams = Array.isArray(info.streams) ? info.streams : [];
        const videoStream = streams.find((s: any) => s.codec_type === 'video');
        const audioStream = streams.find((s: any) => s.codec_type === 'audio');
        let fps = 0;
        if (videoStream?.r_frame_rate) {
          const [num, den] = String(videoStream.r_frame_rate).split('/').map(Number);
          if (num && den) fps = Math.round((num / den) * 100) / 100;
        }
        const duration = parseFloat(info.format?.duration || videoStream?.duration || audioStream?.duration || '0') || 0;
        resolve({
          duration: isFinite(duration) ? duration : 0,
          width: videoStream?.width || 0,
          height: videoStream?.height || 0,
          fps,
          hasVideo: Boolean(videoStream),
          hasAudio: Boolean(audioStream),
          codec: videoStream?.codec_name || audioStream?.codec_name || 'unknown',
          fileSize,
        });
      } catch {
        resolve({ duration: 0, width: 0, height: 0, fps: 0, hasVideo: true, hasAudio: false, codec: 'unknown', fileSize });
      }
    });
  });
}

export async function generateThumbnail(inputPath: string, outputPath: string, atSeconds = 1): Promise<string | null> {
  try {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    await runFfmpeg([
      '-ss', String(Math.max(0, atSeconds)),
      '-i', inputPath,
      '-vframes', '1',
      '-vf', 'scale=640:-2',
      '-q:v', '4',
      outputPath,
    ]);
    return fs.existsSync(outputPath) ? outputPath : null;
  } catch {
    try {
      await runFfmpeg([
        '-i', inputPath,
        '-vframes', '1',
        '-vf', 'scale=640:-2',
        '-q:v', '4',
        outputPath,
      ]);
      return fs.existsSync(outputPath) ? outputPath : null;
    } catch {
      return null;
    }
  }
}

export async function remuxWebmWithDuration(inputPath: string, outputPath: string): Promise<string> {
  await runFfmpeg([
    '-fflags', '+genpts',
    '-i', inputPath,
    '-c', 'copy',
    outputPath,
  ]);
  return outputPath;
}

export async function extractAudioWav16k(
  inputPath: string,
  outputPath: string,
  durationHint = 0,
  onProgress?: (percent: number, message: string) => void
): Promise<string> {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await runFfmpeg(
    ['-i', inputPath, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', outputPath],
    durationHint,
    onProgress
  );
  return outputPath;
}

export async function extractKeyframes(
  inputPath: string,
  outDir: string,
  duration: number,
  maxFrames = 8,
  onProgress?: (percent: number, message: string) => void
): Promise<Keyframe[]> {
  fs.mkdirSync(outDir, { recursive: true });
  const effectiveDuration = Math.max(1, duration);
  const count = Math.min(maxFrames, Math.max(1, Math.floor(effectiveDuration / 3) || 1));
  const keyframes: Keyframe[] = [];

  for (let i = 0; i < count; i++) {
    const timestamp = count === 1 ? Math.min(1, effectiveDuration / 2) : (effectiveDuration * (i + 0.5)) / count;
    const outPath = path.join(outDir, `frame-${String(i + 1).padStart(2, '0')}.jpg`);
    onProgress?.(Math.round(((i + 1) / count) * 100), `Extracting keyframe ${i + 1}/${count}...`);
    try {
      await runFfmpeg([
        '-ss', timestamp.toFixed(2),
        '-i', inputPath,
        '-vframes', '1',
        '-vf', 'scale=720:-2',
        '-q:v', '5',
        outPath,
      ]);
      if (fs.existsSync(outPath)) {
        keyframes.push({
          id: `kf-${i + 1}`,
          timestamp: Math.round(timestamp * 10) / 10,
          path: outPath,
        });
      }
    } catch {
      // skip failed frame
    }
  }
  return keyframes;
}

export async function extractWaveformPeaks(inputPath: string, numBars = 120): Promise<number[]> {
  return new Promise((resolve) => {
    const bin = getFfmpegPath();
    const proc = spawn(
      bin,
      ['-i', inputPath, '-vn', '-ac', '1', '-ar', '4000', '-f', 's16le', 'pipe:1'],
      { windowsHide: true }
    );
    const chunks: Buffer[] = [];
    proc.stdout?.on('data', (d) => chunks.push(d));
    proc.on('error', () => resolve([]));
    proc.on('close', (code) => {
      if (code !== 0 || chunks.length === 0) {
        resolve([]);
        return;
      }
      const buf = Buffer.concat(chunks);
      const totalSamples = Math.floor(buf.length / 2);
      if (totalSamples < numBars) {
        resolve([]);
        return;
      }
      const blockSize = Math.floor(totalSamples / numBars);
      const peaks: number[] = [];
      let maxPeak = 0.001;
      for (let i = 0; i < numBars; i++) {
        let peak = 0;
        const start = i * blockSize;
        const end = Math.min(totalSamples, start + blockSize);
        const step = Math.max(1, Math.floor((end - start) / 250));
        for (let j = start; j < end; j += step) {
          const val = Math.abs(buf.readInt16LE(j * 2)) / 32768;
          if (val > peak) peak = val;
        }
        peaks.push(peak);
        if (peak > maxPeak) maxPeak = peak;
      }
      resolve(peaks.map((p) => Math.round((p / maxPeak) * 100) / 100));
    });
  });
}

export async function convertMedia(
  inputPath: string,
  outputPath: string,
  options: {
    format: 'mp4' | 'webm' | 'mp3' | 'wav' | 'gif';
    quality?: 'high' | 'medium' | 'compact';
    maxHeight?: number;
    durationHint?: number;
    subtitleSrtPath?: string;
    hasAudio?: boolean;
  },
  onProgress?: (percent: number, message: string) => void
): Promise<string> {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const args: string[] = ['-i', inputPath];
  const quality = options.quality || 'high';

  const filters: string[] = [];
  if (options.maxHeight && options.format !== 'mp3' && options.format !== 'wav') {
    filters.push(`scale=-2:'min(${options.maxHeight},ih)'`);
  }
  if (options.subtitleSrtPath && fs.existsSync(options.subtitleSrtPath) && options.format !== 'mp3' && options.format !== 'wav') {
    const escaped = options.subtitleSrtPath
      .replace(/\\/g, '/')
      .replace(/:/g, '\\:')
      .replace(/'/g, "\\'");
    filters.push(`subtitles='${escaped}':force_style='FontSize=18,PrimaryColour=&HFFFFFF&,OutlineColour=&H000000&,Outline=2'`);
  }

  if (options.format === 'mp4') {
    const crf = quality === 'high' ? '20' : quality === 'medium' ? '25' : '30';
    if (filters.length) args.push('-vf', filters.join(','));
    args.push('-c:v', 'libx264', '-preset', 'fast', '-crf', crf, '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
    if (options.hasAudio !== false) {
      args.push('-c:a', 'aac', '-b:a', '160k');
    } else {
      args.push('-an');
    }
  } else if (options.format === 'webm') {
    const crf = quality === 'high' ? '28' : quality === 'medium' ? '34' : '40';
    if (filters.length) args.push('-vf', filters.join(','));
    args.push('-c:v', 'libvpx-vp9', '-crf', crf, '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '4');
    if (options.hasAudio !== false) {
      args.push('-c:a', 'libopus', '-b:a', '128k');
    } else {
      args.push('-an');
    }
  } else if (options.format === 'mp3') {
    const br = quality === 'high' ? '192k' : quality === 'medium' ? '128k' : '96k';
    args.push('-vn', '-c:a', 'libmp3lame', '-b:a', br);
  } else if (options.format === 'wav') {
    args.push('-vn', '-c:a', 'pcm_s16le', '-ar', '44100');
  } else if (options.format === 'gif') {
    const width = quality === 'high' ? 720 : quality === 'medium' ? 540 : 380;
    const fps = quality === 'high' ? 12 : 8;
    args.push('-vf', `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`);
  }

  args.push(outputPath);
  await runFfmpeg(args, options.durationHint || 0, onProgress);
  return outputPath;
}

export async function trimMedia(
  inputPath: string,
  outputPath: string,
  startSec: number,
  endSec: number,
  reencode = false,
  onProgress?: (percent: number, message: string) => void
): Promise<string> {
  const duration = Math.max(0.1, endSec - startSec);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const ext = path.extname(outputPath).toLowerCase();

  if (!reencode) {
    try {
      await runFfmpeg(
        ['-ss', startSec.toFixed(3), '-i', inputPath, '-t', duration.toFixed(3), '-c', 'copy', '-avoid_negative_ts', 'make_zero', outputPath],
        duration,
        onProgress
      );
      return outputPath;
    } catch {
      // fall through to re-encode
    }
  }

  if (ext === '.mp4') {
    await runFfmpeg(
      [
        '-ss', startSec.toFixed(3),
        '-i', inputPath,
        '-t', duration.toFixed(3),
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '22', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '160k',
        '-movflags', '+faststart',
        outputPath,
      ],
      duration,
      onProgress
    );
  } else {
    await runFfmpeg(
      [
        '-ss', startSec.toFixed(3),
        '-i', inputPath,
        '-t', duration.toFixed(3),
        '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-deadline', 'realtime',
        '-c:a', 'libopus',
        outputPath,
      ],
      duration,
      onProgress
    );
  }
  return outputPath;
}

export async function cutAndConcatSegments(
  inputPath: string,
  outputPath: string,
  keepRanges: Array<{ start: number; end: number }>,
  tempDir: string,
  onProgress?: (percent: number, message: string) => void
): Promise<string> {
  if (keepRanges.length === 1) {
    return trimMedia(inputPath, outputPath, keepRanges[0].start, keepRanges[0].end, true, onProgress);
  }

  fs.mkdirSync(tempDir, { recursive: true });
  const ext = path.extname(outputPath).toLowerCase() || '.mp4';
  const partPaths: string[] = [];
  const totalDuration = keepRanges.reduce((acc, r) => acc + Math.max(0.1, r.end - r.start), 0);

  for (let i = 0; i < keepRanges.length; i++) {
    const r = keepRanges[i];
    const partPath = path.join(tempDir, `cut-part-${Date.now()}-${i}${ext}`);
    onProgress?.(Math.round((i / (keepRanges.length + 1)) * 90), `Rendering segment ${i + 1}/${keepRanges.length}...`);
    await trimMedia(inputPath, partPath, r.start, r.end, true);
    partPaths.push(partPath);
  }

  const listPath = path.join(tempDir, `concat-${Date.now()}.txt`);
  const listContent = partPaths.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');
  fs.writeFileSync(listPath, listContent, 'utf-8');

  try {
    await runFfmpeg(
      ['-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outputPath],
      totalDuration,
      onProgress
    );
  } finally {
    partPaths.forEach((p) => {
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch { /* ignore */ }
    });
    try { if (fs.existsSync(listPath)) fs.unlinkSync(listPath); } catch { /* ignore */ }
  }
  return outputPath;
}

export function checkFfmpegAvailable(): { ffmpeg: boolean; ffprobe: boolean; ffmpegPath: string; ffprobePath: string } {
  const ffmpegPath = getFfmpegPath();
  const ffprobePath = getFfprobePath();
  return {
    ffmpeg: ffmpegPath === 'ffmpeg' ? false : fs.existsSync(ffmpegPath),
    ffprobe: ffprobePath === 'ffprobe' ? false : fs.existsSync(ffprobePath),
    ffmpegPath,
    ffprobePath,
  };
}
