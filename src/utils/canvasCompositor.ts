export type WebcamPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
export type WebcamShape = 'circle' | 'rounded' | 'square';

export interface CompositorOptions {
  screenStream: MediaStream;
  webcamStream: MediaStream | null;
  width: number;
  height: number;
  fps: number;
  webcamPosition: WebcamPosition;
  webcamShape: WebcamShape;
  webcamSizeRatio: number; // e.g. 0.2
  mirrorWebcam: boolean;
}

export interface CompositorHandle {
  stream: MediaStream;
  updateOptions: (patch: Partial<Pick<CompositorOptions, 'webcamPosition' | 'webcamShape' | 'webcamSizeRatio' | 'mirrorWebcam'>>) => void;
  setWebcamEnabled: (enabled: boolean) => void;
  destroy: () => void;
}

/**
 * Composites screen video + draggable/styled webcam PiP bubble onto an offscreen canvas
 * so exported recordings contain the webcam bubble seamlessly with zero post-processing.
 */
export function createScreenWebcamCompositor(opts: CompositorOptions): CompositorHandle {
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  const screenVideo = document.createElement('video');
  screenVideo.srcObject = opts.screenStream;
  screenVideo.muted = true;
  screenVideo.playsInline = true;
  screenVideo.play().catch(() => {});

  let webcamVideo: HTMLVideoElement | null = null;
  if (opts.webcamStream) {
    webcamVideo = document.createElement('video');
    webcamVideo.srcObject = opts.webcamStream;
    webcamVideo.muted = true;
    webcamVideo.playsInline = true;
    webcamVideo.play().catch(() => {});
  }

  let current = {
    webcamPosition: opts.webcamPosition,
    webcamShape: opts.webcamShape,
    webcamSizeRatio: opts.webcamSizeRatio,
    mirrorWebcam: opts.mirrorWebcam,
  };
  let webcamEnabled = Boolean(opts.webcamStream);
  let destroyed = false;

  const drawFrame = () => {
    if (destroyed) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, w, h);

    // Draw screen maintaining aspect ratio (letterbox if needed)
    if (screenVideo.readyState >= 2 && screenVideo.videoWidth > 0) {
      const sRatio = screenVideo.videoWidth / screenVideo.videoHeight;
      const cRatio = w / h;
      let dw = w;
      let dh = h;
      let dx = 0;
      let dy = 0;
      if (sRatio > cRatio) {
        dh = w / sRatio;
        dy = (h - dh) / 2;
      } else {
        dw = h * sRatio;
        dx = (w - dw) / 2;
      }
      ctx.drawImage(screenVideo, dx, dy, dw, dh);
    }

    // Draw webcam PiP bubble
    if (webcamEnabled && webcamVideo && webcamVideo.readyState >= 2 && webcamVideo.videoWidth > 0) {
      const size = Math.round(Math.min(w, h) * current.webcamSizeRatio);
      const pad = Math.round(Math.min(w, h) * 0.032);
      const isSquare = current.webcamShape === 'square' || current.webcamShape === 'circle';
      const bw = isSquare ? size : Math.round(size * 1.33);
      const bh = size;

      let bx = w - bw - pad;
      let by = h - bh - pad;
      if (current.webcamPosition === 'bottom-left') { bx = pad; by = h - bh - pad; }
      else if (current.webcamPosition === 'top-right') { bx = w - bw - pad; by = pad; }
      else if (current.webcamPosition === 'top-left') { bx = pad; by = pad; }

      ctx.save();
      ctx.beginPath();
      if (current.webcamShape === 'circle') {
        ctx.arc(bx + bw / 2, by + bh / 2, bw / 2, 0, Math.PI * 2);
      } else {
        const r = current.webcamShape === 'rounded' ? Math.round(size * 0.14) : 12;
        ctx.roundRect(bx, by, bw, bh, r);
      }
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
      ctx.clip();

      // Crop center-cover for webcam
      const vRatio = webcamVideo.videoWidth / webcamVideo.videoHeight;
      const bRatio = bw / bh;
      let sx = 0;
      let sy = 0;
      let sw = webcamVideo.videoWidth;
      let sh = webcamVideo.videoHeight;
      if (vRatio > bRatio) {
        sw = webcamVideo.videoHeight * bRatio;
        sx = (webcamVideo.videoWidth - sw) / 2;
      } else {
        sh = webcamVideo.videoWidth / bRatio;
        sy = (webcamVideo.videoHeight - sh) / 2;
      }

      if (current.mirrorWebcam) {
        ctx.translate(bx + bw, by);
        ctx.scale(-1, 1);
        ctx.drawImage(webcamVideo, sx, sy, sw, sh, 0, 0, bw, bh);
      } else {
        ctx.drawImage(webcamVideo, sx, sy, sw, sh, bx, by, bw, bh);
      }
      ctx.restore();

      // Crisp border ring
      ctx.save();
      ctx.beginPath();
      if (current.webcamShape === 'circle') {
        ctx.arc(bx + bw / 2, by + bh / 2, bw / 2, 0, Math.PI * 2);
      } else {
        const r = current.webcamShape === 'rounded' ? Math.round(size * 0.14) : 12;
        ctx.roundRect(bx, by, bw, bh, r);
      }
      ctx.lineWidth = Math.max(3, Math.round(w * 0.0025));
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.9)';
      ctx.stroke();
      ctx.restore();
    }
  };

  // Use interval instead of requestAnimationFrame so recording stays smooth even when tab/window is minimized or backgrounded!
  const intervalMs = Math.max(16, Math.floor(1000 / Math.min(60, opts.fps)));
  const timer = window.setInterval(drawFrame, intervalMs);
  drawFrame();

  const stream = canvas.captureStream(opts.fps);

  return {
    stream,
    updateOptions: (patch) => {
      current = { ...current, ...patch };
    },
    setWebcamEnabled: (enabled) => {
      webcamEnabled = enabled;
    },
    destroy: () => {
      destroyed = true;
      window.clearInterval(timer);
      screenVideo.srcObject = null;
      if (webcamVideo) webcamVideo.srcObject = null;
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
