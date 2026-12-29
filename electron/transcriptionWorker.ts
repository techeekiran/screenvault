import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { extractAudioWav16k } from './ffmpegService';
import { AppSettings, Recording, TranscriptSegment } from './types';

export interface TranscriptionResult {
  segments: TranscriptSegment[];
  speakers: Record<string, string>;
  language: string;
}

const activeCancellations = new Set<string>();

export function cancelTranscription(jobId: string) {
  activeCancellations.add(jobId);
}

// Keep a single cached pipeline per model so subsequent transcriptions are fast
let cachedPipelineModel: string | null = null;
let cachedPipeline: any = null;

async function getLocalWhisperPipeline(
  modelId: string,
  onProgress?: (percent: number, message: string) => void
) {
  if (cachedPipeline && cachedPipelineModel === modelId) {
    return cachedPipeline;
  }

  onProgress?.(5, `Loading local Whisper model (${modelId})...`);
  const transformers = await import('@huggingface/transformers');
  const { pipeline, env } = transformers as any;

  // Store cached models inside user's home cache or OS cache
  if (env) {
    env.allowLocalModels = true;
    env.useBrowserCache = false;
  }

  const pipe = await pipeline('automatic-speech-recognition', modelId, {
    dtype: 'q8',
    progress_callback: (info: any) => {
      if (info?.status === 'progress' && typeof info.progress === 'number') {
        const pct = Math.min(45, Math.max(5, Math.round(5 + info.progress * 0.4)));
        onProgress?.(pct, `Downloading model ${info.file ? path.basename(info.file) : ''}: ${Math.round(info.progress)}%`);
      } else if (info?.status === 'ready') {
        onProgress?.(46, 'Model ready! Starting transcription...');
      }
    },
  });

  cachedPipeline = pipe;
  cachedPipelineModel = modelId;
  return pipe;
}

function assignSpeakersByAcousticPauses(
  segments: TranscriptSegment[],
  enabled: boolean
): { segments: TranscriptSegment[]; speakers: Record<string, string> } {
  if (!enabled || segments.length === 0) {
    const out = segments.map((s) => ({ ...s, speaker: 'speaker_1' }));
    return { segments: out, speakers: { speaker_1: 'Speaker 1' } };
  }

  // Heuristic pause/turn-taking diarization (switches speaker on longer conversational pauses or Q/A cues)
  let currentSpeaker = 1;
  let maxSpeakerSeen = 1;
  const result: TranscriptSegment[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (i > 0) {
      const prev = segments[i - 1];
      const gap = seg.start - prev.end;
      const prevEndsQuestion = prev.text.trim().endsWith('?');
      const startsResponse = /^(yes|yeah|no|sure|right|okay|ok|well|actually|i think|thanks|thank you|great|sounds good)\b/i.test(
        seg.text.trim()
      );
      if (prevEndsQuestion || (gap >= 1.8 && startsResponse) || gap >= 3.2) {
        currentSpeaker = currentSpeaker === 1 ? 2 : currentSpeaker === 2 && gap > 5.0 ? 3 : 1;
        if (currentSpeaker > maxSpeakerSeen) maxSpeakerSeen = currentSpeaker;
      }
    }
    const key = `speaker_${currentSpeaker}`;
    result.push({ ...seg, speaker: key });
  }

  const speakers: Record<string, string> = {};
  for (let s = 1; s <= maxSpeakerSeen; s++) {
    speakers[`speaker_${s}`] = `Speaker ${s}`;
  }
  return { segments: result, speakers };
}

async function transcribeWithLocalWhisper(
  wavPath: string,
  settings: AppSettings,
  language: string,
  task: 'transcribe' | 'translate',
  jobId: string,
  onProgress?: (percent: number, message: string) => void
): Promise<TranscriptionResult> {
  const modelId = settings.whisperModel || 'onnx-community/whisper-base';
  const isEnglishOnly = modelId.endsWith('.en');

  const pipe = await getLocalWhisperPipeline(modelId, onProgress);
  if (activeCancellations.has(jobId)) {
    throw new Error('Transcription cancelled');
  }

  onProgress?.(50, 'Decoding 16kHz audio waveform...');
  const wavefileModule = await import('wavefile');
  const WaveFile = (wavefileModule as any).WaveFile || (wavefileModule as any).default?.WaveFile || wavefileModule;
  const buffer = fs.readFileSync(wavPath);
  const wav = new WaveFile(buffer);
  wav.toBitDepth('32f');
  wav.toSampleRate(16000);
  let audioData: any = wav.getSamples();
  if (Array.isArray(audioData)) {
    if (audioData.length > 1) {
      const mixed = new Float32Array(audioData[0].length);
      for (let i = 0; i < audioData[0].length; i++) {
        mixed[i] = (audioData[0][i] + audioData[1][i]) * 0.5;
      }
      audioData = mixed;
    } else {
      audioData = audioData[0];
    }
  }

  if (activeCancellations.has(jobId)) {
    throw new Error('Transcription cancelled');
  }

  onProgress?.(60, 'Running offline Whisper speech recognition...');
  const options: Record<string, any> = {
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: true,
  };

  if (!isEnglishOnly) {
    options.task = task;
    if (language && language !== 'auto') {
      options.language = language;
    }
  }

  const output = await pipe(audioData, options);
  if (activeCancellations.has(jobId)) {
    throw new Error('Transcription cancelled');
  }

  onProgress?.(92, 'Aligning timestamps and labeling speakers...');
  const rawChunks: Array<{ timestamp?: [number | null, number | null]; text?: string }> = Array.isArray(output?.chunks)
    ? output.chunks
    : output?.text
      ? [{ timestamp: [0, Math.round(audioData.length / 16000)], text: output.text }]
      : [];

  const segments: TranscriptSegment[] = rawChunks
    .filter((c) => c.text && c.text.trim().length > 0)
    .map((c, idx) => {
      const start = typeof c.timestamp?.[0] === 'number' ? Math.max(0, c.timestamp[0]) : idx * 5;
      const end = typeof c.timestamp?.[1] === 'number' ? Math.max(start + 0.5, c.timestamp[1]) : start + 4;
      return {
        id: `seg-${uuidv4().slice(0, 8)}`,
        start: Math.round(start * 100) / 100,
        end: Math.round(end * 100) / 100,
        text: (c.text || '').trim(),
        speaker: 'speaker_1',
      };
    });

  const diarized = assignSpeakersByAcousticPauses(segments, settings.speakerDiarization);
  return {
    segments: diarized.segments,
    speakers: diarized.speakers,
    language: language === 'auto' ? (isEnglishOnly ? 'en' : 'auto') : language,
  };
}

async function transcribeWithCloudApi(
  mediaPath: string,
  settings: AppSettings,
  language: string,
  task: 'transcribe' | 'translate',
  onProgress?: (percent: number, message: string) => void
): Promise<TranscriptionResult> {
  const apiKey = settings.transcriptionApiKey || settings.aiApiKey;
  if (!apiKey) {
    throw new Error('API key missing for cloud transcription. Switch to Local Offline Whisper in Settings (free, no key needed) or add your API key.');
  }

  let baseUrl = settings.transcriptionBaseUrl || 'https://api.openai.com/v1';
  let model = settings.transcriptionModel || 'whisper-1';
  if (settings.transcriptionProvider === 'groq') {
    baseUrl = 'https://api.groq.com/openai/v1';
    model = settings.transcriptionModel || 'whisper-large-v3-turbo';
  }

  const endpoint = task === 'translate'
    ? `${baseUrl.replace(/\/$/, '')}/audio/translations`
    : `${baseUrl.replace(/\/$/, '')}/audio/transcriptions`;

  onProgress?.(30, `Uploading audio to ${settings.transcriptionProvider} Whisper API...`);
  const fileBuf = fs.readFileSync(mediaPath);
  const blob = new Blob([fileBuf], { type: 'audio/wav' });
  const form = new FormData();
  form.append('file', blob, path.basename(mediaPath));
  form.append('model', model);
  form.append('response_format', 'verbose_json');
  if (language && language !== 'auto' && task === 'transcribe') {
    form.append('language', language);
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cloud transcription failed (${res.status}): ${errText.slice(0, 300)}`);
  }

  onProgress?.(85, 'Parsing cloud transcript...');
  const data = await res.json() as any;
  const rawSegments = Array.isArray(data.segments) ? data.segments : [];
  const segments: TranscriptSegment[] = rawSegments.length
    ? rawSegments
        .filter((s: any) => s.text && String(s.text).trim())
        .map((s: any) => ({
          id: `seg-${uuidv4().slice(0, 8)}`,
          start: Math.round((Number(s.start) || 0) * 100) / 100,
          end: Math.round((Number(s.end) || 0) * 100) / 100,
          text: String(s.text).trim(),
          speaker: 'speaker_1',
        }))
    : data.text
      ? [{ id: `seg-${uuidv4().slice(0, 8)}`, start: 0, end: 10, text: String(data.text).trim(), speaker: 'speaker_1' }]
      : [];

  const diarized = assignSpeakersByAcousticPauses(segments, settings.speakerDiarization);
  return {
    segments: diarized.segments,
    speakers: diarized.speakers,
    language: data.language || language || 'auto',
  };
}

export async function runTranscription(
  recording: Recording,
  settings: AppSettings,
  tempDir: string,
  options: {
    jobId: string;
    language?: string;
    task?: 'transcribe' | 'translate';
  },
  onProgress?: (percent: number, message: string) => void
): Promise<TranscriptionResult> {
  const wavPath = path.join(tempDir, `whisper-${recording.id}-${Date.now()}.wav`);
  try {
    onProgress?.(2, 'Extracting audio track (16kHz mono)...');
    await extractAudioWav16k(recording.mediaPath, wavPath, recording.duration, (pct) => {
      onProgress?.(Math.min(18, Math.round(pct * 0.18)), 'Extracting audio track...');
    });

    if (activeCancellations.has(options.jobId)) {
      throw new Error('Transcription cancelled');
    }

    const lang = options.language || settings.defaultLanguage || 'auto';
    const task = options.task || 'transcribe';

    if (settings.transcriptionProvider === 'local') {
      return await transcribeWithLocalWhisper(wavPath, settings, lang, task, options.jobId, onProgress);
    }
    return await transcribeWithCloudApi(wavPath, settings, lang, task, onProgress);
  } finally {
    activeCancellations.delete(options.jobId);
    try {
      if (fs.existsSync(wavPath)) fs.unlinkSync(wavPath);
    } catch {
      // ignore cleanup errors
    }
  }
}
