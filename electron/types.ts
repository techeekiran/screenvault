export interface TranscriptSegment {
  id: string;
  start: number; // seconds
  end: number;   // seconds
  text: string;
  speaker: string;
  confidence?: number;
}

export interface ActionItem {
  id: string;
  text: string;
  assignee?: string;
  timestamp?: number;
  completed: boolean;
}

export interface Chapter {
  id: string;
  title: string;
  start: number;
  end: number;
  summary: string;
}

export interface Keyframe {
  id: string;
  timestamp: number;
  path: string;
  description?: string;
}

export interface ChatCitation {
  timestamp: number;
  quote: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: ChatCitation[];
  createdAt: string;
  provider?: string;
}

export interface Bookmark {
  id: string;
  timestamp: number;
  label: string;
  color: string;
}

export interface AiSummary {
  tldr: string;
  overview: string;
  keyPoints: string[];
  actionItems: ActionItem[];
  decisions: string[];
  questions: string[];
  chapters: Chapter[];
  topics: string[];
  meetingMinutes: string;
  sentiment: 'positive' | 'neutral' | 'mixed' | 'urgent';
  generatedAt: string;
  provider: string;
  visualAnalysis?: string;
}

export interface Recording {
  id: string;
  title: string;
  description: string;
  mediaPath: string;
  thumbnailPath: string | null;
  mediaType: 'video' | 'audio';
  sourceType: 'screen' | 'camera' | 'audio' | 'import' | 'url';
  sourceUrl?: string;
  duration: number;
  fileSize: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  codec: string;
  createdAt: string;
  updatedAt: string;
  folderId: string | null;
  tags: string[];
  starred: boolean;
  trashed: boolean;
  language: string;
  transcript: TranscriptSegment[];
  speakers: Record<string, string>; // key -> display label
  transcriptionStatus: 'idle' | 'processing' | 'done' | 'error';
  transcriptionError?: string;
  aiSummary: AiSummary | null;
  aiStatus: 'idle' | 'processing' | 'done' | 'error';
  aiError?: string;
  keyframes: Keyframe[];
  waveformPeaks?: number[];
  chatHistory: ChatMessage[];
  bookmarks: Bookmark[];
  notes: string;
  shareToken: string | null;
  shareEnabled: boolean;
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export type WhisperModelId =
  | 'onnx-community/whisper-tiny'
  | 'onnx-community/whisper-tiny.en'
  | 'onnx-community/whisper-base'
  | 'onnx-community/whisper-base.en'
  | 'onnx-community/whisper-small'
  | 'onnx-community/whisper-small.en';

export type TranscriptionProvider = 'local' | 'openai' | 'groq' | 'custom';
export type AiProvider = 'local' | 'ollama' | 'openai' | 'gemini' | 'groq' | 'custom';

export interface AppSettings {
  storageDir: string;
  defaultResolution: '720p' | '1080p' | '1440p' | '4k' | 'native';
  defaultFps: 24 | 30 | 60;
  defaultFormat: 'webm' | 'mp4';
  includeSystemAudio: boolean;
  includeMic: boolean;
  includeCamera: boolean;
  countdownSeconds: 0 | 3 | 5;
  autoTranscribe: boolean;
  autoSummarize: boolean;
  autoConvertMp4: boolean;
  hideMainOnRecord: boolean;
  showRecordingHud: boolean;
  whisperModel: WhisperModelId;
  defaultLanguage: string;
  transcriptionProvider: TranscriptionProvider;
  transcriptionApiKey: string;
  transcriptionBaseUrl: string;
  transcriptionModel: string;
  aiProvider: AiProvider;
  ollamaUrl: string;
  ollamaModel: string;
  aiApiKey: string;
  aiBaseUrl: string;
  aiModel: string;
  speakerDiarization: boolean;
  hotkeys: {
    toggleRecord: string;
    pauseResume: string;
  };
}

export interface DatabaseSchema {
  version: number;
  recordings: Recording[];
  folders: Folder[];
  settings: AppSettings;
}

export interface JobProgress {
  jobId: string;
  recordingId?: string;
  type: 'transcribe' | 'convert' | 'trim' | 'ai' | 'import' | 'keyframes' | 'export';
  percent: number;
  message: string;
  status: 'running' | 'done' | 'error' | 'cancelled';
  error?: string;
}

export interface CaptureSource {
  id: string;
  name: string;
  type: 'screen' | 'window';
  thumbnailDataUrl: string;
  appIconDataUrl?: string;
}
