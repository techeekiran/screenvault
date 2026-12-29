import React, { useEffect, useState } from 'react';
import { X, Download, Share2, Copy, Check, Film, FileText, Globe, Loader2, ExternalLink } from 'lucide-react';
import { Recording } from '../types';

interface ExportShareModalProps {
  recording: Recording;
  onClose: () => void;
  onRecordingUpdated: (rec: Recording) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const ExportShareModal: React.FC<ExportShareModalProps> = ({
  recording,
  onClose,
  onRecordingUpdated,
  onNotify,
}) => {
  const [tab, setTab] = useState<'share' | 'media' | 'docs'>('share');
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [mediaFormat, setMediaFormat] = useState<'mp4' | 'webm' | 'mp3' | 'wav' | 'gif'>('mp4');
  const [quality, setQuality] = useState<'high' | 'medium' | 'compact'>('high');
  const [maxHeight, setMaxHeight] = useState<number>(0);
  const [burnSubtitles, setBurnSubtitles] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  useEffect(() => {
    if (recording.shareEnabled) {
      window.screenvault.getShareUrl(recording.id).then((res) => {
        if (res) {
          setShareUrl(res.url);
          setLocalUrl(res.localUrl);
        }
      });
    }
  }, [recording.id, recording.shareEnabled]);

  const handleToggleShare = async (enable: boolean) => {
    try {
      const res = await window.screenvault.toggleShare(recording.id, enable);
      if (res.recording) onRecordingUpdated(res.recording);
      setShareUrl(res.url);
      setLocalUrl(res.localUrl);
      onNotify(enable ? 'Local share link enabled!' : 'Sharing disabled');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExportMedia = async () => {
    setExporting(mediaFormat);
    try {
      const out = await window.screenvault.exportMedia(recording.id, {
        format: mediaFormat,
        quality,
        maxHeight: maxHeight > 0 ? maxHeight : undefined,
        burnSubtitles,
      });
      if (out) onNotify(`Saved ${mediaFormat.toUpperCase()} export!`, 'success');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setExporting(null);
    }
  };

  const handleExportDoc = async (fmt: 'txt' | 'srt' | 'vtt' | 'md' | 'json' | 'docx' | 'pdf' | 'html') => {
    setExporting(fmt);
    try {
      const out = await window.screenvault.exportDocument(recording.id, fmt);
      if (out) onNotify(`Exported ${fmt.toUpperCase()} file!`, 'success');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700/80 bg-canvas-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-bold text-white">Export &amp; Share</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-canvas-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 border-b border-slate-800 bg-canvas-950/60 p-1.5 gap-1">
          {[
            { id: 'share' as const, label: 'Instant Share', icon: Share2 },
            { id: 'media' as const, label: 'Video / Audio', icon: Film },
            { id: 'docs' as const, label: 'Transcript & Notes', icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  tab === t.id ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="p-5 space-y-4">
          {tab === 'share' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-canvas-850 p-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Globe className="h-4 w-4 text-emerald-400" />
                    Local Network Share Link
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Instantly host an interactive player with synced clickable transcript &amp; AI summary for anyone on your Wi-Fi / LAN — zero cloud upload!
                  </p>
                </div>
                <button
                  onClick={() => handleToggleShare(!recording.shareEnabled)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    recording.shareEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${
                      recording.shareEnabled ? 'left-5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              {recording.shareEnabled && shareUrl && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input readOnly value={shareUrl} className="input-field py-2 text-xs font-mono" />
                    <button onClick={() => handleCopy(shareUrl)} className="btn-primary py-2 px-3 text-xs shrink-0">
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy
                    </button>
                  </div>
                  {localUrl && (
                    <button
                      onClick={() => window.screenvault.openExternal(localUrl)}
                      className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Preview share page in browser
                    </button>
                  )}
                </div>
              )}

              <div className="border-t border-slate-800 pt-4">
                <div className="text-xs font-semibold text-slate-300 mb-2">Or export a standalone HTML player</div>
                <button
                  onClick={() => handleExportDoc('html')}
                  disabled={exporting !== null}
                  className="btn-secondary w-full py-2.5 text-xs"
                >
                  {exporting === 'html' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Export Interactive Web Player (.html)
                </button>
              </div>
            </div>
          )}

          {tab === 'media' && (
            <div className="space-y-4">
              <div className="grid grid-cols-5 gap-2">
                {(['mp4', 'webm', 'mp3', 'wav', 'gif'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    onClick={() => setMediaFormat(fmt)}
                    className={`rounded-xl border py-2.5 text-xs font-bold uppercase transition ${
                      mediaFormat === fmt
                        ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                        : 'border-slate-800 bg-canvas-850 text-slate-400 hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-slate-400">Compression Quality</label>
                  <select value={quality} onChange={(e) => setQuality(e.target.value as any)} className="input-field py-2 text-xs">
                    <option value="high">High (Best clarity)</option>
                    <option value="medium">Balanced</option>
                    <option value="compact">Compact (Smallest file)</option>
                  </select>
                </div>
                {mediaFormat !== 'mp3' && mediaFormat !== 'wav' && (
                  <div className="space-y-1">
                    <label className="text-xs text-slate-400">Resolution</label>
                    <select value={maxHeight} onChange={(e) => setMaxHeight(Number(e.target.value))} className="input-field py-2 text-xs">
                      <option value={0}>Original (Up to 4K)</option>
                      <option value={1080}>1080p Full HD</option>
                      <option value={720}>720p HD</option>
                      <option value={480}>480p SD</option>
                    </select>
                  </div>
                )}
              </div>

              {recording.transcript.length > 0 && (mediaFormat === 'mp4' || mediaFormat === 'webm') && (
                <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-canvas-850 px-3.5 py-2.5 cursor-pointer">
                  <span className="text-xs text-slate-200">Burn captions / subtitles into video</span>
                  <input
                    type="checkbox"
                    checked={burnSubtitles}
                    onChange={(e) => setBurnSubtitles(e.target.checked)}
                    className="accent-indigo-500 h-4 w-4"
                  />
                </label>
              )}

              <p className="text-[11px] text-emerald-400">
                ✓ Zero watermarks · Powered by bundled cross-platform FFmpeg
              </p>

              <button onClick={handleExportMedia} disabled={exporting !== null} className="btn-primary w-full py-2.5">
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                Export as {mediaFormat.toUpperCase()}
              </button>
            </div>
          )}

          {tab === 'docs' && (
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'pdf' as const, name: 'PDF Report', desc: 'Summary + notes + transcript' },
                { id: 'docx' as const, name: 'Word (.docx)', desc: 'Editable Microsoft Word doc' },
                { id: 'srt' as const, name: 'SubRip (.srt)', desc: 'YouTube / Premiere subtitles' },
                { id: 'vtt' as const, name: 'WebVTT (.vtt)', desc: 'HTML5 & Zoom captions' },
                { id: 'txt' as const, name: 'Plain Text (.txt)', desc: 'Clean timestamped text' },
                { id: 'md' as const, name: 'Markdown (.md)', desc: 'Notion / Obsidian ready' },
                { id: 'json' as const, name: 'JSON Data (.json)', desc: 'Structured full export' },
                { id: 'html' as const, name: 'Web Player (.html)', desc: 'Interactive synced viewer' },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleExportDoc(item.id)}
                  disabled={exporting !== null}
                  className="flex items-start justify-between rounded-xl border border-slate-800 bg-canvas-850 p-3 text-left transition hover:border-indigo-500/50 hover:bg-canvas-800"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{item.name}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{item.desc}</div>
                  </div>
                  {exporting === item.id ? (
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-400 shrink-0" />
                  ) : (
                    <Download className="h-4 w-4 text-slate-500 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
