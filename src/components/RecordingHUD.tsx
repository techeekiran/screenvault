import React from 'react';
import { Pause, Play, Square, Mic, MicOff, Camera, CameraOff, Trash2 } from 'lucide-react';
import { formatDuration } from '../utils/format';

interface RecordingHUDProps {
  elapsedSec: number;
  paused: boolean;
  micMuted: boolean;
  camEnabled: boolean;
  hasCam: boolean;
  onPauseResume: () => void;
  onStop: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onDiscard: () => void;
}

export const RecordingHUD: React.FC<RecordingHUDProps> = ({
  elapsedSec,
  paused,
  micMuted,
  camEnabled,
  hasCam,
  onPauseResume,
  onStop,
  onToggleMic,
  onToggleCam,
  onDiscard,
}) => {
  return (
    <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 animate-fade-in">
      <div className="flex items-center gap-2.5 rounded-2xl border border-slate-700/90 bg-canvas-900/95 px-4 py-2.5 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <div className="flex items-center gap-2 pr-2 border-r border-slate-700/80">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              paused ? 'bg-amber-400' : 'bg-rose-500 animate-pulse'
            }`}
          />
          <span className="font-mono text-sm font-bold text-white tabular-nums min-w-[54px]">
            {formatDuration(elapsedSec)}
          </span>
          {paused && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
              Paused
            </span>
          )}
        </div>

        <button
          onClick={onPauseResume}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-canvas-800 text-slate-200 hover:bg-canvas-750 transition"
          title={paused ? 'Resume (Ctrl+Shift+P)' : 'Pause (Ctrl+Shift+P)'}
        >
          {paused ? <Play className="h-4 w-4 text-emerald-400" /> : <Pause className="h-4 w-4" />}
        </button>

        <button
          onClick={onToggleMic}
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
            micMuted ? 'bg-rose-500/20 text-rose-400' : 'bg-canvas-800 text-slate-200 hover:bg-canvas-750'
          }`}
          title={micMuted ? 'Unmute Microphone' : 'Mute Microphone'}
        >
          {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        {hasCam && (
          <button
            onClick={onToggleCam}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
              !camEnabled ? 'bg-slate-700/50 text-slate-400' : 'bg-canvas-800 text-indigo-300 hover:bg-canvas-750'
            }`}
            title={camEnabled ? 'Hide Camera Bubble' : 'Show Camera Bubble'}
          >
            {camEnabled ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
          </button>
        )}

        <button
          onClick={onStop}
          className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400 transition shadow-md shadow-rose-500/30"
          title="Stop & Save Recording (Ctrl+Shift+R)"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
          Stop &amp; Save
        </button>

        <button
          onClick={onDiscard}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 transition"
          title="Discard recording"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
