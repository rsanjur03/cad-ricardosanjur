/**
 * vps-api/server.mjs — Backend Nube ligero para cad.ricardosanjur.com (VPS Contabo)
 * Zero dependencias externas: Node.js 22+ nativo (http + node:crypto + almacenamiento JSON/SQLite).
 * Endpoints:
 *   GET    /api/health
 *   POST   /api/auth/register   { email, password }
 *   POST   /api/auth/login      { email, password }
 *   GET    /api/projects        (Bearer JWT)
 *   POST   /api/projects        (Bearer JWT) -> crea/actualiza proyecto
 *   DELETE /api/projects/:id    (Bearer JWT)
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.DATA_DIR || path.resolve('./data');
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'https://cad.ricardosanjur.com';
const JWT_SECRET =
  process.env.JWT_SECRET ||
  (() => {
    console.warn('[vps-api] WARNING: Using ephemeral JWT_SECRET. Set JWT_SECRET env var in production!');
    return crypto.randomBytes(32).toString('hex');
  })();

fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'cadpro-db.json');

function loadDb() {
  try {
    if (!fs.existsSync(DB_FILE)) return { users: [], projects: [] };
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return { users: [], projects: [] };
  }
}

function saveDb(db) {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored || '').split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  return derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf);
}

function signToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data, origin) {
  const allow =
    ALLOWED_ORIGIN === '*' || origin === ALLOWED_ORIGIN || /^http:\/\/localhost:\d+$/.test(origin || '')
      ? origin || ALLOWED_ORIGIN
      : ALLOWED_ORIGIN;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS'
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {}, origin);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'cad-ricardosanjur-vps-api' }, origin);
    return;
  }

  try {
    // AUTH: Register
    if (req.method === 'POST' && url.pathname === '/api/auth/register') {
      const { email, password } = await readJsonBody(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail.includes('@') || String(password || '').length < 6) {
        sendJson(res, 400, { error: 'Correo válido y contraseña de al menos 6 caracteres requeridos.' }, origin);
        return;
      }
      const db = loadDb();
      if (db.users.some((u) => u.email === cleanEmail)) {
        sendJson(res, 409, { error: 'Ese correo ya está registrado.' }, origin);
        return;
      }
      const user = {
        id: `usr-${crypto.randomUUID()}`,
        email: cleanEmail,
        passwordHash: hashPassword(String(password)),
        createdAt: new Date().toISOString()
      };
      db.users.push(user);
      saveDb(db);
      const token = signToken({ sub: user.id, email: user.email });
      sendJson(res, 201, { token, user: { id: user.id, email: user.email } }, origin);
      return;
    }

    // AUTH: Login
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const { email, password } = await readJsonBody(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      const db = loadDb();
      const user = db.users.find((u) => u.email === cleanEmail);
      if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
        sendJson(res, 401, { error: 'Credenciales inválidas.' }, origin);
        return;
      }
      const token = signToken({ sub: user.id, email: user.email });
      sendJson(res, 200, { token, user: { id: user.id, email: user.email } }, origin);
      return;
    }

    // Protected /api/projects routes
    if (url.pathname.startsWith('/api/projects')) {
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
      const claims = verifyToken(token);
      if (!claims?.sub) {
        sendJson(res, 401, { error: 'Token inválido o expirado.' }, origin);
        return;
      }

      const db = loadDb();

      if (req.method === 'GET' && url.pathname === '/api/projects') {
        const mine = db.projects
          .filter((p) => p.ownerId === claims.sub)
          .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
        sendJson(res, 200, { projects: mine }, origin);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/projects') {
        const body = await readJsonBody(req);
        if (!body?.name || !body?.snapshot) {
          sendJson(res, 400, { error: 'Se requiere name y snapshot.' }, origin);
          return;
        }
        const id = String(body.id || `proj-${crypto.randomUUID()}`);
        const record = {
          id,
          ownerId: claims.sub,
          name: String(body.name).slice(0, 120),
          updatedAt: new Date().toISOString(),
          utmZone: body.utmZone === 18 ? 18 : 17,
          pointCount: Number(body.pointCount) || 0,
          storage: 'cloud',
          snapshot: body.snapshot
        };
        const idx = db.projects.findIndex((p) => p.id === id && p.ownerId === claims.sub);
        if (idx >= 0) db.projects[idx] = record;
        else db.projects.push(record);
        saveDb(db);
        sendJson(res, 200, { project: record }, origin);
        return;
      }

      if (req.method === 'DELETE' && url.pathname.startsWith('/api/projects/')) {
        const id = decodeURIComponent(url.pathname.slice('/api/projects/'.length));
        const before = db.projects.length;
        db.projects = db.projects.filter((p) => !(p.id === id && p.ownerId === claims.sub));
        if (db.projects.length !== before) saveDb(db);
        sendJson(res, 200, { ok: true }, origin);
        return;
      }
    }

    sendJson(res, 404, { error: 'Ruta no encontrada.' }, origin);
  } catch (err) {
    sendJson(res, 500, { error: err?.message || 'Error interno del servidor.' }, origin);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[cad-ricardosanjur vps-api] Listening on http://0.0.0.0:${PORT} (CORS: ${ALLOWED_ORIGIN})`);
});
