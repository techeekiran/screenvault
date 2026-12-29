import React, { useState } from 'react';
import { Scissors, Loader2, Copy, Replace, X } from 'lucide-react';
import { Recording } from '../types';
import { formatDuration } from '../utils/format';

interface VideoTrimmerProps {
  recording: Recording;
  currentTime: number;
  onSeek: (time: number) => void;
  onTrim: (start: number, end: number, saveAsCopy: boolean) => Promise<void>;
  onClose: () => void;
}

export const VideoTrimmer: React.FC<VideoTrimmerProps> = ({
  recording,
  currentTime,
  onSeek,
  onTrim,
  onClose,
}) => {
  const duration = Math.max(0.5, recording.duration || 1);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(duration);
  const [working, setWorking] = useState(false);

  const peaks = recording.waveformPeaks?.length
    ? recording.waveformPeaks
    : Array.from({ length: 100 }, (_, i) => 0.2 + 0.55 * Math.abs(Math.sin(i * 0.45)));

  const startPct = (start / duration) * 100;
  const endPct = (end / duration) * 100;
  const curPct = (Math.min(currentTime, duration) / duration) * 100;

  const runTrim = async (saveAsCopy: boolean) => {
    if (end - start < 0.5) return;
    setWorking(true);
    try {
      await onTrim(start, end, saveAsCopy);
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-500/30 bg-canvas-900/95 p-4 space-y-3 animate-fade-in">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Scissors className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-semibold text-white">Timeline Trimmer</span>
          <span className="badge bg-canvas-800 text-[10px] font-mono text-indigo-300">
            Keep: {formatDuration(start)} → {formatDuration(end)} ({formatDuration(end - start)})
          </span>
        </div>
        <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-canvas-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Waveform Timeline */}
      <div className="relative h-14 w-full overflow-hidden rounded-xl bg-canvas-950 border border-slate-800 flex items-center px-1 gap-[2px]">
        {peaks.map((p, i) => (
          <div
            key={i}
            onClick={() => onSeek((i / peaks.length) * duration)}
            className="flex-1 rounded-sm cursor-pointer transition hover:opacity-100"
            style={{
              height: `${Math.max(12, Math.round(p * 88))}%`,
              backgroundColor:
                (i / peaks.length) * 100 >= startPct && (i / peaks.length) * 100 <= endPct
                  ? '#6366f1'
                  : 'rgba(71, 85, 105, 0.35)',
            }}
          />
        ))}
        {/* Playhead */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow"
          style={{ left: `${curPct}%` }}
        />
        {/* Dimmed cut regions */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/55 border-r-2 border-indigo-400"
          style={{ width: `${startPct}%` }}
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 bg-black/55 border-l-2 border-indigo-400"
          style={{ width: `${100 - endPct}%` }}
        />
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Start Trim</span>
            <button onClick={() => setStart(Math.min(end - 0.5, currentTime))} className="text-indigo-400 hover:underline">
              Set to playhead ({formatDuration(currentTime)})
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0.5, duration - 0.5)}
            step={0.1}
            value={start}
            onChange={(e) => setStart(Math.min(end - 0.5, Number(e.target.value)))}
            className="studio-range w-full"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>End Trim</span>
            <button onClick={() => setEnd(Math.max(start + 0.5, currentTime))} className="text-indigo-400 hover:underline">
              Set to playhead ({formatDuration(currentTime)})
            </button>
          </div>
          <input
            type="range"
            min={0.5}
            max={duration}
            step={0.1}
            value={end}
            onChange={(e) => setEnd(Math.max(start + 0.5, Number(e.target.value)))}
            className="studio-range w-full"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          disabled={working}
          onClick={() => runTrim(false)}
          className="btn-secondary py-1.5 px-3 text-xs text-amber-300 border-amber-500/30 hover:bg-amber-500/10"
        >
          {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Replace className="h-3.5 w-3.5" />}
          Replace Original
        </button>
        <button disabled={working} onClick={() => runTrim(true)} className="btn-primary py-1.5 px-3.5 text-xs">
          {working ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
          Save Trimmed Copy
        </button>
      </div>
    </div>
  );
};
