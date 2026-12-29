import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { ActionItem, AiSummary, AppSettings, Chapter, ChatCitation, ChatMessage, Recording } from './types';
import { formatTimestamp } from './exportService';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
  'is', 'was', 'are', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'that', 'this',
  'these', 'those', 'it', 'its', 'they', 'them', 'their', 'we', 'our', 'us', 'you', 'your',
  'i', 'my', 'me', 'he', 'him', 'his', 'she', 'her', 'as', 'if', 'then', 'than', 'so', 'such',
  'not', 'no', 'yes', 'just', 'very', 'too', 'also', 'well', 'now', 'here', 'there', 'when',
  'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some',
  'about', 'into', 'over', 'after', 'before', 'between', 'under', 'again', 'further', 'once',
  'yeah', 'okay', 'ok', 'like', 'know', 'think', 'going', 'really', 'actually', 'basically',
  'right', 'mean', 'thing', 'things', 'kind', 'sort', 'got', 'get', 'make', 'let', 'uh', 'um',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function buildLocalSummary(rec: Recording): AiSummary {
  const segs = rec.transcript || [];
  const fullText = segs.map((s) => s.text).join(' ').trim();

  if (!fullText) {
    return {
      tldr: `No transcript available yet for "${rec.title}". Run transcription first to generate rich AI summaries, chapters, and action items.`,
      overview: `Recording duration is ${formatTimestamp(rec.duration)}. Click "Transcribe" in the Transcript tab using the free built-in Whisper engine.`,
      keyPoints: [],
      actionItems: [],
      decisions: [],
      questions: [],
      chapters: rec.duration > 0 ? [{
        id: `ch-${uuidv4().slice(0, 6)}`,
        title: 'Full Recording',
        start: 0,
        end: rec.duration,
        summary: `${rec.mediaType === 'audio' ? 'Audio' : 'Screen'} recording (${rec.width}x${rec.height || ''}).`,
      }] : [],
      topics: rec.tags || [],
      meetingMinutes: `# ${rec.title}\n\n_Transcribe this recording to populate detailed meeting minutes._`,
      sentiment: 'neutral',
      generatedAt: new Date().toISOString(),
      provider: 'Local Built-in AI (Offline)',
    };
  }

  // Word frequency scoring for extractive summarization
  const freq = new Map<string, number>();
  const allTokens = tokenize(fullText);
  for (const t of allTokens) {
    freq.set(t, (freq.get(t) || 0) + 1);
  }

  const topics = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word]) => word.charAt(0).toUpperCase() + word.slice(1));

  // Score sentences/segments
  const scoredSegs = segs.map((seg, idx) => {
    const tokens = tokenize(seg.text);
    const unique = new Set(tokens);
    let score = 0;
    for (const t of unique) score += (freq.get(t) || 0);
    // Boost sentences with substantive length and early/summary cue words
    const lenFactor = Math.min(1.4, tokens.length / 8);
    const cueBoost = /\b(important|key|main|decide|agreed|goal|plan|launch|issue|solution|summary|conclusion|next step|deadline)\b/i.test(seg.text) ? 1.5 : 1.0;
    return {
      seg,
      idx,
      score: (unique.size ? score / Math.sqrt(unique.size) : 0) * lenFactor * cueBoost,
    };
  });

  const topForSummary = [...scoredSegs]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(6, Math.max(2, Math.ceil(segs.length * 0.25))))
    .sort((a, b) => a.idx - b.idx);

  const tldr = topForSummary.slice(0, 2).map((x) => x.seg.text.trim()).join(' ');
  const overview = topForSummary.map((x) => x.seg.text.trim()).join(' ');
  const keyPoints = topForSummary.map((x) => `[${formatTimestamp(x.seg.start)}] ${x.seg.text.trim()}`);

  // Extract Action Items, Decisions, Questions
  const actionItems: ActionItem[] = [];
  const decisions: string[] = [];
  const questions: string[] = [];

  for (const seg of segs) {
    const text = seg.text.trim();
    if (/\b(will|need to|needs to|have to|should|action item|todo|follow up|send|create|update|review|schedule|fix|build|prepare|share|check)\b/i.test(text) && text.length > 15 && actionItems.length < 10) {
      actionItems.push({
        id: `act-${uuidv4().slice(0, 6)}`,
        text,
        timestamp: seg.start,
        completed: false,
      });
    }
    if (/\b(decided|decision|agreed|approved|confirmed|we'll go with|finalized|concluded|settled)\b/i.test(text) && decisions.length < 8) {
      decisions.push(`${text} (${formatTimestamp(seg.start)})`);
    }
    if (text.includes('?') && questions.length < 8) {
      questions.push(`[${formatTimestamp(seg.start)}] ${text}`);
    }
  }

  // Generate automatic topical chapters
  const totalDur = Math.max(rec.duration || 0, segs[segs.length - 1]?.end || 60);
  const targetChapters = Math.min(8, Math.max(1, totalDur > 900 ? 6 : totalDur > 300 ? 5 : totalDur > 90 ? 4 : 2));
  const chapterLen = totalDur / targetChapters;
  const chapters: Chapter[] = [];

  for (let c = 0; c < targetChapters; c++) {
    const start = Math.round(c * chapterLen);
    const end = Math.round(Math.min(totalDur, (c + 1) * chapterLen));
    const bucket = segs.filter((s) => s.start >= start && s.start < (c === targetChapters - 1 ? totalDur + 1 : end));
    if (!bucket.length) continue;

    const bucketFreq = new Map<string, number>();
    for (const b of bucket) {
      for (const tok of tokenize(b.text)) {
        bucketFreq.set(tok, (bucketFreq.get(tok) || 0) + 1);
      }
    }
    const topWords = Array.from(bucketFreq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));
    const title = topWords.length ? `Discussion: ${topWords.join(', ')}` : `Part ${c + 1}`;
    const summary = bucket.slice(0, 2).map((b) => b.text.trim()).join(' ').slice(0, 220);
    chapters.push({
      id: `ch-${uuidv4().slice(0, 6)}`,
      title,
      start: Math.round(bucket[0].start),
      end: Math.round(bucket[bucket.length - 1].end || end),
      summary,
    });
  }

  // Simple sentiment heuristic
  const posCount = (fullText.match(/\b(great|good|awesome|love|perfect|excellent|happy|success|agreed|easy|fast|win|nice)\b/gi) || []).length;
  const negCount = (fullText.match(/\b(bug|issue|problem|broken|fail|error|urgent|blocked|delay|risk|concern|hard|bad)\b/gi) || []).length;
  const sentiment: AiSummary['sentiment'] =
    negCount > posCount + 2 ? 'urgent' : posCount > negCount + 1 ? 'positive' : negCount > 0 && posCount > 0 ? 'mixed' : 'neutral';

  const meetingMinutes = [
    `# Meeting Notes — ${rec.title}`,
    `**Date:** ${new Date(rec.createdAt).toLocaleDateString()} | **Duration:** ${formatTimestamp(rec.duration)}`,
    '',
    '## TL;DR',
    tldr,
    '',
    keyPoints.length ? `## Key Highlights\n${keyPoints.map((k) => `- ${k}`).join('\n')}` : '',
    actionItems.length ? `\n## Action Items\n${actionItems.map((a) => `- [ ] ${a.text} (${formatTimestamp(a.timestamp || 0)})`).join('\n')}` : '',
    decisions.length ? `\n## Decisions\n${decisions.map((d) => `- ${d}`).join('\n')}` : '',
    questions.length ? `\n## Open Questions\n${questions.map((q) => `- ${q}`).join('\n')}` : '',
    chapters.length ? `\n## Chapters\n${chapters.map((ch) => `- **${formatTimestamp(ch.start)}** — ${ch.title}: ${ch.summary}`).join('\n')}` : '',
  ].filter(Boolean).join('\n');

  return {
    tldr,
    overview,
    keyPoints,
    actionItems,
    decisions,
    questions,
    chapters,
    topics,
    meetingMinutes,
    sentiment,
    generatedAt: new Date().toISOString(),
    provider: 'Local Built-in AI (Offline)',
  };
}

function answerLocally(rec: Recording, question: string): { content: string; citations: ChatCitation[] } {
  const segs = rec.transcript || [];
  const qLower = question.toLowerCase();

  // Smart intent shortcuts
  if (/\b(summar|tl;?dr|overview|main point|about)\b/i.test(qLower) && rec.aiSummary) {
    return {
      content: `**Summary:** ${rec.aiSummary.tldr}\n\n${rec.aiSummary.keyPoints.slice(0, 4).map((p) => `• ${p}`).join('\n')}`,
      citations: rec.transcript.slice(0, 3).map((s) => ({ timestamp: s.start, quote: s.text.slice(0, 120) })),
    };
  }
  if (/\b(action|todo|task|next step|follow up)\b/i.test(qLower) && rec.aiSummary?.actionItems.length) {
    return {
      content: `Here are the **${rec.aiSummary.actionItems.length} action items** found in this recording:\n\n${rec.aiSummary.actionItems.map((a) => `• ${a.completed ? '✓' : '☐'} ${a.text}${a.timestamp !== undefined ? ` (${formatTimestamp(a.timestamp)})` : ''}`).join('\n')}`,
      citations: rec.aiSummary.actionItems.slice(0, 4).filter((a) => a.timestamp !== undefined).map((a) => ({
        timestamp: a.timestamp!,
        quote: a.text.slice(0, 120),
      })),
    };
  }
  if (/\b(decision|agreed|conclude|decided)\b/i.test(qLower) && rec.aiSummary?.decisions.length) {
    return {
      content: `**Key Decisions:**\n\n${rec.aiSummary.decisions.map((d) => `• ${d}`).join('\n')}`,
      citations: [],
    };
  }
  if (/\b(chapter|section|topic|timeline|outline)\b/i.test(qLower) && rec.aiSummary?.chapters.length) {
    return {
      content: `**Recording Chapters:**\n\n${rec.aiSummary.chapters.map((c) => `• **${formatTimestamp(c.start)}** — ${c.title}: ${c.summary}`).join('\n')}`,
      citations: rec.aiSummary.chapters.slice(0, 4).map((c) => ({ timestamp: c.start, quote: c.title })),
    };
  }

  if (!segs.length) {
    return {
      content: 'This recording has not been transcribed yet. Run local Whisper transcription in the **Transcript** tab so I can search and answer questions accurately.',
      citations: [],
    };
  }

  // Grounded keyword overlap RAG search across transcript segments
  const qTokens = tokenize(question);
  const scored = segs.map((seg) => {
    const sTokens = new Set(tokenize(seg.text));
    let overlap = 0;
    for (const qt of qTokens) {
      if (sTokens.has(qt)) overlap += 2;
      else if (seg.text.toLowerCase().includes(qt)) overlap += 1;
    }
    return { seg, overlap };
  }).filter((x) => x.overlap > 0).sort((a, b) => b.overlap - a.overlap).slice(0, 4);

  if (!scored.length) {
    return {
      content: `I couldn't find direct mentions of "${question}" in the transcript. Try asking about one of the detected topics: **${(rec.aiSummary?.topics || []).slice(0, 5).join(', ') || 'summary, action items, chapters'}**.`,
      citations: [],
    };
  }

  const lines = scored.map(({ seg }) => `• **[${formatTimestamp(seg.start)}]** ${rec.speakers?.[seg.speaker] || seg.speaker}: "${seg.text.trim()}"`);
  return {
    content: `Based on the transcript, here are the most relevant moments:\n\n${lines.join('\n\n')}`,
    citations: scored.map(({ seg }) => ({ timestamp: seg.start, quote: seg.text.slice(0, 120) })),
  };
}

async function callLlmText(
  systemPrompt: string,
  userPrompt: string,
  settings: AppSettings,
  imageBase64List?: string[]
): Promise<{ text: string; providerLabel: string }> {
  if (settings.aiProvider === 'ollama') {
    const url = `${(settings.ollamaUrl || 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/chat`;
    const userMsg: any = { role: 'user', content: userPrompt };
    if (imageBase64List?.length) userMsg.images = imageBase64List;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: settings.ollamaModel || 'llama3.2',
        stream: false,
        messages: [{ role: 'system', content: systemPrompt }, userMsg],
      }),
    });
    if (!res.ok) throw new Error(`Ollama error (${res.status}): Make sure Ollama is running locally.`);
    const data = await res.json() as any;
    return { text: data.message?.content || '', providerLabel: `Ollama (${settings.ollamaModel})` };
  }

  if (settings.aiProvider === 'gemini') {
    if (!settings.aiApiKey) throw new Error('Gemini API key is missing in Settings.');
    const model = settings.aiModel || 'gemini-2.0-flash';
    const parts: any[] = [{ text: `${systemPrompt}\n\n${userPrompt}` }];
    if (imageBase64List?.length) {
      for (const b64 of imageBase64List.slice(0, 6)) {
        parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } });
      }
    }
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${settings.aiApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }] }),
      }
    );
    if (!res.ok) throw new Error(`Gemini API error (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const data = await res.json() as any;
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return { text, providerLabel: `Gemini (${model})` };
  }

  // OpenAI / Groq / Custom OpenAI-compatible
  if (!settings.aiApiKey) throw new Error(`${settings.aiProvider} API key is missing in Settings.`);
  let baseUrl = settings.aiBaseUrl || 'https://api.openai.com/v1';
  let model = settings.aiModel || 'gpt-4o-mini';
  if (settings.aiProvider === 'groq') {
    baseUrl = 'https://api.groq.com/openai/v1';
    model = settings.aiModel || 'llama-3.3-70b-versatile';
  }

  const content: any = imageBase64List?.length
    ? [
        { type: 'text', text: userPrompt },
        ...imageBase64List.slice(0, 6).map((b64) => ({
          type: 'image_url',
          image_url: { url: `data:image/jpeg;base64,${b64}` },
        })),
      ]
    : userPrompt;

  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.aiApiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content },
      ],
      temperature: 0.3,
    }),
  });
  if (!res.ok) throw new Error(`LLM API error (${res.status}): ${(await res.text()).slice(0, 250)}`);
  const data = await res.json() as any;
  return { text: data.choices?.[0]?.message?.content || '', providerLabel: `${settings.aiProvider} (${model})` };
}

export async function generateAiSummary(rec: Recording, settings: AppSettings): Promise<AiSummary> {
  if (settings.aiProvider === 'local' || !rec.transcript.length) {
    return buildLocalSummary(rec);
  }

  const transcriptText = rec.transcript
    .map((s) => `[${formatTimestamp(s.start)}] ${rec.speakers?.[s.speaker] || s.speaker}: ${s.text}`)
    .join('\n')
    .slice(0, 48000);

  const systemPrompt =
    'You are ScreenVault AI Meeting Assistant. Analyze the recording transcript and return STRICT JSON matching this schema with no markdown fences:\n' +
    '{"tldr":"string","overview":"string","keyPoints":["string"],"actionItems":[{"text":"string","timestamp":0}],"decisions":["string"],"questions":["string"],"chapters":[{"title":"string","start":0,"end":60,"summary":"string"}],"topics":["string"],"sentiment":"positive|neutral|mixed|urgent","meetingMinutes":"markdown string"}';

  const userPrompt = `Title: ${rec.title}\nDuration: ${Math.round(rec.duration)} seconds\n\nTranscript:\n${transcriptText}`;

  try {
    const { text, providerLabel } = await callLlmText(systemPrompt, userPrompt, settings);
    const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    const jsonStr = startIdx >= 0 && endIdx > startIdx ? cleaned.slice(startIdx, endIdx + 1) : cleaned;
    const parsed = JSON.parse(jsonStr);

    return {
      tldr: parsed.tldr || 'Summary generated.',
      overview: parsed.overview || parsed.tldr || '',
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
      actionItems: Array.isArray(parsed.actionItems)
        ? parsed.actionItems.map((a: any) => ({
            id: `act-${uuidv4().slice(0, 6)}`,
            text: typeof a === 'string' ? a : String(a.text || ''),
            timestamp: typeof a?.timestamp === 'number' ? a.timestamp : undefined,
            completed: false,
          }))
        : [],
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      chapters: Array.isArray(parsed.chapters)
        ? parsed.chapters.map((c: any) => ({
            id: `ch-${uuidv4().slice(0, 6)}`,
            title: String(c.title || 'Chapter'),
            start: Number(c.start) || 0,
            end: Number(c.end) || 0,
            summary: String(c.summary || ''),
          }))
        : [],
      topics: Array.isArray(parsed.topics) ? parsed.topics : [],
      meetingMinutes: parsed.meetingMinutes || parsed.overview || '',
      sentiment: ['positive', 'neutral', 'mixed', 'urgent'].includes(parsed.sentiment) ? parsed.sentiment : 'neutral',
      generatedAt: new Date().toISOString(),
      provider: providerLabel,
    };
  } catch (err) {
    console.warn('External AI summary failed, falling back to local offline AI:', err);
    const fallback = buildLocalSummary(rec);
    fallback.provider = `Local Offline Fallback (${(err as Error).message.slice(0, 60)})`;
    return fallback;
  }
}

export async function askRecording(
  rec: Recording,
  question: string,
  history: ChatMessage[],
  settings: AppSettings
): Promise<ChatMessage> {
  if (settings.aiProvider === 'local') {
    const { content, citations } = answerLocally(rec, question);
    return {
      id: `msg-${uuidv4().slice(0, 8)}`,
      role: 'assistant',
      content,
      citations,
      createdAt: new Date().toISOString(),
      provider: 'Local Built-in AI',
    };
  }

  const transcriptSnippet = rec.transcript
    .map((s) => `[${formatTimestamp(s.start)}] ${rec.speakers?.[s.speaker] || s.speaker}: ${s.text}`)
    .join('\n')
    .slice(0, 36000);

  const systemPrompt =
    'You are "Ask the Recording", an AI assistant grounded strictly in the provided screen recording transcript and summary. ' +
    'Cite exact timestamps in [MM:SS] format when referencing moments. Be concise, accurate, and helpful.';

  const prior = history.slice(-6).map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n');
  const userPrompt = `Recording: ${rec.title}\n${rec.aiSummary?.tldr ? `Summary: ${rec.aiSummary.tldr}\n` : ''}\nTranscript:\n${transcriptSnippet}\n\n${prior ? `Previous chat:\n${prior}\n\n` : ''}Question: ${question}`;

  try {
    const { text, providerLabel } = await callLlmText(systemPrompt, userPrompt, settings);
    // Extract [MM:SS] citations automatically
    const citations: ChatCitation[] = [];
    const regex = /\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null && citations.length < 5) {
      const ts = m[3]
        ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
        : Number(m[1]) * 60 + Number(m[2]);
      citations.push({ timestamp: ts, quote: `Jump to ${m[0]}` });
    }

    return {
      id: `msg-${uuidv4().slice(0, 8)}`,
      role: 'assistant',
      content: text,
      citations,
      createdAt: new Date().toISOString(),
      provider: providerLabel,
    };
  } catch {
    const { content, citations } = answerLocally(rec, question);
    return {
      id: `msg-${uuidv4().slice(0, 8)}`,
      role: 'assistant',
      content,
      citations,
      createdAt: new Date().toISOString(),
      provider: 'Local Offline Fallback',
    };
  }
}

export async function analyzeVisualFrames(rec: Recording, settings: AppSettings): Promise<string> {
  const frames = (rec.keyframes || []).filter((kf) => fs.existsSync(kf.path));
  if (!frames.length) {
    return 'No keyframes extracted yet. Click "Extract Frames" to capture visual snapshots across the video timeline.';
  }

  if (settings.aiProvider === 'local') {
    const timeline = frames.map((kf, i) => `• Frame ${i + 1} (${formatTimestamp(kf.timestamp)})`).join('\n');
    return `Captured **${frames.length} visual keyframes** from this ${rec.width}x${rec.height} (${rec.fps || 30} fps) recording.\n\n${timeline}\n\n*Tip: Configure Ollama (e.g., \`llava\`), Gemini, or OpenAI Vision in Settings to automatically describe on-screen slides, code, UI elements, and charts across these frames.*`;
  }

  try {
    const b64List = frames.slice(0, 6).map((f) => fs.readFileSync(f.path).toString('base64'));
    const timestamps = frames.slice(0, 6).map((f) => formatTimestamp(f.timestamp)).join(', ');
    const { text, providerLabel } = await callLlmText(
      'You are ScreenVault Visual Video Analyzer. Describe what is shown on screen across these chronologically ordered video frames (slides, apps, text, charts, actions, key visual transitions).',
      `Analyze these ${b64List.length} keyframes captured at timestamps: ${timestamps} from recording "${rec.title}". Provide a structured timeline overview.`,
      settings,
      b64List
    );
    return `${text}\n\n*Analyzed via ${providerLabel}*`;
  } catch (err) {
    return `Visual frame analysis fallback: ${(err as Error).message}. Extracted ${frames.length} frames successfully for manual review.`;
  }
}
