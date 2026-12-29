import fs from 'fs';
import path from 'path';
import { BrowserWindow } from 'electron';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
} from 'docx';
import { Recording } from './types';

export function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSrtTime(seconds: number): string {
  const totalMs = Math.max(0, Math.round((seconds || 0) * 1000));
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(',', '.');
}

function getSpeakerName(rec: Recording, speakerKey: string): string {
  return rec.speakers?.[speakerKey] || speakerKey || 'Speaker 1';
}

export function generateSrt(rec: Recording): string {
  return (rec.transcript || [])
    .map((seg, i) => {
      const end = seg.end > seg.start ? seg.end : seg.start + 2;
      return `${i + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(end)}\n${seg.text.trim()}`;
    })
    .join('\n\n');
}

export function generateVtt(rec: Recording): string {
  const body = (rec.transcript || [])
    .map((seg) => {
      const end = seg.end > seg.start ? seg.end : seg.start + 2;
      return `${formatVttTime(seg.start)} --> ${formatVttTime(end)}\n<v ${getSpeakerName(rec, seg.speaker)}>${seg.text.trim()}</v>`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}`;
}

export function generateTxt(rec: Recording, includeTimestamps = true, includeSpeakers = true): string {
  const lines: string[] = [
    rec.title,
    `Date: ${new Date(rec.createdAt).toLocaleString()}`,
    `Duration: ${formatTimestamp(rec.duration)}`,
    '='.repeat(60),
    '',
  ];
  for (const seg of rec.transcript || []) {
    const prefixParts: string[] = [];
    if (includeTimestamps) prefixParts.push(`[${formatTimestamp(seg.start)}]`);
    if (includeSpeakers) prefixParts.push(`${getSpeakerName(rec, seg.speaker)}:`);
    lines.push(`${prefixParts.join(' ')} ${seg.text.trim()}`.trim());
  }
  return lines.join('\n');
}

export function generateMarkdown(rec: Recording): string {
  const lines: string[] = [
    `# ${rec.title}`,
    '',
    `- **Recorded:** ${new Date(rec.createdAt).toLocaleString()}`,
    `- **Duration:** ${formatTimestamp(rec.duration)}`,
    `- **Language:** ${rec.language || 'auto'}`,
    rec.tags.length ? `- **Tags:** ${rec.tags.join(', ')}` : '',
    '',
  ].filter((l) => l !== '');

  if (rec.aiSummary) {
    const s = rec.aiSummary;
    lines.push('## Executive Summary', '', s.tldr, '');
    if (s.overview && s.overview !== s.tldr) {
      lines.push('## Detailed Overview', '', s.overview, '');
    }
    if (s.keyPoints.length) {
      lines.push('## Key Points', '', ...s.keyPoints.map((k) => `- ${k}`), '');
    }
    if (s.actionItems.length) {
      lines.push(
        '## Action Items',
        '',
        ...s.actionItems.map((a) => `- [${a.completed ? 'x' : ' '}] ${a.text}${a.timestamp !== undefined ? ` *(at ${formatTimestamp(a.timestamp)})*` : ''}`),
        ''
      );
    }
    if (s.decisions.length) {
      lines.push('## Decisions', '', ...s.decisions.map((d) => `- ${d}`), '');
    }
    if (s.chapters.length) {
      lines.push(
        '## Chapters',
        '',
        ...s.chapters.map((c) => `### ${formatTimestamp(c.start)} — ${c.title}\n${c.summary}\n`),
        ''
      );
    }
  }

  if (rec.notes) {
    lines.push('## Personal Notes', '', rec.notes, '');
  }

  if (rec.transcript.length) {
    lines.push('## Full Transcript', '');
    for (const seg of rec.transcript) {
      lines.push(`**[${formatTimestamp(seg.start)}] ${getSpeakerName(rec, seg.speaker)}:** ${seg.text.trim()}  `);
    }
  }

  return lines.join('\n');
}

export function generateJson(rec: Recording): string {
  return JSON.stringify(
    {
      title: rec.title,
      description: rec.description,
      createdAt: rec.createdAt,
      duration: rec.duration,
      language: rec.language,
      tags: rec.tags,
      aiSummary: rec.aiSummary,
      notes: rec.notes,
      bookmarks: rec.bookmarks,
      speakers: rec.speakers,
      transcript: rec.transcript,
    },
    null,
    2
  );
}

export async function generateDocxFile(rec: Recording, outputPath: string): Promise<string> {
  const children: Paragraph[] = [
    new Paragraph({
      text: rec.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({ text: `Recorded: ${new Date(rec.createdAt).toLocaleString()}   |   `, color: '64748B', size: 20 }),
        new TextRun({ text: `Duration: ${formatTimestamp(rec.duration)}   |   `, color: '64748B', size: 20 }),
        new TextRun({ text: `Exported by ScreenVault`, color: '6366F1', size: 20, bold: true }),
      ],
      border: { bottom: { color: 'E2E8F0', space: 8, style: BorderStyle.SINGLE, size: 6 } },
      spacing: { after: 280 },
    }),
  ];

  if (rec.aiSummary) {
    const s = rec.aiSummary;
    children.push(new Paragraph({ text: 'AI Summary', heading: HeadingLevel.HEADING_1, spacing: { before: 160, after: 100 } }));
    children.push(new Paragraph({ children: [new TextRun({ text: s.tldr, bold: true })], spacing: { after: 120 } }));
    if (s.overview && s.overview !== s.tldr) {
      children.push(new Paragraph({ text: s.overview, spacing: { after: 160 } }));
    }

    if (s.keyPoints.length) {
      children.push(new Paragraph({ text: 'Key Takeaways', heading: HeadingLevel.HEADING_2, spacing: { before: 120, after: 80 } }));
      for (const p of s.keyPoints) {
        children.push(new Paragraph({ text: p, bullet: { level: 0 }, spacing: { after: 60 } }));
      }
    }

    if (s.actionItems.length) {
      children.push(new Paragraph({ text: 'Action Items', heading: HeadingLevel.HEADING_2, spacing: { before: 160, after: 80 } }));
      for (const a of s.actionItems) {
        children.push(
          new Paragraph({
            text: `${a.completed ? '☑' : '☐'} ${a.text}${a.timestamp !== undefined ? ` (${formatTimestamp(a.timestamp)})` : ''}`,
            spacing: { after: 60 },
          })
        );
      }
    }

    if (s.decisions.length) {
      children.push(new Paragraph({ text: 'Decisions Made', heading: HeadingLevel.HEADING_2, spacing: { before: 160, after: 80 } }));
      for (const d of s.decisions) {
        children.push(new Paragraph({ text: d, bullet: { level: 0 }, spacing: { after: 60 } }));
      }
    }

    if (s.chapters.length) {
      children.push(new Paragraph({ text: 'Chapters', heading: HeadingLevel.HEADING_2, spacing: { before: 160, after: 80 } }));
      for (const c of s.chapters) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({ text: `[${formatTimestamp(c.start)} - ${formatTimestamp(c.end)}] `, color: '6366F1', bold: true }),
              new TextRun({ text: c.title, bold: true }),
            ],
            spacing: { after: 40 },
          })
        );
        if (c.summary) {
          children.push(new Paragraph({ text: c.summary, spacing: { after: 100 } }));
        }
      }
    }
  }

  if (rec.transcript.length) {
    children.push(new Paragraph({ text: 'Transcript', heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 120 } }));
    for (const seg of rec.transcript) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: `[${formatTimestamp(seg.start)}] `, color: '6366F1', size: 19, bold: true }),
            new TextRun({ text: `${getSpeakerName(rec, seg.speaker)}: `, color: '0F172A', size: 20, bold: true }),
            new TextRun({ text: seg.text.trim(), color: '334155', size: 20 }),
          ],
          spacing: { after: 90 },
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: 'Generated locally with ScreenVault — Free & Unlimited', color: '94A3B8', size: 18 })],
      spacing: { before: 400 },
    })
  );

  const doc = new Document({ sections: [{ properties: {}, children }] });
  const buffer = await Packer.toBuffer(doc);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, buffer);
  return outputPath;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function generatePdfFile(rec: Recording, outputPath: string): Promise<string> {
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 36px 42px; line-height: 1.55; }
  h1 { font-size: 26px; margin: 0 0 6px; color: #0f172a; }
  .meta { color: #64748b; font-size: 12px; margin-bottom: 24px; padding-bottom: 12px; border-bottom: 2px solid #e2e8f0; }
  h2 { font-size: 16px; color: #4f46e5; margin: 22px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
  .tldr { background: #eef2ff; border-left: 4px solid #6366f1; padding: 12px 16px; border-radius: 6px; font-weight: 500; margin-bottom: 12px; }
  ul { padding-left: 20px; margin: 6px 0 12px; }
  li { margin-bottom: 5px; font-size: 13px; }
  .chapter { margin-bottom: 10px; padding: 8px 12px; background: #f8fafc; border-radius: 6px; }
  .chapter-title { font-weight: 600; font-size: 13px; }
  .time { color: #6366f1; font-family: monospace; font-size: 12px; font-weight: 600; }
  .seg { margin-bottom: 8px; font-size: 13px; }
  .speaker { font-weight: 600; color: #1e293b; }
  .footer { margin-top: 32px; text-align: center; font-size: 11px; color: #94a3b8; }
</style>
</head>
<body>
  <h1>${escapeHtml(rec.title)}</h1>
  <div class="meta">Recorded: ${escapeHtml(new Date(rec.createdAt).toLocaleString())} &nbsp;|&nbsp; Duration: ${formatTimestamp(rec.duration)} &nbsp;|&nbsp; Language: ${escapeHtml(rec.language || 'auto')}</div>
  ${rec.aiSummary ? `
    <h2>AI Summary</h2>
    <div class="tldr">${escapeHtml(rec.aiSummary.tldr)}</div>
    <p style="font-size:13px">${escapeHtml(rec.aiSummary.overview)}</p>
    ${rec.aiSummary.keyPoints.length ? `<h2>Key Points</h2><ul>${rec.aiSummary.keyPoints.map((k) => `<li>${escapeHtml(k)}</li>`).join('')}</ul>` : ''}
    ${rec.aiSummary.actionItems.length ? `<h2>Action Items</h2><ul>${rec.aiSummary.actionItems.map((a) => `<li>${a.completed ? '☑' : '☐'} ${escapeHtml(a.text)}</li>`).join('')}</ul>` : ''}
    ${rec.aiSummary.decisions.length ? `<h2>Decisions</h2><ul>${rec.aiSummary.decisions.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>` : ''}
    ${rec.aiSummary.chapters.length ? `<h2>Chapters</h2>${rec.aiSummary.chapters.map((c) => `<div class="chapter"><div class="chapter-title"><span class="time">[${formatTimestamp(c.start)} - ${formatTimestamp(c.end)}]</span> ${escapeHtml(c.title)}</div><div style="font-size:12px;color:#475569">${escapeHtml(c.summary)}</div></div>`).join('')}` : ''}
  ` : ''}
  ${rec.transcript.length ? `<h2>Transcript</h2>${rec.transcript.map((s) => `<div class="seg"><span class="time">[${formatTimestamp(s.start)}]</span> <span class="speaker">${escapeHtml(getSpeakerName(rec, s.speaker))}:</span> ${escapeHtml(s.text)}</div>`).join('')}` : ''}
  <div class="footer">Generated locally by ScreenVault — Free, Private, Unlimited</div>
</body>
</html>`;

  const win = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pdfBuffer = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
    });
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, pdfBuffer);
    return outputPath;
  } finally {
    win.destroy();
  }
}

export function generateInteractiveHtml(rec: Recording, mediaSrc?: string): string {
  const safeMediaSrc = mediaSrc || `file:///${rec.mediaPath.replace(/\\/g, '/')}`;
  const isAudio = rec.mediaType === 'audio';
  const payload = JSON.stringify({
    title: rec.title,
    duration: rec.duration,
    transcript: rec.transcript,
    speakers: rec.speakers,
    summary: rec.aiSummary,
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(rec.title)} — ScreenVault</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #07090f; color: #f1f5f9; }
  header { padding: 16px 24px; border-bottom: 1px solid #1e293b; display: flex; justify-content: space-between; align-items: center; background: #0c101a; }
  header h1 { margin: 0; font-size: 18px; }
  .badge { font-size: 11px; background: rgba(99,102,241,0.2); color: #a5b4fc; padding: 4px 10px; border-radius: 999px; font-weight: 600; }
  .layout { display: grid; grid-template-columns: 1.4fr 1fr; height: calc(100vh - 61px); }
  @media (max-width: 900px) { .layout { grid-template-columns: 1fr; height: auto; } }
  .left { padding: 20px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto; }
  video, audio { width: 100%; border-radius: 12px; background: #000; max-height: 62vh; }
  .card { background: #111726; border: 1px solid #1e293b; border-radius: 12px; padding: 16px; }
  .right { border-left: 1px solid #1e293b; display: flex; flex-direction: column; overflow: hidden; background: #0c101a; }
  .search { padding: 12px; border-bottom: 1px solid #1e293b; }
  .search input { width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid #334155; background: #161e31; color: #fff; font-size: 13px; }
  .list { overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
  .seg { padding: 10px 12px; border-radius: 8px; cursor: pointer; border: 1px solid transparent; transition: all 0.15s; }
  .seg:hover { background: #161e31; }
  .seg.active { background: rgba(99,102,241,0.18); border-color: rgba(99,102,241,0.45); }
  .ts { color: #818cf8; font-family: monospace; font-size: 12px; font-weight: 600; margin-right: 6px; }
  .spk { font-weight: 600; font-size: 12px; color: #e2e8f0; }
  .txt { margin-top: 4px; font-size: 13px; color: #cbd5e1; line-height: 1.5; }
  .chap { display: inline-block; margin: 4px 6px 4px 0; padding: 6px 10px; border-radius: 8px; background: #1c263e; cursor: pointer; font-size: 12px; color: #c7d2fe; border: 1px solid #25324f; }
  .chap:hover { background: #25324f; }
  ul { margin: 8px 0 0; padding-left: 18px; color: #cbd5e1; font-size: 13px; line-height: 1.6; }
</style>
</head>
<body>
  <header>
    <div>
      <h1>${escapeHtml(rec.title)}</h1>
      <div style="font-size:12px;color:#94a3b8;margin-top:2px">${escapeHtml(new Date(rec.createdAt).toLocaleString())} · ${formatTimestamp(rec.duration)}</div>
    </div>
    <span class="badge">Shared via ScreenVault</span>
  </header>
  <div class="layout">
    <div class="left">
      ${isAudio ? `<audio id="player" controls src="${escapeHtml(safeMediaSrc)}"></audio>` : `<video id="player" controls src="${escapeHtml(safeMediaSrc)}"></video>`}
      ${rec.aiSummary ? `
        <div class="card">
          <h3 style="margin:0 0 8px;font-size:14px;color:#a5b4fc">AI Summary</h3>
          <p style="margin:0;font-size:14px;line-height:1.6;color:#e2e8f0">${escapeHtml(rec.aiSummary.tldr)}</p>
          ${rec.aiSummary.keyPoints.length ? `<ul>${rec.aiSummary.keyPoints.map((k) => `<li>${escapeHtml(k)}</li>`).join('')}</ul>` : ''}
          ${rec.aiSummary.chapters.length ? `<div style="margin-top:12px">${rec.aiSummary.chapters.map((c) => `<button class="chap" onclick="seek(${c.start})">${formatTimestamp(c.start)} · ${escapeHtml(c.title)}</button>`).join('')}</div>` : ''}
        </div>
      ` : ''}
    </div>
    <div class="right">
      <div class="search"><input id="q" placeholder="Search transcript..." oninput="render()" /></div>
      <div id="list" class="list"></div>
    </div>
  </div>
  <script>
    const data = ${payload};
    const player = document.getElementById('player');
    function fmt(s) {
      s = Math.max(0, Math.floor(s || 0));
      const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
      return h ? [h,m,sec].map(x => String(x).padStart(2,'0')).join(':') : [m,sec].map(x => String(x).padStart(2,'0')).join(':');
    }
    function seek(t) { player.currentTime = t; player.play(); }
    function render() {
      const q = document.getElementById('q').value.toLowerCase();
      const list = document.getElementById('list');
      const items = (data.transcript || []).filter(s => !q || s.text.toLowerCase().includes(q));
      list.innerHTML = items.length ? items.map(s =>
        '<div class="seg" data-start="'+s.start+'" data-end="'+s.end+'" onclick="seek('+s.start+')">' +
        '<div><span class="ts">['+fmt(s.start)+']</span><span class="spk">'+(data.speakers[s.speaker] || s.speaker || 'Speaker 1')+'</span></div>' +
        '<div class="txt">'+s.text.replace(/</g,'&lt;')+'</div></div>'
      ).join('') : '<div style="padding:20px;color:#64748b;text-align:center;font-size:13px">No matching transcript lines</div>';
    }
    player.addEventListener('timeupdate', () => {
      const t = player.currentTime;
      document.querySelectorAll('.seg').forEach(el => {
        const s = parseFloat(el.dataset.start), e = parseFloat(el.dataset.end);
        el.classList.toggle('active', t >= s && t <= Math.max(e, s + 1.5));
      });
    });
    render();
  </script>
</body>
</html>`;
}
