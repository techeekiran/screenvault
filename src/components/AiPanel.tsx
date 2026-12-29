import React, { useState } from 'react';
import {
  Sparkles,
  MessageSquare,
  ListChecks,
  BookOpen,
  Image as ImageIcon,
  Send,
  Loader2,
  CheckCircle2,
  Circle,
  Trash2,
  RefreshCw,
  HelpCircle,
  Gavel,
} from 'lucide-react';
import { AppSettings, Recording } from '../types';
import { formatDuration, mediaUrl } from '../utils/format';

type AiSubTab = 'summary' | 'chapters' | 'chat' | 'visuals';

interface AiPanelProps {
  recording: Recording;
  settings: AppSettings;
  isSummarizing: boolean;
  onGenerateSummary: () => void;
  onAskQuestion: (q: string) => Promise<void>;
  onClearChat: () => void;
  onToggleActionItem: (id: string) => void;
  onSeek: (time: number) => void;
  onExtractKeyframes: () => void;
  onAnalyzeVisuals: () => void;
  isExtractingFrames: boolean;
}

const SUGGESTED_PROMPTS = [
  'Summarize this in 3 bullet points',
  'What are the main action items?',
  'What decisions were made?',
  'List all chapters and key moments',
];

export const AiPanel: React.FC<AiPanelProps> = ({
  recording,
  settings,
  isSummarizing,
  onGenerateSummary,
  onAskQuestion,
  onClearChat,
  onToggleActionItem,
  onSeek,
  onExtractKeyframes,
  onAnalyzeVisuals,
  isExtractingFrames,
}) => {
  const [subTab, setSubTab] = useState<AiSubTab>('summary');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const summary = recording.aiSummary;

  const handleAsk = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || asking) return;
    setQuestion('');
    setAsking(true);
    try {
      await onAskQuestion(trimmed);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Sub-navigation */}
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-canvas-900/60 px-3 py-2">
        <div className="flex items-center gap-1">
          {[
            { id: 'summary' as const, label: 'Notes', icon: Sparkles },
            { id: 'chapters' as const, label: 'Chapters', icon: BookOpen },
            { id: 'chat' as const, label: 'Ask AI', icon: MessageSquare },
            ...(recording.mediaType === 'video' ? [{ id: 'visuals' as const, label: 'Visuals', icon: ImageIcon }] : []),
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  subTab === t.id
                    ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30'
                    : 'text-slate-400 hover:bg-canvas-800 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={onGenerateSummary}
          disabled={isSummarizing}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-50"
          title="Regenerate AI Summary"
        >
          {isSummarizing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
          {summary ? 'Refresh' : 'Generate'}
        </button>
      </div>

      {/* Content */}
      {subTab === 'summary' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!summary ? (
            <div className="flex h-full flex-col items-center justify-center text-center space-y-3 py-10">
              <Sparkles className="h-9 w-9 text-indigo-400/70" />
              <h3 className="text-sm font-semibold text-white">AI Meeting Notes &amp; Super Summary</h3>
              <p className="text-xs text-slate-400 max-w-xs">
                Generate executive summaries, checkable action items, key decisions, open questions, and topical chapters. Works <strong>100% offline</strong> with built-in AI or connect Ollama / OpenAI / Gemini in Settings.
              </p>
              <button onClick={onGenerateSummary} disabled={isSummarizing} className="btn-primary text-xs">
                {isSummarizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Generate AI Summary
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-indigo-500/30 bg-gradient-to-br from-indigo-500/10 to-violet-500/5 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">TL;DR Summary</span>
                  <span className="badge bg-canvas-900/70 text-[10px] text-slate-400 border border-slate-700/70">
                    {summary.provider}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-100">{summary.tldr}</p>
                {summary.topics.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {summary.topics.map((topic) => (
                      <span key={topic} className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                        #{topic}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {summary.keyPoints.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Sparkles className="h-3.5 w-3.5 text-cyan-400" /> Key Highlights
                  </h4>
                  <ul className="space-y-1.5">
                    {summary.keyPoints.map((kp, i) => (
                      <li key={i} className="rounded-lg bg-canvas-900/70 border border-slate-800/80 px-3 py-2 text-xs text-slate-300 leading-relaxed">
                        {kp}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {summary.actionItems.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <ListChecks className="h-3.5 w-3.5 text-emerald-400" /> Action Items ({summary.actionItems.filter((a) => a.completed).length}/{summary.actionItems.length})
                  </h4>
                  <div className="space-y-1.5">
                    {summary.actionItems.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => onToggleActionItem(item.id)}
                        className="flex w-full items-start gap-2.5 rounded-lg border border-slate-800/80 bg-canvas-900/70 px-3 py-2 text-left transition hover:border-emerald-500/30"
                      >
                        {item.completed ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
                        )}
                        <span className={`text-xs leading-relaxed flex-1 ${item.completed ? 'line-through text-slate-500' : 'text-slate-200'}`}>
                          {item.text}
                        </span>
                        {item.timestamp !== undefined && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              onSeek(item.timestamp!);
                            }}
                            className="font-mono text-[10px] text-indigo-400 hover:underline shrink-0"
                          >
                            {formatDuration(item.timestamp)}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {summary.decisions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Gavel className="h-3.5 w-3.5 text-amber-400" /> Decisions Made
                  </h4>
                  <ul className="space-y-1.5">
                    {summary.decisions.map((d, i) => (
                      <li key={i} className="rounded-lg bg-amber-500/5 border border-amber-500/20 px-3 py-2 text-xs text-amber-100">
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {summary.questions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <HelpCircle className="h-3.5 w-3.5 text-pink-400" /> Open Questions
                  </h4>
                  <ul className="space-y-1.5">
                    {summary.questions.map((q, i) => (
                      <li key={i} className="rounded-lg bg-canvas-900/70 border border-slate-800/80 px-3 py-2 text-xs text-slate-300">
                        {q}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {subTab === 'chapters' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {!summary?.chapters?.length ? (
            <div className="flex h-full flex-col items-center justify-center text-center space-y-3 py-10">
              <BookOpen className="h-8 w-8 text-indigo-400/70" />
              <p className="text-xs text-slate-400">Generate AI Summary to automatically break this recording into clickable chapters.</p>
              <button onClick={onGenerateSummary} className="btn-primary text-xs">Generate Chapters</button>
            </div>
          ) : (
            summary.chapters.map((ch, idx) => (
              <button
                key={ch.id}
                onClick={() => onSeek(ch.start)}
                className="w-full rounded-xl border border-slate-800/90 bg-canvas-900/70 p-3 text-left transition hover:border-indigo-500/40 hover:bg-canvas-800/80"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-white">
                    <span className="text-slate-500 mr-1.5">{idx + 1}.</span>
                    {ch.title}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-indigo-300 bg-indigo-500/15 px-1.5 py-0.5 rounded">
                    {formatDuration(ch.start)} – {formatDuration(ch.end)}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{ch.summary}</p>
              </button>
            ))
          )}
        </div>
      )}

      {subTab === 'chat' && (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {(recording.chatHistory || []).length === 0 ? (
              <div className="space-y-4 py-4">
                <div className="text-center space-y-1.5">
                  <MessageSquare className="mx-auto h-8 w-8 text-indigo-400/80" />
                  <h4 className="text-sm font-semibold text-white">Ask the Recording</h4>
                  <p className="text-xs text-slate-400">
                    Chat directly with your transcript and jump straight to cited timestamps. Provider:{' '}
                    <span className="text-indigo-300 font-medium uppercase">{settings.aiProvider}</span>
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {SUGGESTED_PROMPTS.map((p) => (
                    <button
                      key={p}
                      onClick={() => handleAsk(p)}
                      className="rounded-xl border border-slate-800 bg-canvas-900/70 px-3 py-2 text-left text-xs text-slate-300 hover:border-indigo-500/40 hover:text-white transition"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="flex justify-end">
                  <button
                    onClick={onClearChat}
                    className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" /> Clear chat
                  </button>
                </div>
                {recording.chatHistory.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'ml-6 bg-indigo-500/20 border border-indigo-500/30 text-indigo-50'
                        : 'mr-2 bg-canvas-900 border border-slate-800 text-slate-200 whitespace-pre-wrap'
                    }`}
                  >
                    <div>{msg.content}</div>
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {msg.citations.map((c, i) => (
                          <button
                            key={i}
                            onClick={() => onSeek(c.timestamp)}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-300 hover:bg-indigo-500/30"
                          >
                            ▶ {formatDuration(c.timestamp)}
                          </button>
                        ))}
                      </div>
                    )}
                    {msg.provider && (
                      <div className="mt-1.5 text-[10px] text-slate-500">{msg.provider}</div>
                    )}
                  </div>
                ))}
                {asking && (
                  <div className="flex items-center gap-2 rounded-xl bg-canvas-900 border border-slate-800 px-3 py-2 text-xs text-slate-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" /> Thinking...
                  </div>
                )}
              </>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk(question);
            }}
            className="border-t border-slate-800/80 p-3 flex gap-2 bg-canvas-900/70"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything about this recording..."
              className="input-field py-2 text-xs"
            />
            <button type="submit" disabled={asking || !question.trim()} className="btn-primary px-3 py-2">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {subTab === 'visuals' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-white">Visual Frame Analyzer</h4>
              <p className="text-[11px] text-slate-400">Extract keyframes and inspect slides, code, or screens with AI vision.</p>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={onExtractKeyframes}
                disabled={isExtractingFrames}
                className="btn-secondary py-1.5 px-2.5 text-[11px]"
              >
                {isExtractingFrames ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImageIcon className="h-3 w-3" />}
                Extract
              </button>
              {recording.keyframes.length > 0 && (
                <button onClick={onAnalyzeVisuals} className="btn-primary py-1.5 px-2.5 text-[11px]">
                  <Sparkles className="h-3 w-3" /> Analyze
                </button>
              )}
            </div>
          </div>

          {recording.keyframes.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5">
              {recording.keyframes.map((kf) => (
                <button
                  key={kf.id}
                  onClick={() => onSeek(kf.timestamp)}
                  className="group relative overflow-hidden rounded-xl border border-slate-800 bg-black text-left hover:border-indigo-500/50 transition"
                >
                  <img src={mediaUrl(kf.path)} alt="" className="aspect-video w-full object-cover" />
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {formatDuration(kf.timestamp)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
              Click &ldquo;Extract&rdquo; to capture visual keyframes from this video.
            </div>
          )}

          {summary?.visualAnalysis && (
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
              {summary.visualAnalysis}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
