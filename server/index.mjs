import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB máx por petición
const TOKEN_TTL_MS = 16 * 60 * 60 * 1000; // 16 horas por jornada

// Carpeta "Propuestas" del Escritorio
const PROPUESTAS_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(PROPUESTAS_DIR, 'BaseDatos_Propaganda');
const EVIDENCIAS_DIR = path.join(DATA_DIR, 'evidencias');
const BACKUP_DIR = path.join(PROPUESTAS_DIR, 'Respaldos_Propaganda');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SECRET_FILE = path.join(DATA_DIR, '.secret');
const SUPPORT_FILE = path.join(DATA_DIR, '.support.json');

const ALLOWED_ORIGINS = new Set([
  'https://mrdetan.github.io',
  'http://localhost:5173',
  'http://localhost:3001',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3001',
  'https://localhost',
  'capacitor://localhost',
]);

fs.mkdirSync(EVIDENCIAS_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

// Clave secreta persistente para firmar tokens HMAC-SHA256
function loadOrCreateSecret() {
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { encoding: 'utf8', mode: 0o600 });
  return secret;
}

const SIGNING_SECRET = loadOrCreateSecret();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function getAccountDevices(acc) {
  if (Array.isArray(acc.boundDevices)) return acc.boundDevices;
  if (acc.boundDeviceId) {
    return [{ id: acc.boundDeviceId, label: acc.boundDeviceLabel || 'Dispositivo móvil', boundAt: acc.boundAt || '' }];
  }
  return [];
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    // Verificar que la cuenta no haya sido eliminada y siga vinculada a un dispositivo autorizado
    const acc = db.accounts.find((a) => a.id === payload.sub && a.username === payload.username);
    if (!acc) return null;
    const devices = getAccountDevices(acc);
    if (acc.role !== 'admin' && devices.length > 0 && !devices.some((d) => d.id === payload.deviceId)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

const DEFAULT_RAW_ACCOUNTS = [
  { id: 'u-admin', username: 'admin', password: 'a', fullName: 'Administrador General', role: 'admin' },
  { id: 'u-0', username: 'a', password: '1', fullName: 'Brigadista Campo', role: 'brigadista' },
  { id: 'u-2', username: 'coordinacion', password: '2027', fullName: 'Lic. Ana Sofía (Coordinación)', role: 'coordinacion' },
];

function sanitizeAccountForClient(acc) {
  const devices = getAccountDevices(acc);
  return {
    id: acc.id,
    username: acc.username,
    fullName: acc.fullName,
    role: acc.role,
    maxDevices: acc.maxDevices || 1,
    boundDevices: devices,
    boundDeviceId: devices[0]?.id || null,
    boundDeviceLabel: devices[0]?.label || null,
    boundAt: devices[0]?.boundAt || null,
    passwordChangedAt: acc.passwordChangedAt || null,
  };
}

function migrateAccounts(accounts) {
  let changed = false;
  const list = Array.isArray(accounts) && accounts.length > 0 ? accounts : DEFAULT_RAW_ACCOUNTS;
  const migrated = list.map((a) => {
    if (a.passwordHash && !a.password) return a;
    changed = true;
    const { password, ...rest } = a;
    return {
      ...rest,
      passwordHash: a.passwordHash || hashPassword(password ?? '2027'),
    };
  });
  if (!migrated.some((a) => a.role === 'admin')) {
    changed = true;
    migrated.unshift({
      id: 'u-admin',
      username: 'admin',
      fullName: 'Administrador General',
      role: 'admin',
      passwordHash: hashPassword('a'),
    });
  }
  return { migrated, changed };
}

const DEFAULT_CONFIG = {
  campaignName: 'Interface de propaganda',
  currentStage: 'campana',
  electionDate: '2027-06-06',
  vedaDaysBefore: 3,
  retiroDaysAfter: 7,
  autoStage: true,
};

function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    const { migrated } = migrateAccounts(DEFAULT_RAW_ACCOUNTS);
    const initial = { pieces: [], users: [], tickets: [], accounts: migrated, config: DEFAULT_CONFIG };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const { migrated, changed } = migrateAccounts(parsed.accounts);
    const loaded = {
      pieces: Array.isArray(parsed.pieces) ? parsed.pieces : [],
      users: Array.isArray(parsed.users) ? parsed.users : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      accounts: migrated,
      config: { ...DEFAULT_CONFIG, ...(parsed.config || {}) },
    };
    if (changed) {
      fs.writeFileSync(DB_FILE, JSON.stringify(loaded, null, 2), 'utf8');
    }
    return loaded;
  } catch {
    const { migrated } = migrateAccounts(DEFAULT_RAW_ACCOUNTS);
    return { pieces: [], users: [], tickets: [], accounts: migrated, config: DEFAULT_CONFIG };
  }
}

let db = loadDb();
let lastBackupDate = '';
const sseClients = new Set(); // { res, role }

// Rate limiting para login (máx 10 intentos fallidos por IP cada 15 min)
const loginAttempts = new Map();
function isRateLimited(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now > rec.resetAt) return false;
  return rec.count >= 10;
}
function recordFailedLogin(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    rec.count += 1;
  }
}
function clearFailedLogin(ip) {
  loginAttempts.delete(ip);
}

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

function broadcast(event, payload, rolesAllowed = null) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    if (rolesAllowed && !rolesAllowed.includes(client.role)) continue;
    try {
      client.res.write(msg);
    } catch {
      sseClients.delete(client);
    }
  }
}

function mergePiece(existing, incoming) {
  const photoMap = new Map();
  for (const ph of existing.photos || []) photoMap.set(ph.id, ph);
  for (const ph of incoming.photos || []) photoMap.set(ph.id, ph);

  const histMap = new Map();
  for (const h of existing.history || []) histMap.set(h.id, h);
  for (const h of incoming.history || []) histMap.set(h.id, h);
  const mergedHistory = Array.from(histMap.values()).sort((a, b) =>
    String(b.timestamp || '').localeCompare(String(a.timestamp || ''))
  );

  return {
    ...existing,
    ...incoming,
    photos: Array.from(photoMap.values()),
    history: mergedHistory,
    permitPhotoUrl: incoming.permitPhotoUrl || existing.permitPhotoUrl,
    permitAttached: Boolean(incoming.permitAttached || existing.permitAttached),
    pendingSync: false,
  };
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

// Programador automático diario a las 9:00 PM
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
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
  if (!match) return dataUrl;
  const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg';
  const safePieceId = String(pieceId).replace(/[^a-zA-Z0-9_-]/g, '');
  const safePhotoId = String(photoId).replace(/[^a-zA-Z0-9_-]/g, '');
  const pieceDir = path.join(EVIDENCIAS_DIR, safePieceId);
  fs.mkdirSync(pieceDir, { recursive: true });
  const filePath = path.join(pieceDir, `${safePhotoId}.${ext}`);
  fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
  return `/evidencias/${safePieceId}/${safePhotoId}.${ext}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Archivo o petición demasiado grande (máx 12 MB)'));
        req.destroy();
        return;
      }
      raw += chunk;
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

function corsHeaders(req) {
  const origin = req.headers.origin;
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://mrdetan.github.io';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

// Limpieza de fotos huérfanas en evidencias/ (archivos > 30 min sin referencia en db.pieces)
function cleanupOrphanPhotos() {
  const referenced = new Set();
  for (const p of db.pieces) {
    if (p.permitPhotoUrl && typeof p.permitPhotoUrl === 'string' && p.permitPhotoUrl.startsWith('/evidencias/')) {
      referenced.add(path.normalize(path.join(EVIDENCIAS_DIR, p.permitPhotoUrl.replace('/evidencias/', ''))));
    }
    for (const ph of p.photos || []) {
      if (ph.dataUrl && typeof ph.dataUrl === 'string' && ph.dataUrl.startsWith('/evidencias/')) {
        referenced.add(path.normalize(path.join(EVIDENCIAS_DIR, ph.dataUrl.replace('/evidencias/', ''))));
      }
    }
  }
  const cutoff = Date.now() - 30 * 60 * 1000;
  let removedFiles = 0;
  if (!fs.existsSync(EVIDENCIAS_DIR)) return { removedFiles };
  for (const entry of fs.readdirSync(EVIDENCIAS_DIR, { withFileTypes: true })) {
    const full = path.join(EVIDENCIAS_DIR, entry.name);
    if (entry.isDirectory()) {
      for (const f of fs.readdirSync(full)) {
        const fPath = path.normalize(path.join(full, f));
        if (!referenced.has(fPath)) {
          try {
            const st = fs.statSync(fPath);
            if (st.mtimeMs < cutoff) {
              fs.unlinkSync(fPath);
              removedFiles += 1;
            }
          } catch {
            // ignorar
          }
        }
      }
      try {
        if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
      } catch {
        // ignorar
      }
    }
  }
  return { removedFiles };
}

setTimeout(() => {
  const res = cleanupOrphanPhotos();
  if (res.removedFiles > 0) console.log('Limpieza inicial de fotos huerfanas:', res.removedFiles);
}, 15_000);
setInterval(() => {
  cleanupOrphanPhotos();
}, 6 * 60 * 60 * 1000);

function csvCell(val) {
  const s = String(val ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

function createFinanzasZip() {
  return new Promise((resolve) => {
    const stamp = new Date().toISOString().slice(0, 10);
    const workTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'finanzas_zip_'));
    const fotosRoot = path.join(workTmp, 'fotos');
    fs.mkdirSync(fotosRoot, { recursive: true });

    const headers = [
      'Folio',
      'ID-INE',
      'Tipo',
      'Estado',
      'Etapa',
      'Colonia/Municipio',
      'Calle',
      'Seccion Electoral',
      'Latitud',
      'Longitud',
      'Alto (m)',
      'Ancho (m)',
      'Cantidad',
      'Propiedad',
      'Propietario',
      'Telefono Propietario',
      'Permiso Adjunto',
      'Brigadista',
      'Fecha Registro',
      'Carpeta Fotos',
    ];
    const rows = [headers.map(csvCell).join(',')];

    for (const p of db.pieces) {
      const safeKey = String(p.ineId || p.id || 'pieza').replace(/[^a-zA-Z0-9_-]/g, '_');
      const pieceFotoDirName = `${safeKey}_${String(p.type || 'pieza').replace(/[^a-zA-Z0-9_-]/g, '')}`;
      const pieceFotoDir = path.join(fotosRoot, pieceFotoDirName);
      let hasAnyPhoto = false;

      const copyPhotoToExport = (srcUrl, destNameBase) => {
        if (!srcUrl || typeof srcUrl !== 'string') return;
        if (srcUrl.startsWith('/evidencias/')) {
          const srcPath = path.normalize(path.join(EVIDENCIAS_DIR, srcUrl.replace('/evidencias/', '')));
          if (srcPath.startsWith(EVIDENCIAS_DIR) && fs.existsSync(srcPath)) {
            fs.mkdirSync(pieceFotoDir, { recursive: true });
            const ext = path.extname(srcPath) || '.jpg';
            fs.copyFileSync(srcPath, path.join(pieceFotoDir, `${destNameBase}${ext}`));
            hasAnyPhoto = true;
          }
        } else if (srcUrl.startsWith('data:image/')) {
          const m = srcUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
          if (m) {
            fs.mkdirSync(pieceFotoDir, { recursive: true });
            const ext = m[1].toLowerCase() === 'png' ? '.png' : '.jpg';
            fs.writeFileSync(path.join(pieceFotoDir, `${destNameBase}${ext}`), Buffer.from(m[2], 'base64'));
            hasAnyPhoto = true;
          }
        }
      };

      if (p.permitPhotoUrl) copyPhotoToExport(p.permitPhotoUrl, 'carta_permiso');
      (p.photos || []).forEach((ph, idx) => {
        const kindLabel = ph.kind || 'evidencia';
        copyPhotoToExport(ph.dataUrl, `${kindLabel}_${idx + 1}`);
      });

      rows.push(
        [
          p.id,
          p.ineId || '',
          p.type,
          p.status,
          p.stage,
          p.neighborhood || '',
          p.street || '',
          p.electoralSection || '',
          p.lat ?? '',
          p.lng ?? '',
          p.heightMeters ?? '',
          p.widthMeters ?? '',
          p.quantity ?? '',
          p.locationCategory || '',
          p.ownerName || '',
          p.ownerPhone || '',
          p.permitAttached ? 'Si' : 'No',
          p.history?.[0]?.actorName || '',
          p.createdAt || '',
          hasAnyPhoto ? `fotos/${pieceFotoDirName}` : 'Sin fotos',
        ]
          .map(csvCell)
          .join(',')
      );
    }

    fs.writeFileSync(path.join(workTmp, `resumen_propaganda_${stamp}.csv`), `\uFEFF${rows.join('\r\n')}`, 'utf8');
    const zipPath = path.join(os.tmpdir(), `expediente_finanzas_${stamp}_${Date.now()}.zip`);
    const psCmd = `Compress-Archive -Path '${workTmp}\\*' -DestinationPath '${zipPath}' -Force`;
    execFile('powershell.exe', ['-NoProfile', '-Command', psCmd], (err) => {
      try {
        fs.rmSync(workTmp, { recursive: true, force: true });
      } catch {
        // ignorar
      }
      if (err || !fs.existsSync(zipPath)) {
        resolve({ ok: false, error: err?.message || 'No se pudo generar ZIP' });
      } else {
        resolve({ ok: true, zipPath, filename: `expediente_finanzas_${stamp}.zip` });
      }
    });
  });
}

function sendJson(req, res, status, data) {
  const jsonBuf = Buffer.from(JSON.stringify(data), 'utf8');
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  if (jsonBuf.length > 1024 && acceptEnc.includes('gzip')) {
    const gz = zlib.gzipSync(jsonBuf);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      'Vary': 'Origin, Accept-Encoding',
      ...corsHeaders(req),
    });
    res.end(gz);
    return;
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders(req),
  });
  res.end(jsonBuf);
}

function extractToken(req, url) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const qToken = url.searchParams.get('token');
  return qToken ? qToken.trim() : null;
}

function isLocalhostReq(req) {
  const addr = req.socket?.remoteAddress || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const clientIp = String(req.headers['cf-connecting-ip'] || req.socket?.remoteAddress || 'unknown');

function loadSupportContact() {
  try {
    if (fs.existsSync(SUPPORT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUPPORT_FILE, 'utf8'));
      const whatsapp = String(parsed.whatsapp || '').replace(/\D/g, '');
      const name = String(parsed.name || 'Administrador').trim() || 'Administrador';
      if (whatsapp) return { name, whatsapp };
    }
  } catch {
    // ignorar
  }
  const envPhone = String(process.env.SUPPORT_WHATSAPP || '').replace(/\D/g, '');
  return { name: 'Administrador', whatsapp: envPhone };
}

// Health mínimo (sin exponer rutas internas ni conteos)
  if (url.pathname === '/api/health' && req.method === 'GET') {
    sendJson(req, res, 200, { ok: true });
    return;
  }

  // Redirección protegida a WhatsApp del Administrador (el número nunca se expone en el frontend)
  if (url.pathname === '/api/support/whatsapp' && req.method === 'GET') {
    if (isRateLimited(`wa:${clientIp}`)) {
      res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Demasiadas solicitudes. Espera unos minutos.');
      return;
    }
    recordFailedLogin(`wa:${clientIp}`);
    const contact = loadSupportContact();
    if (!contact.whatsapp) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Contacto de soporte no configurado en el servidor.');
      return;
    }
    const reqType = url.searchParams.get('type') === 'forgot' ? 'forgot' : 'support';
    const userLabel = String(url.searchParams.get('user') || '(sin especificar)').slice(0, 60);
    const roleLabel = String(url.searchParams.get('role') || '').slice(0, 30);
    const msg =
      reqType === 'forgot'
        ? `Hola ${contact.name}, olvidé mi contraseña de acceso (Interface de propaganda). Mi usuario es: ${userLabel}.`
        : `Hola ${contact.name}, soy ${userLabel}${roleLabel ? ` (${roleLabel})` : ''}. Necesito ayuda con la app.`;
    const waUrl = `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(msg)}`;
    res.writeHead(302, {
      Location: waUrl,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    res.end();
    return;
  }

  // Login autenticado con hash scrypt + rate-limiting
  if (url.pathname === '/api/auth/login' && req.method === 'POST') {
    if (isRateLimited(clientIp)) {
      sendJson(req, res, 429, { error: 'Demasiados intentos fallidos. Espera 15 minutos.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const uname = String(body.username || '').trim().toLowerCase();
      const pass = String(body.password || '');
      const deviceId = String(body.deviceId || '').trim().slice(0, 80);
      const deviceLabel = String(body.deviceLabel || '').trim().slice(0, 80);
      const acc = db.accounts.find((a) => a.username.toLowerCase() === uname);
      if (!acc || !verifyPassword(pass, acc.passwordHash)) {
        recordFailedLogin(clientIp);
        sendJson(req, res, 401, { error: 'Usuario o contraseña incorrectos.' });
        return;
      }
      if (acc.role !== 'admin') {
        if (!deviceId) {
          sendJson(req, res, 400, { error: 'No se pudo identificar el dispositivo.' });
          return;
        }
        const devices = getAccountDevices(acc);
        const maxDevices = acc.maxDevices || 1;
        const alreadyBound = devices.some((d) => d.id === deviceId);
        if (!alreadyBound) {
          if (devices.length >= maxDevices) {
            sendJson(req, res, 403, {
              error: `Cuenta bloqueada: ya alcanzó el límite de ${maxDevices} dispositivo(s) autorizado(s). Pide al Administrador autorizar otro o desvincular.`,
            });
            return;
          }
          acc.boundDevices = [
            ...devices,
            {
              id: deviceId,
              label: deviceLabel || 'Dispositivo móvil',
              boundAt: new Date().toISOString(),
            },
          ];
          acc.boundDeviceId = acc.boundDevices[0].id;
          acc.boundDeviceLabel = acc.boundDevices[0].label;
          acc.boundAt = acc.boundDevices[0].boundAt;
          saveDb();
          broadcast('accounts', db.accounts.map(sanitizeAccountForClient), ['admin']);
        }
      }
      clearFailedLogin(clientIp);
      const token = signToken({
        sub: acc.id,
        username: acc.username,
        fullName: acc.fullName,
        role: acc.role,
        deviceId: deviceId || undefined,
        exp: Date.now() + TOKEN_TTL_MS,
      });
      sendJson(req, res, 200, {
        token,
        user: sanitizeAccountForClient(acc),
      });
    } catch (err) {
      sendJson(req, res, 400, { error: String(err) });
    }
    return;
  }

  // Permitir respaldo manual local desde ControlServidor.ps1 (solo localhost) o desde admin autenticado
  if (url.pathname === '/api/backup' && req.method === 'POST') {
    const authUser = verifyToken(extractToken(req, url));
    if (!isLocalhostReq(req) && authUser?.role !== 'admin') {
      sendJson(req, res, 403, { error: 'Solo administrador puede generar respaldos.' });
      return;
    }
    const result = await createZipBackup();
    sendJson(req, res, result.ok ? 200 : 500, result);
    return;
  }

  // Todas las rutas siguientes exigen token válido
  const authUser = verifyToken(extractToken(req, url));
  if (!authUser) {
    sendJson(req, res, 401, { error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' });
    return;
  }

  // Cambiar propia contraseña (requiere sesión activa y contraseña actual)
  if (url.pathname === '/api/auth/change-password' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const currentPassword = String(body.currentPassword || '');
      const newPassword = String(body.newPassword || '');
      if (newPassword.length < 6) {
        sendJson(req, res, 400, { error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
        return;
      }
      const acc = db.accounts.find((a) => a.id === authUser.sub);
      if (!acc || !verifyPassword(currentPassword, acc.passwordHash)) {
        sendJson(req, res, 401, { error: 'La contraseña actual no es correcta.' });
        return;
      }
      acc.passwordHash = hashPassword(newPassword);
      acc.passwordChangedAt = new Date().toISOString();
      saveDb();
      broadcast('accounts', db.accounts.map(sanitizeAccountForClient), ['admin']);
      sendJson(req, res, 200, { ok: true });
    } catch (err) {
      sendJson(req, res, 400, { error: String(err) });
    }
    return;
  }

  // Stream SSE en tiempo real (protegido por token)
  if (url.pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...corsHeaders(req),
    });
    res.write('event: connected\ndata: {"ok":true}\n\n');
    const client = { res, role: authUser.role };
    sseClients.add(client);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(client);
      }
    }, 15000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(client);
    });
    return;
  }

  // Servir fotos protegidas con token y validación de ruta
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
      ...corsHeaders(req),
    });
    fs.createReadStream(safePath).pipe(res);
    return;
  }

  // Gestión de cuentas: SOLO Administrador (nunca devuelve contraseñas)
  if (url.pathname === '/api/accounts' && req.method === 'GET') {
    if (authUser.role !== 'admin') {
      sendJson(req, res, 403, { error: 'Acceso solo para administrador.' });
      return;
    }
    sendJson(req, res, 200, db.accounts.map(sanitizeAccountForClient));
    return;
  }

  if (url.pathname === '/api/accounts' && req.method === 'POST') {
    if (authUser.role !== 'admin') {
      sendJson(req, res, 403, { error: 'Acceso solo para administrador.' });
      return;
    }
    try {
      const acc = await readJsonBody(req);
      if (!acc.username?.trim() || !acc.password?.trim() || !acc.fullName?.trim()) {
        sendJson(req, res, 400, { error: 'Faltan datos de la cuenta.' });
        return;
      }
      const uname = acc.username.trim().toLowerCase();
      const idx = db.accounts.findIndex((a) => a.id === acc.id || a.username.toLowerCase() === uname);
      const role =
        acc.role === 'admin'
          ? 'admin'
          : acc.role === 'coordinacion'
          ? 'coordinacion'
          : 'brigadista';

      const existing = idx >= 0 ? db.accounts[idx] : null;
      const cleanAcc = {
        id: existing ? existing.id : acc.id || `u-${Date.now()}`,
        username: uname,
        fullName: acc.fullName.trim(),
        role,
        passwordHash: hashPassword(String(acc.password)),
        boundDevices: existing?.boundDevices,
        maxDevices: existing?.maxDevices || 1,
        boundDeviceId: existing?.boundDeviceId,
        boundDeviceLabel: existing?.boundDeviceLabel,
        boundAt: existing?.boundAt,
        passwordChangedAt: existing?.passwordChangedAt,
      };
      if (idx >= 0) db.accounts[idx] = cleanAcc;
      else db.accounts.push(cleanAcc);
      saveDb();
      const sanitized = db.accounts.map(sanitizeAccountForClient);
      broadcast('accounts', sanitized, ['admin']);
      sendJson(req, res, 200, sanitizeAccountForClient(cleanAcc));
    } catch (err) {
      sendJson(req, res, 400, { error: String(err) });
    }
    return;
  }

  // Autorizar +1 dispositivo nuevo para una cuenta (EXCLUSIVO Administrador)
  if (
    url.pathname.startsWith('/api/accounts/') &&
    url.pathname.endsWith('/allow-device') &&
    req.method === 'POST'
  ) {
    if (authUser.role !== 'admin') {
      sendJson(req, res, 403, { error: 'Solo el Administrador puede autorizar dispositivos.' });
      return;
    }
    const id = url.pathname.replace('/api/accounts/', '').replace('/allow-device', '');
    const acc = db.accounts.find((a) => a.id === id);
    if (!acc) {
      sendJson(req, res, 404, { error: 'Cuenta no encontrada.' });
      return;
    }
    acc.maxDevices = (acc.maxDevices || 1) + 1;
    saveDb();
    broadcast('accounts', db.accounts.map(sanitizeAccountForClient), ['admin']);
    sendJson(req, res, 200, sanitizeAccountForClient(acc));
    return;
  }

  // Desvincular dispositivo(s) autorizado(s) (EXCLUSIVO Administrador)
  if (
    url.pathname.startsWith('/api/accounts/') &&
    url.pathname.endsWith('/unlink-device') &&
    req.method === 'POST'
  ) {
    if (authUser.role !== 'admin') {
      sendJson(req, res, 403, { error: 'Solo el Administrador puede desvincular dispositivos.' });
      return;
    }
    const id = url.pathname.replace('/api/accounts/', '').replace('/unlink-device', '');
    const acc = db.accounts.find((a) => a.id === id);
    if (!acc) {
      sendJson(req, res, 404, { error: 'Cuenta no encontrada.' });
      return;
    }
    acc.boundDevices = [];
    acc.maxDevices = 1;
    delete acc.boundDeviceId;
    delete acc.boundDeviceLabel;
    delete acc.boundAt;
    saveDb();
    broadcast('accounts', db.accounts.map(sanitizeAccountForClient), ['admin']);
    sendJson(req, res, 200, { ok: true });
    return;
  }

  if (url.pathname.startsWith('/api/accounts/') && req.method === 'DELETE') {
    if (authUser.role !== 'admin') {
      sendJson(req, res, 403, { error: 'Acceso solo para administrador.' });
      return;
    }
    const id = url.pathname.replace('/api/accounts/', '');
    if (id === authUser.sub) {
      sendJson(req, res, 400, { error: 'No puedes eliminar tu propia cuenta de administrador.' });
      return;
    }
    db.accounts = db.accounts.filter((a) => a.id !== id);
    saveDb();
    broadcast('accounts', db.accounts.map(sanitizeAccountForClient), ['admin']);
    sendJson(req, res, 200, { ok: true });
    return;
  }

  // Piezas de propaganda (con merge inteligente para evitar sobrescritura simultánea)
  if (url.pathname === '/api/pieces' && req.method === 'GET') {
    sendJson(req, res, 200, db.pieces);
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

      const prepared = {
        ...incoming,
        photos,
        permitPhotoUrl,
        pendingSync: false,
      };

      const idx = db.pieces.findIndex((p) => p.id === prepared.id);
      const finalPiece = idx >= 0 ? mergePiece(db.pieces[idx], prepared) : prepared;
      if (idx >= 0) db.pieces[idx] = finalPiece;
      else db.pieces.unshift(finalPiece);

      saveDb();
      broadcast('pieces', db.pieces);
      sendJson(req, res, 200, finalPiece);
    } catch (err) {
      sendJson(req, res, 400, { error: String(err) });
    }
    return;
  }

  // Presencia de usuarios
  if (url.pathname === '/api/users' && req.method === 'GET') {
    if (authUser.role !== 'admin' && authUser.role !== 'coordinacion') {
      sendJson(req, res, 403, { error: 'No autorizado.' });
      return;
    }
    sendJson(req, res, 200, getLiveUsers());
    return;
  }

  if (url.pathname === '/api/users/presence' && req.method === 'POST') {
    try {
      const presence = await readJsonBody(req);
      const safePresence = {
        ...presence,
        username: authUser.username,
        fullName: authUser.fullName,
        role: authUser.role,
      };
      const idx = db.users.findIndex((u) => u.username === safePresence.username);
      if (idx >= 0) db.users[idx] = safePresence;
      else db.users.unshift(safePresence);
      saveDb();
      broadcast('users', getLiveUsers(), ['admin', 'coordinacion']);
      sendJson(req, res, 200, { ok: true });
    } catch (err) {
      sendJson(req, res, 400, { error: String(err) });
    }
    return;
  }

  // Configuración electoral global (fecha jornada, veda, retiro automático)
  if (url.pathname === '/api/config' && req.method === 'GET') {
    sendJson(req, res, 200, db.config || DEFAULT_CONFIG);
    return;
  }

  if (url.pathname === '/api/config' && req.method === 'POST') {
    if (authUser.role !== 'admin' && authUser.role !== 'coordinacion') {
      sendJson(req, res, 403, { error: 'Solo administrador o coordinación pueden editar la etapa electoral.' });
      return;
    }
    try {
      const incoming = await readJsonBody(req);
      db.config = { ...(db.config || DEFAULT_CONFIG), ...incoming };
      saveDb();
      broadcast('config', db.config);
      sendJson(req, res, 200, db.config);
    } catch (err) {
      sendJson(req, res, 400, { error: String(err) });
    }
    return;
  }

  // Limpieza manual de fotos huérfanas (solo admin)
  if (url.pathname === '/api/cleanup-orphans' && req.method === 'POST') {
    if (authUser.role !== 'admin') {
      sendJson(req, res, 403, { error: 'Acceso solo para administrador.' });
      return;
    }
    const result = cleanupOrphanPhotos();
    sendJson(req, res, 200, result);
    return;
  }

  // Exportación ZIP completo para Finanzas (admin o coordinación)
  if (url.pathname === '/api/export/finanzas-zip' && req.method === 'GET') {
    if (authUser.role !== 'admin' && authUser.role !== 'coordinacion') {
      sendJson(req, res, 403, { error: 'No autorizado.' });
      return;
    }
    const result = await createFinanzasZip();
    if (!result.ok) {
      sendJson(req, res, 500, { error: result.error });
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${result.filename}"`,
      ...corsHeaders(req),
    });
    const stream = fs.createReadStream(result.zipPath);
    stream.on('close', () => {
      try {
        fs.unlinkSync(result.zipPath);
      } catch {
        // ignorar
      }
    });
    stream.pipe(res);
    return;
  }

  // Tickets de soporte
  if (url.pathname === '/api/tickets' && req.method === 'GET') {
    if (authUser.role !== 'admin' && authUser.role !== 'coordinacion') {
      sendJson(req, res, 403, { error: 'No autorizado.' });
      return;
    }
    sendJson(req, res, 200, db.tickets);
    return;
  }

  if (url.pathname === '/api/tickets' && req.method === 'POST') {
    try {
      const ticket = await readJsonBody(req);
      const safeTicket = {
        ...ticket,
        userName: authUser.fullName,
        role: authUser.role,
      };
      const idx = db.tickets.findIndex((t) => t.id === safeTicket.id);
      if (idx >= 0) db.tickets[idx] = safeTicket;
      else db.tickets.unshift(safeTicket);
      saveDb();
      broadcast('tickets', db.tickets, ['admin', 'coordinacion']);
      sendJson(req, res, 200, { ok: true });
    } catch (err) {
      sendJson(req, res, 400, { error: String(err) });
    }
    return;
  }

  sendJson(req, res, 404, { error: 'Ruta no encontrada' });
});

server.listen(PORT, () => {
  console.log(`Servidor seguro activo en http://localhost:${PORT}`);
  console.log(`Base de datos en: ${DATA_DIR}`);
  console.log(`Respaldos diarios 9:00 PM en: ${BACKUP_DIR}`);
});
