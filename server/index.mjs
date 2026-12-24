import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

// Carpeta "Propuestas" del Escritorio (padre de la carpeta del proyecto)
const PROPUESTAS_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(PROPUESTAS_DIR, 'BaseDatos_Propaganda');
const EVIDENCIAS_DIR = path.join(DATA_DIR, 'evidencias');
const BACKUP_DIR = path.join(PROPUESTAS_DIR, 'Respaldos_Propaganda');
const DB_FILE = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(EVIDENCIAS_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const DEFAULT_ACCOUNTS = [
  { id: 'u-0', username: 'a', password: '1', fullName: 'Brigadista Campo', role: 'brigadista' },
  {
    id: 'u-2',
    username: 'coordinacion',
    password: '2027',
    fullName: 'Lic. Ana Sofía (Coordinación)',
    role: 'coordinacion',
  },
];

// Migrar datos previos de server/data si existían y BaseDatos_Propaganda está vacía
const legacyDb = path.join(__dirname, 'data', 'db.json');
if (!fs.existsSync(DB_FILE) && fs.existsSync(legacyDb)) {
  try {
    fs.copyFileSync(legacyDb, DB_FILE);
  } catch {
    // ignore migration error
  }
}

function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    const initial = { pieces: [], users: [], tickets: [], accounts: DEFAULT_ACCOUNTS };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return {
      pieces: Array.isArray(parsed.pieces) ? parsed.pieces : [],
      users: Array.isArray(parsed.users) ? parsed.users : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      accounts:
        Array.isArray(parsed.accounts) && parsed.accounts.length > 0
          ? parsed.accounts
          : DEFAULT_ACCOUNTS,
    };
  } catch {
    return { pieces: [], users: [], tickets: [], accounts: DEFAULT_ACCOUNTS };
  }
}

let db = loadDb();
let lastBackupDate = '';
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

function createZipBackup() {
  return new Promise((resolve) => {
    const stamp = new Date().toISOString().slice(0, 10);
    const zipPath = path.join(BACKUP_DIR, `respaldo_propaganda_${stamp}.zip`);
    const psCmd = `Compress-Archive -Path '${DATA_DIR}\\*' -DestinationPath '${zipPath}' -Force`;
    execFile('powershell.exe', ['-NoProfile', '-Command', psCmd], (err) => {
      if (err) {
        resolve({ ok: false, error: err.message });
      } else {
        lastBackupDate = stamp;
        resolve({ ok: true, file: zipPath });
      }
    });
  });
}

// Programador automático diario a las 9:00 PM (21:00 hora local)
setInterval(() => {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (now.getHours() === 21 && now.getMinutes() === 0 && lastBackupDate !== today) {
    lastBackupDate = today;
    void createZipBackup().then((r) => {
      console.log('Respaldo automatico 9:00 PM:', r);
    });
  }
}, 30_000);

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
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      mode: 'local-pc',
      dataDir: DATA_DIR,
      backupDir: BACKUP_DIR,
      pieces: db.pieces.length,
      users: getLiveUsers().filter((u) => u.isOnline).length,
    });
    return;
  }

  if (url.pathname === '/api/backup' && req.method === 'POST') {
    const result = await createZipBackup();
    sendJson(res, result.ok ? 200 : 500, result);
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

  // Cuentas de usuario (gestión desde Administrador)
  if (url.pathname === '/api/accounts' && req.method === 'GET') {
    sendJson(res, 200, db.accounts);
    return;
  }

  if (url.pathname === '/api/accounts' && req.method === 'POST') {
    try {
      const acc = await readJsonBody(req);
      if (!acc.username?.trim() || !acc.password?.trim() || !acc.fullName?.trim()) {
        sendJson(res, 400, { error: 'Faltan datos de la cuenta' });
        return;
      }
      const cleanAcc = {
        id: acc.id || `u-${Date.now()}`,
        username: acc.username.trim().toLowerCase(),
        password: String(acc.password),
        fullName: acc.fullName.trim(),
        role: acc.role === 'coordinacion' ? 'coordinacion' : 'brigadista',
      };
      const idx = db.accounts.findIndex(
        (a) => a.id === cleanAcc.id || a.username.toLowerCase() === cleanAcc.username
      );
      if (idx >= 0) db.accounts[idx] = cleanAcc;
      else db.accounts.push(cleanAcc);
      saveDb();
      broadcast('accounts', db.accounts);
      sendJson(res, 200, cleanAcc);
    } catch (err) {
      sendJson(res, 400, { error: String(err) });
    }
    return;
  }

  if (url.pathname.startsWith('/api/accounts/') && req.method === 'DELETE') {
    const id = url.pathname.replace('/api/accounts/', '');
    db.accounts = db.accounts.filter((a) => a.id !== id);
    saveDb();
    broadcast('accounts', db.accounts);
    sendJson(res, 200, { ok: true });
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
  console.log(`Base de datos en: ${DATA_DIR}`);
  console.log(`Respaldos diarios 9:00 PM en: ${BACKUP_DIR}`);
});
