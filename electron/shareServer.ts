import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { LocalDatabase } from './database';
import { generateInteractiveHtml } from './exportService';

function getLanIp(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.ogg': 'audio/ogg',
  };
  return map[ext] || 'application/octet-stream';
}

export class LocalShareServer {
  private server: http.Server | null = null;
  private port = 0;
  private db: LocalDatabase;

  constructor(db: LocalDatabase) {
    this.db = db;
  }

  start(): Promise<number> {
    if (this.server && this.port) {
      return Promise.resolve(this.port);
    }

    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const urlPath = (req.url || '/').split('?')[0];

        // Share viewer page: /s/:token
        if (urlPath.startsWith('/s/')) {
          const token = urlPath.slice(3).trim();
          const rec = this.db.getRecordingByShareToken(token);
          if (!rec) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('Recording not found or sharing has been disabled.');
            return;
          }
          const html = generateInteractiveHtml(rec, `/media/${token}`);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(html);
          return;
        }

        // Byte-range media stream: /media/:token
        if (urlPath.startsWith('/media/')) {
          const token = urlPath.slice(7).trim();
          const rec = this.db.getRecordingByShareToken(token);
          if (!rec || !fs.existsSync(rec.mediaPath)) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('Media not found.');
            return;
          }

          const stat = fs.statSync(rec.mediaPath);
          const total = stat.size;
          const mime = getMimeType(rec.mediaPath);
          const range = req.headers.range;

          if (range) {
            const parts = range.replace(/bytes=/, '').split('-');
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
            const chunkSize = end - start + 1;
            const stream = fs.createReadStream(rec.mediaPath, { start, end });
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunkSize,
              'Content-Type': mime,
            });
            stream.pipe(res);
          } else {
            res.writeHead(200, {
              'Content-Length': total,
              'Content-Type': mime,
              'Accept-Ranges': 'bytes',
            });
            fs.createReadStream(rec.mediaPath).pipe(res);
          }
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<body style="font-family:sans-serif;background:#07090f;color:#e2e8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div><h2>ScreenVault Local Share Server</h2><p style="color:#94a3b8">Open a valid share link to view a recording.</p></div></body>');
      });

      server.on('error', reject);
      server.listen(0, '0.0.0.0', () => {
        const addr = server.address();
        this.port = typeof addr === 'object' && addr ? addr.port : 0;
        this.server = server;
        resolve(this.port);
      });
    });
  }

  async getShareUrl(token: string): Promise<{ url: string; localUrl: string; port: number }> {
    const port = await this.start();
    const lanIp = getLanIp();
    return {
      url: `http://${lanIp}:${port}/s/${token}`,
      localUrl: `http://127.0.0.1:${port}/s/${token}`,
      port,
    };
  }

  stop() {
    if (this.server) {
      this.server.close();
      this.server = null;
      this.port = 0;
    }
  }
}
