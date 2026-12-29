import React, { useEffect, useRef, useState } from 'react';
import {
  Monitor,
  AppWindow,
  Camera,
  Mic,
  Volume2,
  VolumeX,
  RefreshCw,
  Circle,
  Pause,
  Play,
  Square,
  Sparkles,
  Infinity as InfinityIcon,
  ShieldCheck,
  FlipHorizontal,
  Layers,
  Check,
} from 'lucide-react';
import { AppSettings, CaptureSource, Folder, Recording } from '../types';
import { AudioVisualizer } from './AudioVisualizer';
import { WebcamPosition, WebcamShape } from '../utils/canvasCompositor';
import { formatDuration } from '../utils/format';

export type RecordingMode = 'screen' | 'camera' | 'audio';

interface RecorderStudioProps {
  settings: AppSettings;
  folders: Folder[];
  isRecording: boolean;
  isPaused: boolean;
  elapsedSec: number;
  countdown: number | null;
  micMuted: boolean;
  camEnabledInRec: boolean;
  hasActiveCam: boolean;
  onStartRecording: (config: {
    mode: RecordingMode;
    sourceId: string | null;
    title: string;
    folderId: string | null;
    includeSystemAudio: boolean;
    includeMic: boolean;
    includeCamera: boolean;
    micDeviceId: string;
    camDeviceId: string;
    resolution: AppSettings['defaultResolution'];
    fps: AppSettings['defaultFps'];
    countdownSeconds: AppSettings['countdownSeconds'];
    autoTranscribe: boolean;
    webcamPosition: WebcamPosition;
    webcamShape: WebcamShape;
    mirrorWebcam: boolean;
  }) => void;
  onPauseResume: () => void;
  onStop: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  recentRecordings: Recording[];
  onOpenRecording: (id: string) => void;
  onUpdateCompositor: (patch: { webcamPosition?: WebcamPosition; webcamShape?: WebcamShape; mirrorWebcam?: boolean }) => void;
}

export const RecorderStudio: React.FC<RecorderStudioProps> = ({
  settings,
  folders,
  isRecording,
  isPaused,
  elapsedSec,
  countdown,
  micMuted,
  camEnabledInRec,
  hasActiveCam,
  onStartRecording,
  onPauseResume,
  onStop,
  onToggleMic,
  onToggleCam,
  recentRecordings,
  onOpenRecording,
  onUpdateCompositor,
}) => {
  const [mode, setMode] = useState<RecordingMode>('screen');
  const [sources, setSources] = useState<CaptureSource[]>([]);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'screen' | 'window'>('all');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [loadingSources, setLoadingSources] = useState(false);

  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string>('');
  const [includeSystemAudio, setIncludeSystemAudio] = useState(settings.includeSystemAudio);
  const [includeMic, setIncludeMic] = useState(settings.includeMic);
  const [includeCamera, setIncludeCamera] = useState(settings.includeCamera);
  const [resolution, setResolution] = useState(settings.defaultResolution);
  const [fps, setFps] = useState(settings.defaultFps);
  const [countdownSeconds, setCountdownSeconds] = useState(settings.countdownSeconds);
  const [autoTranscribe, setAutoTranscribe] = useState(settings.autoTranscribe);

  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [camDevices, setCamDevices] = useState<MediaDeviceInfo[]>([]);
  const [micDeviceId, setMicDeviceId] = useState('');
  const [camDeviceId, setCamDeviceId] = useState('');

  const [webcamPosition, setWebcamPosition] = useState<WebcamPosition>('bottom-right');
  const [webcamShape, setWebcamShape] = useState<WebcamShape>('circle');
  const [mirrorWebcam, setMirrorWebcam] = useState(true);

  const [previewMicStream, setPreviewMicStream] = useState<MediaStream | null>(null);
  const [previewCamStream, setPreviewCamStream] = useState<MediaStream | null>(null);
  const camPreviewRef = useRef<HTMLVideoElement | null>(null);

  const loadSources = async () => {
    setLoadingSources(true);
    try {
      const list = await window.screenvault.getCaptureSources();
      setSources(list);
      if (!selectedSourceId && list.length > 0) {
        const primary = list.find((s) => s.type === 'screen') || list[0];
        setSelectedSourceId(primary.id);
      }
    } catch (err) {
      console.error('Failed to load sources:', err);
    } finally {
      setLoadingSources(false);
    }
  };

  const loadDevices = async () => {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const mics = devs.filter((d) => d.kind === 'audioinput');
      const cams = devs.filter((d) => d.kind === 'videoinput');
      setMicDevices(mics);
      setCamDevices(cams);
      if (!micDeviceId && mics.length) setMicDeviceId(mics[0].deviceId);
      if (!camDeviceId && cams.length) setCamDeviceId(cams[0].deviceId);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSources();
    loadDevices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live microphone preview meter
  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    if (includeMic && !isRecording) {
      navigator.mediaDevices
        .getUserMedia({ audio: micDeviceId ? { deviceId: { exact: micDeviceId } } : true, video: false })
        .then((s) => {
          if (!active) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          setPreviewMicStream(s);
          loadDevices();
        })
        .catch(() => setPreviewMicStream(null));
    } else {
      setPreviewMicStream(null);
    }
    return () => {
      active = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeMic, micDeviceId, isRecording]);

  // Live camera preview bubble
  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    const wantCam = (mode === 'camera' || (mode === 'screen' && includeCamera)) && !isRecording;
    if (wantCam) {
      navigator.mediaDevices
        .getUserMedia({
          video: camDeviceId ? { deviceId: { exact: camDeviceId }, width: 640, height: 480 } : { width: 640, height: 480 },
          audio: false,
        })
        .then((s) => {
          if (!active) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          setPreviewCamStream(s);
          if (camPreviewRef.current) {
            camPreviewRef.current.srcObject = s;
          }
          loadDevices();
        })
        .catch(() => setPreviewCamStream(null));
    } else {
      setPreviewCamStream(null);
    }
    return () => {
      active = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, includeCamera, camDeviceId, isRecording]);

  const filteredSources = sources.filter((s) => sourceFilter === 'all' || s.type === sourceFilter);

  const handleStart = () => {
    onStartRecording({
      mode,
      sourceId: selectedSourceId,
      title: title.trim(),
      folderId: folderId || null,
      includeSystemAudio: mode === 'screen' ? includeSystemAudio : false,
      includeMic,
      includeCamera: mode === 'camera' ? true : mode === 'screen' ? includeCamera : false,
      micDeviceId,
      camDeviceId,
      resolution,
      fps,
      countdownSeconds,
      autoTranscribe,
      webcamPosition,
      webcamShape,
      mirrorWebcam,
    });
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto p-6 lg:p-8 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Recording Studio</h1>
          <p className="mt-1 flex flex-wrap items-center gap-3 text-sm text-slate-400">
            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
              <InfinityIcon className="h-4 w-4" /> Unlimited duration
            </span>
            <span className="text-slate-600">•</span>
            <span className="inline-flex items-center gap-1 text-cyan-400 font-medium">
              <ShieldCheck className="h-4 w-4" /> 100% watermark-free
            </span>
            <span className="text-slate-600">•</span>
            <span>Direct disk streaming (low RAM)</span>
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-canvas-900 p-1">
          {[
            { id: 'screen' as const, label: 'Screen + Cam', icon: Monitor },
            { id: 'camera' as const, label: 'Camera Only', icon: Camera },
            { id: 'audio' as const, label: 'Audio / Voice', icon: Mic },
          ].map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                disabled={isRecording}
                onClick={() => setMode(m.id)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-indigo-500 text-white shadow-md shadow-indigo-500/25'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Countdown Overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas-950/75 backdrop-blur-md">
          <div className="flex flex-col items-center gap-4">
            <div className="flex h-32 w-32 items-center justify-center rounded-full border-4 border-indigo-500 bg-indigo-500/20 text-6xl font-black text-white shadow-2xl shadow-indigo-500/40 animate-ping-once">
              {countdown}
            </div>
            <p className="text-lg font-medium text-indigo-200">Starting recording...</p>
          </div>
        </div>
      )}

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Capture Source Picker or Live Recording Monitor */}
        <div className="xl:col-span-8 space-y-4">
          {isRecording ? (
            <div className="glass-panel rounded-2xl p-8 flex flex-col items-center justify-center text-center min-h-[380px] space-y-6 border-rose-500/30">
              <div className="relative">
                <div className={`h-24 w-24 rounded-full flex items-center justify-center ${isPaused ? 'bg-amber-500/15' : 'bg-rose-500/15'}`}>
                  <span className={`h-12 w-12 rounded-full ${isPaused ? 'bg-amber-400' : 'bg-rose-500 animate-pulse'} shadow-xl shadow-rose-500/50`} />
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-rose-400 mb-1">
                  {isPaused ? 'Recording Paused' : 'Recording in Progress — Streaming to Disk'}
                </div>
                <div className="font-mono text-6xl font-bold text-white tabular-nums tracking-tight">
                  {formatDuration(elapsedSec)}
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  Use global hotkeys anytime: <kbd className="rounded bg-canvas-800 px-1.5 py-0.5 text-slate-200">{settings.hotkeys.pauseResume}</kbd> pause · <kbd className="rounded bg-canvas-800 px-1.5 py-0.5 text-slate-200">{settings.hotkeys.toggleRecord}</kbd> stop
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button onClick={onPauseResume} className="btn-secondary px-5 py-2.5">
                  {isPaused ? <Play className="h-4 w-4 text-emerald-400" /> : <Pause className="h-4 w-4 text-amber-400" />}
                  {isPaused ? 'Resume' : 'Pause'}
                </button>
                <button onClick={onToggleMic} className="btn-secondary px-4 py-2.5">
                  <Mic className={`h-4 w-4 ${micMuted ? 'text-rose-400' : 'text-emerald-400'}`} />
                  {micMuted ? 'Mic Muted' : 'Mic On'}
                </button>
                {hasActiveCam && (
                  <button onClick={onToggleCam} className="btn-secondary px-4 py-2.5">
                    <Camera className={`h-4 w-4 ${camEnabledInRec ? 'text-indigo-400' : 'text-slate-500'}`} />
                    {camEnabledInRec ? 'Cam On' : 'Cam Off'}
                  </button>
                )}
                <button onClick={onStop} className="btn-danger px-6 py-2.5">
                  <Square className="h-4 w-4 fill-current" />
                  Stop &amp; Save Recording
                </button>
              </div>
            </div>
          ) : mode === 'screen' ? (
            <div className="glass-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-indigo-400" />
                  <h2 className="text-sm font-semibold text-white">Choose Screen or Window</h2>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg bg-canvas-900 p-0.5 border border-slate-800">
                    {(['all', 'screen', 'window'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setSourceFilter(f)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                          sourceFilter === f ? 'bg-canvas-750 text-white' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {f === 'all' ? 'All' : f === 'screen' ? 'Screens' : 'Windows'}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={loadSources}
                    className="btn-secondary p-2"
                    title="Refresh available screens & windows"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingSources ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-1">
                {filteredSources.map((src) => {
                  const selected = src.id === selectedSourceId;
                  return (
                    <button
                      key={src.id}
                      onClick={() => setSelectedSourceId(src.id)}
                      className={`group relative overflow-hidden rounded-xl border text-left transition ${
                        selected
                          ? 'border-indigo-500 bg-indigo-500/10 ring-2 ring-indigo-500/30'
                          : 'border-slate-800 bg-canvas-900/70 hover:border-slate-600'
                      }`}
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-black">
                        <img
                          src={src.thumbnailDataUrl}
                          alt={src.name}
                          className="h-full w-full object-cover transition group-hover:scale-[1.02]"
                        />
                        <div className="absolute top-2 left-2">
                          <span className="inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur">
                            {src.type === 'screen' ? <Monitor className="h-2.5 w-2.5" /> : <AppWindow className="h-2.5 w-2.5" />}
                            {src.type === 'screen' ? 'Display' : 'Window'}
                          </span>
                        </div>
                        {selected && (
                          <div className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-white shadow">
                            <Check className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 px-2.5 py-2">
                        {src.appIconDataUrl && (
                          <img src={src.appIconDataUrl} alt="" className="h-4 w-4 shrink-0 rounded" />
                        )}
                        <span className="truncate text-xs font-medium text-slate-200">{src.name}</span>
                      </div>
                    </button>
                  );
                })}
                {filteredSources.length === 0 && (
                  <div className="col-span-full py-12 text-center text-sm text-slate-500">
                    {loadingSources ? 'Scanning displays and windows...' : 'No capture sources found. Click refresh.'}
                  </div>
                )}
              </div>
            </div>
          ) : mode === 'camera' ? (
            <div className="glass-panel rounded-2xl p-5 flex flex-col items-center justify-center min-h-[380px]">
              <div className="relative w-full max-w-2xl aspect-video overflow-hidden rounded-2xl bg-black border border-slate-800">
                {previewCamStream ? (
                  <video
                    ref={camPreviewRef}
                    autoPlay
                    muted
                    playsInline
                    className={`h-full w-full object-cover ${mirrorWebcam ? 'scale-x-[-1]' : ''}`}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-500 text-sm">
                    Camera preview unavailable. Check camera permissions in Settings.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="glass-panel rounded-2xl p-10 flex flex-col items-center justify-center text-center min-h-[360px] space-y-5">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/25 to-cyan-500/25 border border-indigo-500/40">
                <Mic className="h-10 w-10 text-indigo-300" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">Voice &amp; Meeting Audio Recorder</h2>
                <p className="mt-1 text-sm text-slate-400 max-w-md">
                  Record unlimited interviews, lectures, podcasts, or voice memos locally with automatic offline Whisper transcription and AI meeting notes.
                </p>
              </div>
              <AudioVisualizer stream={previewMicStream} active={includeMic} color="#818cf8" />
            </div>
          )}

          {/* Audio/Webcam Live Strip */}
          {!isRecording && (
            <div className="glass-panel rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              {/* System Audio */}
              {mode === 'screen' && (
                <button
                  onClick={() => setIncludeSystemAudio((v) => !v)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                    includeSystemAudio
                      ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                      : 'border-slate-800 bg-canvas-900/70 text-slate-400'
                  }`}
                >
                  <span className="flex items-center gap-2.5 text-xs font-semibold">
                    {includeSystemAudio ? <Volume2 className="h-4 w-4 text-cyan-400" /> : <VolumeX className="h-4 w-4" />}
                    System Audio
                  </span>
                  <span className="text-[10px] uppercase font-bold">{includeSystemAudio ? 'On' : 'Off'}</span>
                </button>
              )}

              {/* Microphone */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-canvas-900/70 px-3 py-2">
                <button
                  onClick={() => setIncludeMic((v) => !v)}
                  className={`flex items-center gap-2 text-xs font-semibold ${includeMic ? 'text-indigo-300' : 'text-slate-500'}`}
                >
                  <Mic className="h-4 w-4" />
                  Mic
                </button>
                <AudioVisualizer stream={previewMicStream} active={includeMic} />
              </div>

              {/* Camera PiP Toggle */}
              {mode === 'screen' && (
                <button
                  onClick={() => setIncludeCamera((v) => !v)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                    includeCamera
                      ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
                      : 'border-slate-800 bg-canvas-900/70 text-slate-400'
                  }`}
                >
                  <span className="flex items-center gap-2.5 text-xs font-semibold">
                    <Camera className={`h-4 w-4 ${includeCamera ? 'text-indigo-400' : ''}`} />
                    Camera Bubble
                  </span>
                  <span className="text-[10px] uppercase font-bold">{includeCamera ? 'On' : 'Off'}</span>
                </button>
              )}
            </div>
          )}

          {/* Webcam PiP preview & customization */}
          {!isRecording && mode === 'screen' && includeCamera && previewCamStream && (
            <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <video
                  ref={camPreviewRef}
                  autoPlay
                  muted
                  playsInline
                  className={`h-16 w-16 object-cover border-2 border-indigo-400 shadow-lg ${
                    webcamShape === 'circle' ? 'rounded-full' : webcamShape === 'rounded' ? 'rounded-xl' : 'rounded-md'
                  } ${mirrorWebcam ? 'scale-x-[-1]' : ''}`}
                />
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-white">Camera Overlay Style (Baked into Recording)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['circle', 'rounded', 'square'] as WebcamShape[]).map((sh) => (
                      <button
                        key={sh}
                        onClick={() => {
                          setWebcamShape(sh);
                          onUpdateCompositor({ webcamShape: sh });
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium capitalize ${
                          webcamShape === sh ? 'bg-indigo-500 text-white' : 'bg-canvas-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {sh}
                      </button>
                    ))}
                    <button
                      onClick={() => {
                        setMirrorWebcam((v) => !v);
                        onUpdateCompositor({ mirrorWebcam: !mirrorWebcam });
                      }}
                      className="rounded-lg bg-canvas-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1"
                    >
                      <FlipHorizontal className="h-3 w-3" /> Mirror
                    </button>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {(['top-left', 'top-right', 'bottom-left', 'bottom-right'] as WebcamPosition[]).map((pos) => (
                  <button
                    key={pos}
                    onClick={() => {
                      setWebcamPosition(pos);
                      onUpdateCompositor({ webcamPosition: pos });
                    }}
                    className={`rounded-lg px-2 py-1 text-[10px] font-medium uppercase ${
                      webcamPosition === pos ? 'bg-indigo-500 text-white' : 'bg-canvas-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {pos.replace('-', ' ')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Recording Controls Card */}
        <div className="xl:col-span-4 space-y-4">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Recording Settings</h2>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Title (optional)</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isRecording}
                placeholder="e.g., Sprint Planning Meeting"
                className="input-field py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Folder</label>
                <select
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  disabled={isRecording}
                  className="input-field py-2 text-xs"
                >
                  <option value="">No Folder</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Countdown</label>
                <select
                  value={countdownSeconds}
                  onChange={(e) => setCountdownSeconds(Number(e.target.value) as 0 | 3 | 5)}
                  disabled={isRecording}
                  className="input-field py-2 text-xs"
                >
                  <option value={0}>Instant (0s)</option>
                  <option value={3}>3 seconds</option>
                  <option value={5}>5 seconds</option>
                </select>
              </div>
            </div>

            {mode !== 'audio' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-400">Quality (up to 4K)</label>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as AppSettings['defaultResolution'])}
                    disabled={isRecording}
                    className="input-field py-2 text-xs"
                  >
                    <option value="720p">720p HD</option>
                    <option value="1080p">1080p Full HD</option>
                    <option value="1440p">1440p QHD</option>
                    <option value="4k">4K Ultra HD</option>
                    <option value="native">Native Display</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-400">Frame Rate</label>
                  <select
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value) as 24 | 30 | 60)}
                    disabled={isRecording}
                    className="input-field py-2 text-xs"
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps (Smooth)</option>
                  </select>
                </div>
              </div>
            )}

            {micDevices.length > 0 && includeMic && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Microphone Input</label>
                <select
                  value={micDeviceId}
                  onChange={(e) => setMicDeviceId(e.target.value)}
                  disabled={isRecording}
                  className="input-field py-2 text-xs"
                >
                  {micDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Microphone ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {camDevices.length > 0 && (includeCamera || mode === 'camera') && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Webcam Device</label>
                <select
                  value={camDeviceId}
                  onChange={(e) => setCamDeviceId(e.target.value)}
                  disabled={isRecording}
                  className="input-field py-2 text-xs"
                >
                  {camDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-canvas-900/70 px-3 py-2.5 cursor-pointer">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                Auto-transcribe &amp; AI summarize after stop
              </span>
              <input
                type="checkbox"
                checked={autoTranscribe}
                onChange={(e) => setAutoTranscribe(e.target.checked)}
                disabled={isRecording}
                className="h-4 w-4 rounded accent-indigo-500"
              />
            </label>

            {!isRecording && (
              <button
                onClick={handleStart}
                disabled={mode === 'screen' && !selectedSourceId && sources.length > 0}
                className="btn-danger w-full py-3.5 text-sm font-bold tracking-wide"
              >
                <Circle className="h-4 w-4 fill-current" />
                Start Recording ({mode === 'audio' ? 'Audio' : mode === 'camera' ? 'Camera' : 'Screen'})
              </button>
            )}

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
              <span>Global shortcut:</span>
              <kbd className="rounded bg-canvas-800 px-1.5 py-0.5 font-mono text-slate-300">
                {settings.hotkeys.toggleRecord}
              </kbd>
            </div>
          </div>

          {/* Recent Recordings */}
          {recentRecordings.length > 0 && (
            <div className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Recent Captures</div>
              <div className="space-y-2">
                {recentRecordings.slice(0, 3).map((rec) => (
                  <button
                    key={rec.id}
                    onClick={() => onOpenRecording(rec.id)}
                    className="flex w-full items-center gap-3 rounded-xl bg-canvas-900/70 p-2 text-left transition hover:bg-canvas-800 border border-slate-800/70"
                  >
                    <div className="h-10 w-16 shrink-0 overflow-hidden rounded-lg bg-black flex items-center justify-center">
                      {rec.thumbnailPath ? (
                        <img src={`media://local?path=${encodeURIComponent(rec.thumbnailPath)}`} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Mic className="h-4 w-4 text-indigo-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-200">{rec.title}</div>
                      <div className="text-[11px] text-slate-500">{formatDuration(rec.duration)}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
