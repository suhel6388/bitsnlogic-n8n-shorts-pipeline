/**
 * Local tech-shorts HTTP Worker Microservice
 *
 * Bridges n8n Workflow 2 (Video Production & QA) and Workflow 3 (Edit re-renders)
 * to the local `tech-shorts` CLI renderer (TTS voice af_heart, audio mix, scenes,
 * contact sheet, MP4). Supports TECH_SHORTS_MOCK=true for dry-run / CI testing.
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.WORKER_PORT || 3099);
const TECH_SHORTS_BIN = process.env.TECH_SHORTS_BIN || 'tech-shorts';
const OUTPUT_DIR = process.env.TECH_SHORTS_OUTPUT_DIR || path.resolve(process.cwd(), 'renders');
const DEFAULT_VOICE = process.env.TECH_SHORTS_TTS_VOICE || 'af_heart';
const MOCK_MODE = process.env.TECH_SHORTS_MOCK === 'true';

// Minimal 1x1 PNG placeholder used only when TECH_SHORTS_MOCK=true
const MOCK_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

export async function renderEpisode(payload) {
  const episodeId = payload.episodeId || payload.episode_id;
  if (!episodeId || !/^e\d{2,}$/.test(episodeId)) {
    throw new Error('Invalid or missing episodeId (expected format eNN, e.g. e01)');
  }

  const style = payload.style || 'box-world';
  const voice = payload.voice || DEFAULT_VOICE;
  const fixRound = Number(payload.fixRound || 0);
  const frameFeedback = payload.frameFeedback || '';
  const editNote = payload.editNote || '';

  const epDir = path.join(OUTPUT_DIR, episodeId);
  await fs.mkdir(epDir, { recursive: true });

  const scriptJsonPath = path.join(epDir, 'script.json');
  const mp4Path = path.join(epDir, `${episodeId}.mp4`);
  const contactSheetPath = path.join(epDir, `${episodeId}_contact_sheet.png`);

  await fs.writeFile(
    scriptJsonPath,
    JSON.stringify(
      {
        episodeId,
        style,
        voice,
        topic: payload.topic || '',
        script: payload.script || {},
        fixRound,
        frameFeedback,
        editNote,
      },
      null,
      2,
    ),
    'utf8',
  );

  if (MOCK_MODE) {
    await fs.writeFile(contactSheetPath, Buffer.from(MOCK_PNG_BASE64, 'base64'));
    await fs.writeFile(mp4Path, Buffer.from(`MOCK_MP4_${episodeId}_ROUND_${fixRound}\n`, 'utf8'));
    return {
      ok: true,
      mock: true,
      episodeId,
      style,
      voice,
      fixRound,
      mp4Path,
      contactSheetPath,
      contactSheetBase64: MOCK_PNG_BASE64,
      durationSec: Number(payload.script?.estimated_seconds || 54.5),
    };
  }

  const args = [
    'render',
    '--episode',
    episodeId,
    '--script',
    scriptJsonPath,
    '--style',
    style,
    '--voice',
    voice,
    '--out-mp4',
    mp4Path,
    '--out-contact-sheet',
    contactSheetPath,
  ];
  if (frameFeedback) {
    args.push('--fix-notes', frameFeedback);
  }
  if (editNote) {
    args.push('--edit-notes', editNote);
  }

  const { stdout, stderr } = await execFileAsync(TECH_SHORTS_BIN, args, {
    timeout: 10 * 60 * 1000,
    maxBuffer: 10 * 1024 * 1024,
  });

  const contactSheetBuf = await fs.readFile(contactSheetPath);
  return {
    ok: true,
    mock: false,
    episodeId,
    style,
    voice,
    fixRound,
    mp4Path,
    contactSheetPath,
    contactSheetBase64: contactSheetBuf.toString('base64'),
    stdout: stdout.trim(),
    stderr: stderr.trim(),
  };
}

export function createWorkerServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

      if (req.method === 'GET' && url.pathname === '/health') {
        return sendJson(res, 200, { status: 'ok', mock: MOCK_MODE, outputDir: OUTPUT_DIR });
      }

      if (req.method === 'POST' && url.pathname === '/render') {
        const body = await readJsonBody(req);
        const result = await renderEpisode(body);
        return sendJson(res, 200, result);
      }

      if (req.method === 'GET' && url.pathname.startsWith('/artifacts/')) {
        const rel = url.pathname.replace('/artifacts/', '');
        const safePath = path.resolve(OUTPUT_DIR, rel);
        if (!safePath.startsWith(path.resolve(OUTPUT_DIR))) {
          return sendJson(res, 403, { error: 'Forbidden path' });
        }
        const data = await fs.readFile(safePath);
        const contentType = safePath.endsWith('.mp4')
          ? 'video/mp4'
          : safePath.endsWith('.png')
            ? 'image/png'
            : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': data.length });
        return res.end(data);
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createWorkerServer();
  server.listen(PORT, () => {
    console.log(`[tech-shorts-worker] listening on :${PORT} (mock=${MOCK_MODE})`);
  });
}
