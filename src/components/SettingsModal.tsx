import React, { useEffect, useState } from 'react';
import { X, FolderOpen, Cpu, Sparkles, Keyboard, Shield, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { AppSettings, WhisperModelId } from '../types';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (patch: Partial<AppSettings>) => Promise<void>;
  onClose: () => void;
}

const WHISPER_MODELS: Array<{ id: WhisperModelId; name: string; size: string; desc: string }> = [
  { id: 'onnx-community/whisper-tiny', name: 'Whisper Tiny (Multilingual)', size: '~40 MB', desc: 'Fastest, 100+ languages' },
  { id: 'onnx-community/whisper-tiny.en', name: 'Whisper Tiny (English)', size: '~40 MB', desc: 'Fastest for English only' },
  { id: 'onnx-community/whisper-base', name: 'Whisper Base (Multilingual)', size: '~75 MB', desc: 'Recommended balance, 100+ langs' },
  { id: 'onnx-community/whisper-base.en', name: 'Whisper Base (English)', size: '~75 MB', desc: 'Great accuracy for English' },
  { id: 'onnx-community/whisper-small', name: 'Whisper Small (Multilingual)', size: '~240 MB', desc: 'High accuracy, slower on CPU' },
  { id: 'onnx-community/whisper-small.en', name: 'Whisper Small (English)', size: '~240 MB', desc: 'Highest local English accuracy' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onSave, onClose }) => {
  const [tab, setTab] = useState<'general' | 'transcription' | 'ai' | 'system'>('general');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [sysInfo, setSysInfo] = useState<any>(null);
  const [ollamaStatus, setOllamaStatus] = useState<{ ok: boolean; models: string[]; error?: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    window.screenvault.getSystemInfo().then(setSysInfo).catch(() => {});
  }, []);

  const handleChooseFolder = async () => {
    const dir = await window.screenvault.chooseFolder();
    if (dir) setDraft((d) => ({ ...d, storageDir: dir }));
  };

  const handleTestOllama = async () => {
    const res = await window.screenvault.testOllama(draft.ollamaUrl);
    setOllamaStatus(res);
    if (res.ok && res.models.length && !res.models.includes(draft.ollamaModel)) {
      setDraft((d) => ({ ...d, ollamaModel: res.models[0] }));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-canvas-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-white">Settings &amp; AI Configuration</h2>
            <p className="text-xs text-slate-400">Free offline defaults — optionally connect Ollama, OpenAI, Gemini, or Groq</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-canvas-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 overflow-hidden">
          <nav className="w-48 shrink-0 border-r border-slate-800 bg-canvas-950/60 p-3 space-y-1">
            {[
              { id: 'general' as const, label: 'General & Storage', icon: FolderOpen },
              { id: 'transcription' as const, label: 'Transcription', icon: Cpu },
              { id: 'ai' as const, label: 'AI Assistant', icon: Sparkles },
              { id: 'system' as const, label: 'Hotkeys & System', icon: Shield },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    tab === item.id ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30' : 'text-slate-400 hover:bg-canvas-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" /> {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {tab === 'general' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Recordings Storage Folder</label>
                  <div className="flex gap-2">
                    <input value={draft.storageDir} readOnly className="input-field py-2 text-xs font-mono" />
                    <button onClick={handleChooseFolder} className="btn-secondary py-2 px-3 text-xs shrink-0">Browse</button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-400">Default Resolution</label>
                    <select
                      value={draft.defaultResolution}
                      onChange={(e) => setDraft({ ...draft, defaultResolution: e.target.value as any })}
                      className="input-field py-2 text-xs"
                    >
                      <option value="720p">720p HD</option>
                      <option value="1080p">1080p Full HD</option>
                      <option value="1440p">1440p QHD</option>
                      <option value="4k">4K Ultra HD</option>
                      <option value="native">Native Display</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-slate-400">Default Frame Rate</label>
                    <select
                      value={draft.defaultFps}
                      onChange={(e) => setDraft({ ...draft, defaultFps: Number(e.target.value) as any })}
                      className="input-field py-2 text-xs"
                    >
                      <option value={24}>24 fps</option>
                      <option value={30}>30 fps</option>
                      <option value={60}>60 fps</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  {[
                    { key: 'includeSystemAudio' as const, label: 'Capture system audio by default' },
                    { key: 'includeMic' as const, label: 'Capture microphone by default' },
                    { key: 'autoTranscribe' as const, label: 'Auto-transcribe immediately after stopping a recording' },
                    { key: 'autoSummarize' as const, label: 'Auto-generate AI summary after transcription' },
                    { key: 'autoConvertMp4' as const, label: 'Auto-convert finished WebM recordings to MP4 in background' },
                    { key: 'hideMainOnRecord' as const, label: 'Minimize ScreenVault window while recording' },
                    { key: 'speakerDiarization' as const, label: 'Enable speaker diarization (Who-said-what labeling)' },
                  ].map((opt) => (
                    <label key={opt.key} className="flex items-center justify-between rounded-xl border border-slate-800 bg-canvas-850 px-3.5 py-2.5 cursor-pointer">
                      <span className="text-xs text-slate-200">{opt.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(draft[opt.key])}
                        onChange={(e) => setDraft({ ...draft, [opt.key]: e.target.checked })}
                        className="accent-indigo-500 h-4 w-4"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {tab === 'transcription' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Transcription Engine</label>
                  <select
                    value={draft.transcriptionProvider}
                    onChange={(e) => setDraft({ ...draft, transcriptionProvider: e.target.value as any })}
                    className="input-field py-2 text-xs"
                  >
                    <option value="local">Local Offline Whisper (100% Free, Private, No API Key)</option>
                    <option value="openai">OpenAI Whisper API (Fast Cloud)</option>
                    <option value="groq">Groq Whisper Large v3 Turbo (Ultra-Fast Cloud)</option>
                    <option value="custom">Custom OpenAI-Compatible Endpoint</option>
                  </select>
                </div>

                {draft.transcriptionProvider === 'local' ? (
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-slate-300">Offline Whisper Model</label>
                    <div className="grid grid-cols-1 gap-2">
                      {WHISPER_MODELS.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setDraft({ ...draft, whisperModel: m.id })}
                          className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                            draft.whisperModel === m.id
                              ? 'border-indigo-500 bg-indigo-500/15'
                              : 'border-slate-800 bg-canvas-850 hover:border-slate-700'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-semibold text-white">{m.name}</div>
                            <div className="text-[11px] text-slate-400">{m.desc}</div>
                          </div>
                          <span className="badge bg-canvas-900 text-[10px] text-indigo-300">{m.size}</span>
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Models are downloaded once via Hugging Face ONNX and cached locally on your computer for unlimited offline transcription.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400">API Key</label>
                      <input
                        type="password"
                        value={draft.transcriptionApiKey}
                        onChange={(e) => setDraft({ ...draft, transcriptionApiKey: e.target.value })}
                        placeholder="sk-... or gsk_..."
                        className="input-field py-2 text-xs"
                      />
                    </div>
                    {draft.transcriptionProvider === 'custom' && (
                      <div className="space-y-1">
                        <label className="text-xs text-slate-400">Base URL</label>
                        <input
                          value={draft.transcriptionBaseUrl}
                          onChange={(e) => setDraft({ ...draft, transcriptionBaseUrl: e.target.value })}
                          className="input-field py-2 text-xs"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400">Model Name</label>
                      <input
                        value={draft.transcriptionModel}
                        onChange={(e) => setDraft({ ...draft, transcriptionModel: e.target.value })}
                        placeholder="whisper-1 or whisper-large-v3-turbo"
                        className="input-field py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'ai' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">AI Summary, Chat &amp; Vision Provider</label>
                  <select
                    value={draft.aiProvider}
                    onChange={(e) => setDraft({ ...draft, aiProvider: e.target.value as any })}
                    className="input-field py-2 text-xs"
                  >
                    <option value="local">Built-in Offline AI Engine (100% Free, Zero Setup)</option>
                    <option value="ollama">Ollama Local LLM (100% Free, Private, Supports Vision!)</option>
                    <option value="gemini">Google Gemini API (Supports Video/Frame Vision)</option>
                    <option value="openai">OpenAI API (GPT-4o / GPT-4o-mini Vision)</option>
                    <option value="groq">Groq API (Ultra-Fast Llama 3.3)</option>
                    <option value="custom">Custom OpenAI-Compatible API</option>
                  </select>
                </div>

                {draft.aiProvider === 'ollama' && (
                  <div className="space-y-3 rounded-xl border border-slate-800 bg-canvas-850 p-4">
                    <div className="flex gap-2">
                      <input
                        value={draft.ollamaUrl}
                        onChange={(e) => setDraft({ ...draft, ollamaUrl: e.target.value })}
                        placeholder="http://127.0.0.1:11434"
                        className="input-field py-2 text-xs"
                      />
                      <button onClick={handleTestOllama} className="btn-secondary py-2 px-3 text-xs shrink-0">
                        <RefreshCw className="h-3.5 w-3.5" /> Test
                      </button>
                    </div>
                    <input
                      value={draft.ollamaModel}
                      onChange={(e) => setDraft({ ...draft, ollamaModel: e.target.value })}
                      placeholder="llama3.2, qwen2.5, llava, etc."
                      className="input-field py-2 text-xs"
                    />
                    {ollamaStatus && (
                      <div className={`text-xs flex items-center gap-1.5 ${ollamaStatus.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {ollamaStatus.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                        {ollamaStatus.ok ? `Connected! Models: ${ollamaStatus.models.join(', ') || 'none pulled yet'}` : ollamaStatus.error}
                      </div>
                    )}
                  </div>
                )}

                {['openai', 'gemini', 'groq', 'custom'].includes(draft.aiProvider) && (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400">API Key</label>
                      <input
                        type="password"
                        value={draft.aiApiKey}
                        onChange={(e) => setDraft({ ...draft, aiApiKey: e.target.value })}
                        placeholder="Paste your API key..."
                        className="input-field py-2 text-xs"
                      />
                    </div>
                    {draft.aiProvider === 'custom' && (
                      <div className="space-y-1">
                        <label className="text-xs text-slate-400">Base URL</label>
                        <input
                          value={draft.aiBaseUrl}
                          onChange={(e) => setDraft({ ...draft, aiBaseUrl: e.target.value })}
                          className="input-field py-2 text-xs"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400">Model</label>
                      <input
                        value={draft.aiModel}
                        onChange={(e) => setDraft({ ...draft, aiModel: e.target.value })}
                        placeholder={draft.aiProvider === 'gemini' ? 'gemini-2.0-flash' : draft.aiProvider === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini'}
                        className="input-field py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'system' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Keyboard className="h-4 w-4 text-indigo-400" /> Global Hotkeys (Work Anywhere)
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Start / Stop Recording</label>
                      <input
                        value={draft.hotkeys.toggleRecord}
                        onChange={(e) => setDraft({ ...draft, hotkeys: { ...draft.hotkeys, toggleRecord: e.target.value } })}
                        className="input-field py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Pause / Resume</label>
                      <input
                        value={draft.hotkeys.pauseResume}
                        onChange={(e) => setDraft({ ...draft, hotkeys: { ...draft.hotkeys, pauseResume: e.target.value } })}
                        className="input-field py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                {sysInfo && (
                  <div className="rounded-xl border border-slate-800 bg-canvas-850 p-4 space-y-2 text-xs">
                    <div className="font-semibold text-white mb-2">System Diagnostics</div>
                    <div className="flex justify-between text-slate-300">
                      <span>Platform</span>
                      <span className="font-mono text-indigo-300">{sysInfo.platform} ({sysInfo.arch})</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Electron / Node</span>
                      <span className="font-mono">{sysInfo.electronVersion} / {sysInfo.nodeVersion}</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Bundled FFmpeg</span>
                      <span className={sysInfo.ffmpeg.ffmpeg ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
                        {sysInfo.ffmpeg.ffmpeg ? 'Ready (Bundled)' : 'Using System PATH'}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>yt-dlp (YouTube/Vimeo Import)</span>
                      <span className={sysInfo.ytdlp ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                        {sysInfo.ytdlp ? 'Detected' : 'Optional (Not installed)'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-4 text-[11px] text-slate-300 space-y-1.5">
                  <div className="font-semibold text-cyan-300">Cross-Platform Permissions Guide</div>
                  <p><strong>Windows:</strong> System audio loopback &amp; screen capture work automatically out of the box.</p>
                  <p><strong>macOS (14.2+):</strong> Grant Screen Recording, Microphone, Camera, and System Audio in <em>System Settings → Privacy &amp; Security</em>.</p>
                  <p><strong>Linux:</strong> X11 works natively; Wayland uses PipeWire / xdg-desktop-portal automatically.</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2.5 border-t border-slate-800 px-6 py-3.5 bg-canvas-950/60">
          <button onClick={onClose} className="btn-secondary py-2 px-4 text-xs">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="btn-primary py-2 px-5 text-xs">
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  );
};
