import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const DATA_DIR = path.join(__dirname, 'data');
const EVIDENCIAS_DIR = path.join(DATA_DIR, 'evidencias');
const DB_FILE = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(EVIDENCIAS_DIR, { recursive: true });

function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    const empty = { pieces: [], users: [], tickets: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return {
      pieces: Array.isArray(parsed.pieces) ? parsed.pieces : [],
      users: Array.isArray(parsed.users) ? parsed.users : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
    };
  } catch {
    return { pieces: [], users: [], tickets: [] };
  }
}

let db = loadDb();
const sseClients = new Set();

function saveDb() {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function getLiveUsers() {
  const now = Date.now();
  return db.users.map((u) => {
    const ageMs = now - Date.parse(u.updatedAt || '');
    const alive = Boolean(u.isOnline) && !Number.isNaN(ageMs) && ageMs < 90_000;
    return { ...u, isOnline: alive };
  });
}

function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
}

function savePhotoIfDataUrl(pieceId, photoId, dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
  if (!match) return dataUrl;
  const ext = match[1].includes('png') ? 'png' : 'jpg';
  const pieceDir = path.join(EVIDENCIAS_DIR, pieceId);
  fs.mkdirSync(pieceDir, { recursive: true });
  const filePath = path.join(pieceDir, `${photoId}.${ext}`);
  fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
  return `/evidencias/${pieceId}/${photoId}.${ext}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 50 * 1024 * 1024) {
        reject(new Error('Payload demasiado grande'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, mode: 'local-pc', pieces: db.pieces.length, users: db.users.length });
    return;
  }

  // Stream SSE en tiempo real
  if (url.pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });
    res.write('event: connected\ndata: {"ok":true}\n\n');
    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 15000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
    return;
  }

  // Servir fotos guardadas en disco
  if (url.pathname.startsWith('/evidencias/') && req.method === 'GET') {
    const rel = url.pathname.replace('/evidencias/', '');
    const safePath = path.normalize(path.join(EVIDENCIAS_DIR, rel));
    if (!safePath.startsWith(EVIDENCIAS_DIR) || !fs.existsSync(safePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': ext === '.png' ? 'image/png' : 'image/jpeg',
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(safePath).pipe(res);
    return;
  }

  if (url.pathname === '/api/pieces' && req.method === 'GET') {
    sendJson(res, 200, db.pieces);
    return;
  }

  if (url.pathname === '/api/pieces' && req.method === 'POST') {
    try {
      const incoming = await readJsonBody(req);
      const photos = Array.isArray(incoming.photos)
        ? incoming.photos.map((ph) => ({
            ...ph,
            dataUrl: savePhotoIfDataUrl(incoming.id, ph.id, ph.dataUrl),
          }))
        : [];
      const permitPhotoUrl = incoming.permitPhotoUrl
        ? savePhotoIfDataUrl(incoming.id, 'permiso', incoming.permitPhotoUrl)
        : undefined;

      const clean = {
        ...incoming,
        photos,
        permitPhotoUrl,
        pendingSync: false,
      };

      const idx = db.pieces.findIndex((p) => p.id === clean.id);
      if (idx >= 0) db.pieces[idx] = clean;
      else db.pieces.unshift(clean);

      saveDb();
      broadcast('pieces', db.pieces);
      sendJson(res, 200, clean);
    } catch (err) {
      sendJson(res, 400, { error: String(err) });
    }
    return;
  }

  if (url.pathname === '/api/users' && req.method === 'GET') {
    sendJson(res, 200, getLiveUsers());
    return;
  }

  if (url.pathname === '/api/users/presence' && req.method === 'POST') {
    try {
      const presence = await readJsonBody(req);
      const idx = db.users.findIndex((u) => u.username === presence.username);
      if (idx >= 0) db.users[idx] = presence;
      else db.users.unshift(presence);
      saveDb();
      broadcast('users', getLiveUsers());
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: String(err) });
    }
    return;
  }

  if (url.pathname === '/api/tickets' && req.method === 'GET') {
    sendJson(res, 200, db.tickets);
    return;
  }

  if (url.pathname === '/api/tickets' && req.method === 'POST') {
    try {
      const ticket = await readJsonBody(req);
      const idx = db.tickets.findIndex((t) => t.id === ticket.id);
      if (idx >= 0) db.tickets[idx] = ticket;
      else db.tickets.unshift(ticket);
      saveDb();
      broadcast('tickets', db.tickets);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: String(err) });
    }
    return;
  }

  sendJson(res, 404, { error: 'Ruta no encontrada' });
});

server.listen(PORT, () => {
  console.log(`Servidor local sin limites activo en http://localhost:${PORT}`);
  console.log(`Datos guardados en: ${DATA_DIR}`);
});
