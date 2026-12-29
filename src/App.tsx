import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { AppSettings, Folder, JobProgress, Recording } from './types';
import { NavSection, Sidebar } from './components/Sidebar';
import { RecorderStudio, RecordingMode } from './components/RecorderStudio';
import { LibraryView } from './components/LibraryView';
import { RecordingDetail } from './components/RecordingDetail';
import { RecordingHUD } from './components/RecordingHUD';
import { ExportShareModal } from './components/ExportShareModal';
import { ImportModal } from './components/ImportModal';
import { SettingsModal } from './components/SettingsModal';
import { CompositorHandle, createScreenWebcamCompositor, WebcamPosition, WebcamShape } from './utils/canvasCompositor';

const DEFAULT_RES_DIMENSIONS: Record<AppSettings['defaultResolution'], { width: number; height: number }> = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '1440p': { width: 2560, height: 1440 },
  '4k': { width: 3840, height: 2160 },
  native: { width: 1920, height: 1080 },
};

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [storageStats, setStorageStats] = useState({ totalBytes: 0, totalDuration: 0, activeCount: 0 });

  const [nav, setNav] = useState<NavSection>({ kind: 'recorder' });
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showExportShare, setShowExportShare] = useState(false);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [jobs, setJobs] = useState<Record<string, JobProgress>>({});

  // Recording runtime state (refs for hotkeys & unlimited streaming)
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camEnabledInRec, setCamEnabledInRec] = useState(true);
  const [hasActiveCam, setHasActiveCam] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const micStreamRef = useRef<MediaStream | null>(null);
  const compositorRef = useRef<CompositorHandle | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const pendingChunksRef = useRef<Promise<any>>(Promise.resolve());
  const autoTranscribeAfterStopRef = useRef(false);
  const folderForRecordingRef = useRef<string | null>(null);
  const titleForRecordingRef = useRef<string>('');
  const isRecordingRef = useRef(false);
  const isPausedRef = useRef(false);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const refreshLibrary = useCallback(async () => {
    const [recs, flds, stats] = await Promise.all([
      window.screenvault.listRecordings(),
      window.screenvault.listFolders(),
      window.screenvault.getStorageStats(),
    ]);
    setRecordings(recs);
    setFolders(flds);
    setStorageStats(stats);
  }, []);

  useEffect(() => {
    Promise.all([
      window.screenvault.getSettings(),
      window.screenvault.listRecordings(),
      window.screenvault.listFolders(),
      window.screenvault.getStorageStats(),
    ])
      .then(([s, recs, flds, stats]) => {
        setSettings(s);
        setRecordings(recs);
        setFolders(flds);
        setStorageStats(stats);
        setReady(true);
      })
      .catch((err) => {
        console.error('Init failed:', err);
        notify('Failed to initialize ScreenVault', 'error');
      });
  }, [notify]);

  // Listen to backend job progress events
  useEffect(() => {
    const unsub = window.screenvault.onJobProgress((prog) => {
      setJobs((prev) => {
        const next = { ...prev, [prog.jobId]: prog };
        if (prog.status === 'done' || prog.status === 'error' || prog.status === 'cancelled') {
          setTimeout(() => {
            setJobs((cur) => {
              const copy = { ...cur };
              delete copy[prog.jobId];
              return copy;
            });
          }, 2500);
        }
        return next;
      });
    });
    return unsub;
  }, []);

  const cleanupStreams = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    compositorRef.current?.destroy();
    compositorRef.current = null;
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    micStreamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setIsRecording(false);
    setIsPaused(false);
    setHasActiveCam(false);
    setMicMuted(false);
    setCamEnabledInRec(true);
    isRecordingRef.current = false;
    isPausedRef.current = false;
  };

  const stopRecording = useCallback(async () => {
    const mr = mediaRecorderRef.current;
    const sessionId = sessionIdRef.current;
    if (!mr || !sessionId) return;

    mediaRecorderRef.current = null;
    const finalDuration = elapsedRef.current;

    await new Promise<void>((resolve) => {
      mr.onstop = () => resolve();
      if (mr.state !== 'inactive') mr.stop();
      else resolve();
    });

    // Wait for all disk writes to flush
    await pendingChunksRef.current;
    cleanupStreams();
    sessionIdRef.current = null;

    try {
      notify('Finalizing recording & generating thumbnail...', 'info');
      const saved = await window.screenvault.finishRecorderSession(
        sessionId,
        finalDuration,
        titleForRecordingRef.current || undefined,
        folderForRecordingRef.current
      );
      await refreshLibrary();
      setSelectedRecordingId(saved.id);
      notify(`Saved "${saved.title}"!`, 'success');

      if (autoTranscribeAfterStopRef.current && saved.hasAudio) {
        handleStartTranscribe(saved.id, saved.language || 'auto', 'transcribe');
      }
    } catch (err) {
      notify(`Failed to save recording: ${(err as Error).message}`, 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notify, refreshLibrary]);

  const discardRecording = useCallback(async () => {
    const mr = mediaRecorderRef.current;
    const sessionId = sessionIdRef.current;
    mediaRecorderRef.current = null;
    sessionIdRef.current = null;
    if (mr && mr.state !== 'inactive') mr.stop();
    cleanupStreams();
    if (sessionId) await window.screenvault.cancelRecorderSession(sessionId);
    notify('Recording discarded', 'info');
  }, [notify]);

  const togglePauseResume = useCallback(() => {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    if (mr.state === 'recording') {
      mr.pause();
      setIsPaused(true);
      isPausedRef.current = true;
    } else if (mr.state === 'paused') {
      mr.resume();
      setIsPaused(false);
      isPausedRef.current = false;
    }
  }, []);

  // Global hotkeys from Electron main process
  useEffect(() => {
    const unsubToggle = window.screenvault.onHotkeyToggleRecord(() => {
      if (isRecordingRef.current) {
        stopRecording();
      } else {
        setNav({ kind: 'recorder' });
        setSelectedRecordingId(null);
      }
    });
    const unsubPause = window.screenvault.onHotkeyPauseResume(() => {
      if (isRecordingRef.current) togglePauseResume();
    });
    return () => {
      unsubToggle();
      unsubPause();
    };
  }, [stopRecording, togglePauseResume]);

  const handleStartRecording = async (config: {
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
  }) => {
    if (isRecording) return;

    try {
      // Optional countdown
      if (config.countdownSeconds > 0) {
        for (let c = config.countdownSeconds; c >= 1; c--) {
          setCountdown(c);
          await new Promise((r) => setTimeout(r, 950));
        }
        setCountdown(null);
      }

      const audioTracksToMix: MediaStreamTrack[] = [];
      let videoStream: MediaStream | null = null;
      let camStream: MediaStream | null = null;

      // 1. Capture Mic if enabled
      if (config.includeMic) {
        try {
          const ms = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: config.micDeviceId ? { exact: config.micDeviceId } : undefined,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          streamsRef.current.push(ms);
          micStreamRef.current = ms;
          audioTracksToMix.push(...ms.getAudioTracks());
        } catch (err) {
          notify(`Mic unavailable: ${(err as Error).message}`, 'error');
        }
      }

      // 2. Capture Webcam if enabled
      if (config.includeCamera) {
        try {
          camStream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: config.camDeviceId ? { exact: config.camDeviceId } : undefined,
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: config.fps },
            },
            audio: false,
          });
          streamsRef.current.push(camStream);
          setHasActiveCam(true);
        } catch (err) {
          notify(`Camera unavailable: ${(err as Error).message}`, 'error');
        }
      }

      // 3. Capture Screen + System Audio loopback if mode === 'screen'
      if (config.mode === 'screen') {
        await window.screenvault.setSelectedSource(config.sourceId, config.includeSystemAudio);
        const dims = DEFAULT_RES_DIMENSIONS[config.resolution] || { width: 1920, height: 1080 };
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: config.resolution === 'native' ? undefined : { ideal: dims.width },
            height: config.resolution === 'native' ? undefined : { ideal: dims.height },
            frameRate: { ideal: config.fps },
          },
          audio: config.includeSystemAudio,
        });
        streamsRef.current.push(screenStream);

        // If user clicks OS "Stop Sharing" button, cleanly finish recording
        screenStream.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (isRecordingRef.current) stopRecording();
        });

        audioTracksToMix.push(...screenStream.getAudioTracks());

        // Composite screen + webcam PiP onto canvas if webcam is active
        if (camStream) {
          const trackSettings = screenStream.getVideoTracks()[0]?.getSettings();
          const compW = trackSettings?.width || dims.width;
          const compH = trackSettings?.height || dims.height;
          const comp = createScreenWebcamCompositor({
            screenStream,
            webcamStream: camStream,
            width: compW,
            height: compH,
            fps: config.fps,
            webcamPosition: config.webcamPosition,
            webcamShape: config.webcamShape,
            webcamSizeRatio: 0.2,
            mirrorWebcam: config.mirrorWebcam,
          });
          compositorRef.current = comp;
          videoStream = comp.stream;
        } else {
          videoStream = screenStream;
        }
      } else if (config.mode === 'camera') {
        videoStream = camStream;
      }

      // 4. Mix system audio + mic smoothly into a single audio track via AudioContext
      const finalStream = new MediaStream();
      if (videoStream) {
        videoStream.getVideoTracks().forEach((t) => finalStream.addTrack(t));
      }
      if (audioTracksToMix.length === 1) {
        finalStream.addTrack(audioTracksToMix[0]);
      } else if (audioTracksToMix.length > 1) {
        const audioCtx = new AudioContext();
        audioCtxRef.current = audioCtx;
        const dest = audioCtx.createMediaStreamDestination();
        for (const track of audioTracksToMix) {
          const src = audioCtx.createMediaStreamSource(new MediaStream([track]));
          src.connect(dest);
        }
        dest.stream.getAudioTracks().forEach((t) => finalStream.addTrack(t));
      }

      // 5. Pick optimal MIME type & open disk-streaming file writer
      const isAudioOnly = config.mode === 'audio';
      const candidates = isAudioOnly
        ? ['audio/webm;codecs=opus', 'audio/webm']
        : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
      const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || (isAudioOnly ? 'audio/webm' : 'video/webm');

      const { sessionId } = await window.screenvault.startRecorderSession({
        title: config.title || undefined,
        sourceType: config.mode,
        ext: 'webm',
      });
      sessionIdRef.current = sessionId;
      autoTranscribeAfterStopRef.current = config.autoTranscribe;
      folderForRecordingRef.current = config.folderId;
      titleForRecordingRef.current = config.title;
      pendingChunksRef.current = Promise.resolve();

      const bitrate = config.resolution === '4k' ? 14_000_000 : config.resolution === '1440p' ? 8_000_000 : 5_000_000;
      const recorder = new MediaRecorder(finalStream, {
        mimeType,
        ...(isAudioOnly ? { audioBitsPerSecond: 128_000 } : { videoBitsPerSecond: bitrate, audioBitsPerSecond: 160_000 }),
      });
      mediaRecorderRef.current = recorder;

      // Stream every 1-second chunk straight to disk (unlimited recording duration!)
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0 && sessionIdRef.current) {
          const sid = sessionIdRef.current;
          pendingChunksRef.current = pendingChunksRef.current.then(async () => {
            const arr = new Uint8Array(await ev.data.arrayBuffer());
            await window.screenvault.writeRecorderChunk(sid, arr);
          });
        }
      };

      recorder.start(1000);
      elapsedRef.current = 0;
      setElapsedSec(0);
      setIsRecording(true);
      setIsPaused(false);
      isRecordingRef.current = true;
      isPausedRef.current = false;

      timerRef.current = window.setInterval(() => {
        if (!isPausedRef.current) {
          elapsedRef.current += 1;
          setElapsedSec(elapsedRef.current);
        }
      }, 1000);
    } catch (err) {
      setCountdown(null);
      cleanupStreams();
      notify(`Could not start recording: ${(err as Error).message}`, 'error');
    }
  };

  const handleToggleMicMute = () => {
    const next = !micMuted;
    setMicMuted(next);
    micStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const handleToggleCamInRec = () => {
    const next = !camEnabledInRec;
    setCamEnabledInRec(next);
    compositorRef.current?.setWebcamEnabled(next);
  };

  const handleStartTranscribe = async (recordingId: string, language: string, task: 'transcribe' | 'translate') => {
    try {
      const updated = await window.screenvault.startTranscription(recordingId, { language, task });
      if (updated) {
        setRecordings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        notify('Transcription complete!', 'success');
        if (settings?.autoSummarize) {
          handleGenerateSummary(recordingId);
        }
      }
    } catch (err) {
      notify((err as Error).message, 'error');
      refreshLibrary();
    }
  };

  const handleGenerateSummary = async (recordingId: string) => {
    try {
      const updated = await window.screenvault.generateSummary(recordingId);
      if (updated) {
        setRecordings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        notify('AI Summary & chapters ready!', 'success');
      }
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  const handleUpdateRecording = async (id: string, patch: Partial<Recording>) => {
    const updated = await window.screenvault.updateRecording(id, patch);
    if (updated) {
      setRecordings((prev) => prev.map((r) => (r.id === id ? updated : r)));
    }
  };

  const selectedRecording = useMemo(
    () => (selectedRecordingId ? recordings.find((r) => r.id === selectedRecordingId) || null : null),
    [recordings, selectedRecordingId]
  );

  const counts = useMemo(() => {
    const byFolder: Record<string, number> = {};
    let all = 0;
    let starred = 0;
    let audio = 0;
    let trash = 0;
    for (const r of recordings) {
      if (r.trashed) {
        trash++;
      } else {
        all++;
        if (r.starred) starred++;
        if (r.mediaType === 'audio') audio++;
        if (r.folderId) byFolder[r.folderId] = (byFolder[r.folderId] || 0) + 1;
      }
    }
    return { all, starred, audio, trash, byFolder };
  }, [recordings]);

  if (!ready || !settings) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-canvas-950 text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
          <span className="text-sm font-medium">Loading ScreenVault...</span>
        </div>
      </div>
    );
  }

  const activeTranscribeJob = selectedRecording ? jobs[`transcribe-${selectedRecording.id}`] : undefined;
  const activeAiJob = selectedRecording ? jobs[`ai-${selectedRecording.id}`] : undefined;
  const activeKfJob = selectedRecording ? jobs[`kf-${selectedRecording.id}`] : undefined;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas-950 text-slate-100">
      <Sidebar
        activeNav={nav}
        onSelectNav={(next) => {
          setNav(next);
          setSelectedRecordingId(null);
        }}
        folders={folders}
        onCreateFolder={async (name, color) => {
          await window.screenvault.createFolder(name, color);
          refreshLibrary();
        }}
        onDeleteFolder={async (id) => {
          await window.screenvault.deleteFolder(id);
          if (nav.kind === 'folder' && nav.folderId === id) setNav({ kind: 'all' });
          refreshLibrary();
        }}
        onOpenImport={() => setShowImport(true)}
        onOpenSettings={() => setShowSettings(true)}
        counts={counts}
        storageStats={storageStats}
        isRecording={isRecording}
      />

      <main className="relative flex-1 overflow-hidden">
        {selectedRecording ? (
          <RecordingDetail
            recording={selectedRecording}
            settings={settings}
            folders={folders}
            isTranscribing={selectedRecording.transcriptionStatus === 'processing' || Boolean(activeTranscribeJob)}
            transcribeProgress={activeTranscribeJob ? { percent: activeTranscribeJob.percent, message: activeTranscribeJob.message } : undefined}
            isSummarizing={Boolean(activeAiJob)}
            isExtractingFrames={Boolean(activeKfJob)}
            onBack={() => setSelectedRecordingId(null)}
            onUpdate={(patch) => handleUpdateRecording(selectedRecording.id, patch)}
            onStartTranscribe={(lang, task) => handleStartTranscribe(selectedRecording.id, lang, task)}
            onCancelTranscribe={() => {
              window.screenvault.cancelTranscription(selectedRecording.id);
              handleUpdateRecording(selectedRecording.id, { transcriptionStatus: 'idle' });
            }}
            onGenerateSummary={() => handleGenerateSummary(selectedRecording.id)}
            onAskQuestion={async (q) => {
              const res = await window.screenvault.askRecording(selectedRecording.id, q);
              if (res.recording) {
                setRecordings((prev) => prev.map((r) => (r.id === res.recording.id ? res.recording : r)));
              }
            }}
            onClearChat={async () => {
              const updated = await window.screenvault.clearChat(selectedRecording.id);
              if (updated) setRecordings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
            }}
            onExtractKeyframes={async () => {
              try {
                const updated = await window.screenvault.extractKeyframes(selectedRecording.id, 8);
                if (updated) setRecordings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
                notify('Extracted visual keyframes!', 'success');
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
            onAnalyzeVisuals={async () => {
              try {
                const updated = await window.screenvault.analyzeVisuals(selectedRecording.id);
                if (updated) setRecordings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
                notify('Visual analysis ready!', 'success');
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
            onTrim={async (start, end, saveAsCopy) => {
              try {
                const updated = await window.screenvault.trimMedia(selectedRecording.id, start, end, saveAsCopy, true);
                await refreshLibrary();
                if (saveAsCopy && updated) setSelectedRecordingId(updated.id);
                notify(saveAsCopy ? 'Trimmed copy created!' : 'Recording trimmed!', 'success');
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
            onOpenExportShare={() => setShowExportShare(true)}
            onQuickExportDoc={async (fmt) => {
              try {
                const out = await window.screenvault.exportDocument(selectedRecording.id, fmt);
                if (out) notify(`Exported ${fmt.toUpperCase()}!`, 'success');
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
            onDelete={async () => {
              await handleUpdateRecording(selectedRecording.id, { trashed: true });
              setSelectedRecordingId(null);
              notify('Moved to trash', 'info');
            }}
          />
        ) : nav.kind === 'recorder' ? (
          <RecorderStudio
            settings={settings}
            folders={folders}
            isRecording={isRecording}
            isPaused={isPaused}
            elapsedSec={elapsedSec}
            countdown={countdown}
            micMuted={micMuted}
            camEnabledInRec={camEnabledInRec}
            hasActiveCam={hasActiveCam}
            onStartRecording={handleStartRecording}
            onPauseResume={togglePauseResume}
            onStop={stopRecording}
            onToggleMic={handleToggleMicMute}
            onToggleCam={handleToggleCamInRec}
            recentRecordings={recordings.filter((r) => !r.trashed)}
            onOpenRecording={(id) => setSelectedRecordingId(id)}
            onUpdateCompositor={(patch) => compositorRef.current?.updateOptions(patch)}
          />
        ) : (
          <LibraryView
            nav={nav}
            recordings={recordings}
            folders={folders}
            onOpenRecording={(id) => setSelectedRecordingId(id)}
            onToggleStar={(rec) => handleUpdateRecording(rec.id, { starred: !rec.starred })}
            onMoveToTrash={(rec) => {
              handleUpdateRecording(rec.id, { trashed: true });
              notify('Moved to trash', 'info');
            }}
            onRestore={(rec) => {
              handleUpdateRecording(rec.id, { trashed: false });
              notify('Recording restored!', 'success');
            }}
            onDeleteForever={async (rec) => {
              await window.screenvault.deleteRecording(rec.id, true);
              refreshLibrary();
              notify('Deleted permanently', 'info');
            }}
            onOpenImport={() => setShowImport(true)}
            onStartNewRecording={() => setNav({ kind: 'recorder' })}
            onDropFiles={async (paths) => {
              try {
                const imported = await window.screenvault.importFiles(paths, nav.kind === 'folder' ? nav.folderId : null);
                await refreshLibrary();
                notify(`Imported ${imported.length} file(s)!`, 'success');
              } catch (err) {
                notify((err as Error).message, 'error');
              }
            }}
          />
        )}
      </main>

      {/* Floating Recording HUD (always visible even when browsing library during recording) */}
      {isRecording && settings.showRecordingHud && (
        <RecordingHUD
          elapsedSec={elapsedSec}
          paused={isPaused}
          micMuted={micMuted}
          camEnabled={camEnabledInRec}
          hasCam={hasActiveCam}
          onPauseResume={togglePauseResume}
          onStop={stopRecording}
          onToggleMic={handleToggleMicMute}
          onToggleCam={handleToggleCamInRec}
          onDiscard={discardRecording}
        />
      )}

      {/* Modals */}
      {showImport && (
        <ImportModal
          folders={folders}
          onClose={() => setShowImport(false)}
          onImportFiles={async (paths, folderId) => {
            const imported = await window.screenvault.importFiles(paths, folderId);
            await refreshLibrary();
            if (imported[0]) setSelectedRecordingId(imported[0].id);
            notify(`Imported ${imported.length} file(s)!`, 'success');
          }}
          onImportUrl={async (url, folderId) => {
            const rec = await window.screenvault.importUrl(url, folderId);
            await refreshLibrary();
            setSelectedRecordingId(rec.id);
            notify(`Imported "${rec.title}"!`, 'success');
          }}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={async (patch) => {
            const updated = await window.screenvault.updateSettings(patch);
            setSettings(updated);
            notify('Settings saved!', 'success');
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showExportShare && selectedRecording && (
        <ExportShareModal
          recording={selectedRecording}
          onClose={() => setShowExportShare(false)}
          onRecordingUpdated={(rec) => setRecordings((prev) => prev.map((r) => (r.id === rec.id ? rec : r)))}
          onNotify={(m, t) => notify(m, t)}
        />
      )}

      {/* Global Toast Notifications */}
      <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-xl animate-fade-in ${
              t.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
                : t.type === 'info'
                  ? 'border-indigo-500/40 bg-canvas-900/95 text-indigo-200'
                  : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
            }`}
          >
            {t.type === 'error' ? (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            ) : t.type === 'info' ? (
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
