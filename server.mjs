import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 3456);
const HOST = '127.0.0.1';
const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.WEEK_PLANNER_DATA_DIR
  ? path.resolve(process.env.WEEK_PLANNER_DATA_DIR)
  : path.join(ROOT_DIR, 'data');
const STATE_FILE = path.join(DATA_DIR, 'planner.json');
const TMP_FILE = path.join(DATA_DIR, 'planner.json.tmp');
const MAX_BODY_BYTES = 2 * 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

fs.mkdirSync(DATA_DIR, { recursive: true });

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? JSON.parse(raw) : {};
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON payload');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

function readStoredState() {
  if (!fs.existsSync(STATE_FILE)) {
    return null;
  }
  const raw = fs.readFileSync(STATE_FILE, 'utf8').trim();
  if (!raw) {
    return null;
  }
  return JSON.parse(raw);
}

function writeStoredState(state) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TMP_FILE, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(TMP_FILE, STATE_FILE);
}

function isValidStateObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Array.isArray(value.projects) &&
    typeof value.weeks === 'object' &&
    value.weeks !== null
  );
}

function serveStaticFile(req, res, pathname) {
  let cleanPath;
  try {
    cleanPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  if (cleanPath === '/') {
    cleanPath = '/index.html';
  }

  const relativePath = cleanPath.replace(/^\/+/, '');
  const resolved = path.resolve(ROOT_DIR, relativePath);

  if (
    !resolved.startsWith(ROOT_DIR + path.sep) ||
    relativePath.startsWith('data/') ||
    relativePath === 'data' ||
    relativePath === 'server.mjs' ||
    relativePath === 'start.bat'
  ) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  fs.stat(resolved, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'Content-Length': stats.size,
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(resolved);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500);
      }
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;

  if (req.method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      persistence: 'file',
      integrations: {
        notion: Boolean(process.env.NOTION_TOKEN),
        googleCalendar: Boolean(process.env.GOOGLE_CALENDAR_TOKEN),
      },
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    try {
      const state = readStoredState();
      sendJson(res, 200, { state });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'PUT' && pathname === '/api/state') {
    try {
      const body = await readJsonBody(req);
      const candidate = body && typeof body === 'object' && 'state' in body ? body.state : body;
      if (!isValidStateObject(candidate)) {
        sendJson(res, 400, { ok: false, error: 'State payload must include projects array and weeks map.' });
        return;
      }
      writeStoredState(candidate);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, err.statusCode || 500, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && pathname === '/api/integrations/notion/sync') {
    await readJsonBody(req).catch(() => ({}));
    sendJson(res, 501, {
      ok: false,
      configured: false,
      provider: 'notion',
      message:
        'Notion API sync is ready to wire up but not yet configured. Set NOTION_TOKEN and NOTION_DATABASE_ID before starting server.mjs, or use Bulk Paste Projects in the meantime.',
      setup: {
        envVars: ['NOTION_TOKEN', 'NOTION_DATABASE_ID'],
        endpoint: 'POST /api/integrations/notion/sync',
      },
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/integrations/calendar/sync') {
    await readJsonBody(req).catch(() => ({}));
    sendJson(res, 501, {
      ok: false,
      configured: false,
      provider: 'google_calendar',
      message:
        'Google Calendar API sync is ready to wire up but not yet configured. Set GOOGLE_CALENDAR_TOKEN (or OAuth credentials) before starting server.mjs, or export an .ics file for this week now.',
      setup: {
        envVars: ['GOOGLE_CALENDAR_TOKEN', 'GOOGLE_CALENDAR_ID'],
        endpoint: 'POST /api/integrations/calendar/sync',
      },
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStaticFile(req, res, pathname);
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Set PORT=<number> or close the existing process.`);
    process.exit(1);
  }
  console.error(err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Week Planner running at http://${HOST}:${PORT}`);
  console.log(`Data directory: ${DATA_DIR}`);
});
