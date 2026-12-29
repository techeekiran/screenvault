import React, { useEffect, useRef } from 'react';

interface AudioVisualizerProps {
  stream: MediaStream | null;
  active: boolean;
  label?: string;
  color?: string;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  stream,
  active,
  label,
  color = '#6366f1',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!stream || !active || stream.getAudioTracks().length === 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 24;
      const gap = 3;
      const bw = (canvas.width - gap * (bars - 1)) / bars;
      ctx.fillStyle = 'rgba(71, 85, 105, 0.35)';
      for (let i = 0; i < bars; i++) {
        ctx.fillRect(i * (bw + gap), canvas.height / 2 - 2, bw, 4);
      }
      return;
    }

    let audioCtx: AudioContext | null = null;
    let rafId = 0;
    try {
      audioCtx = new AudioContext();
      const src = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const draw = () => {
        rafId = requestAnimationFrame(draw);
        analyser.getByteFrequencyData(data);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const bars = 24;
        const gap = 3;
        const bw = (canvas.width - gap * (bars - 1)) / bars;
        for (let i = 0; i < bars; i++) {
          const v = (data[i % data.length] || 0) / 255;
          const h = Math.max(4, v * (canvas.height - 4));
          const y = (canvas.height - h) / 2;
          ctx.fillStyle = v > 0.85 ? '#f43f5e' : v > 0.55 ? '#a78bfa' : color;
          ctx.beginPath();
          ctx.roundRect(i * (bw + gap), y, bw, h, 2);
          ctx.fill();
        }
      };
      draw();
    } catch {
      // ignore audio context errors
    }

    return () => {
      cancelAnimationFrame(rafId);
      audioCtx?.close().catch(() => {});
    };
  }, [stream, active, color]);

  return (
    <div className="flex items-center gap-2.5">
      {label && <span className="text-[11px] font-medium text-slate-400 w-16 truncate">{label}</span>}
      <canvas ref={canvasRef} width={160} height={24} className="rounded flex-1 max-w-[180px]" />
    </div>
  );
};
