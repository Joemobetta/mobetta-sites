// Mobetta Sites — local preview server (plain Node, no packages).
// Serves public/ and handles POST /api/lead and POST /api/admin with the same
// request and reply shapes as the Cloudflare Pages Functions in functions/api/.
//
//   node server.mjs            -> http://localhost:3003
//   ADMIN_PASSCODE=... node server.mjs
//
// Leads are saved to .data/leads.json. If ADMIN_PASSCODE is not set, the local
// preview passcode is "mobetta-preview" (local only; Cloudflare requires the secret).

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, '.data');
const LEADS_FILE = path.join(DATA_DIR, 'leads.json');

const PORT = Number(process.env.PORT || 3003);
const HOST = process.env.HOST || '0.0.0.0';
const LOCAL_PASSCODE = process.env.ADMIN_PASSCODE || 'mobetta-preview';
const MAX_BODY = 64 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

function json(res, status, data, extraHeaders) {
  const body = JSON.stringify(data);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  }, extraHeaders || {}));
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try {
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : {};
  } catch (_) {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  return text.length > max ? text.slice(0, max + 1) : text;
}

function oneLine(value, max) {
  return String(value || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

async function loadLeads() {
  try {
    const raw = await fsp.readFile(LEADS_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (_) {
    return [];
  }
}

async function saveLeads(leads) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.writeFile(LEADS_FILE, JSON.stringify(leads, null, 2));
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

async function handleLead(req, res) {
  const body = await readJson(req);
  const startedAt = Number(body._ts || 0);
  const honeypot = String(body._hp || '').trim();
  if (honeypot !== '' || !Number.isFinite(startedAt) || startedAt <= 0 || Date.now() - startedAt < 1000) {
    return json(res, 200, { ok: true, id: null });
  }

  const business = cleanText(body.business, 120);
  const what = cleanText(body.what, 500);
  const city = cleanText(body.city, 100);
  const phone = cleanText(body.phone, 30);
  const email = cleanText(body.email, 254).toLowerCase();
  const services = cleanText(body.services, 1000);
  const currentSite = oneLine(body.currentSite, 200);

  if (!business || business.length > 120) return json(res, 400, { ok: false, error: 'Enter your business name.', field: 'business' });
  if (!what || what.length > 500) return json(res, 400, { ok: false, error: 'Tell us what you do (500 characters max).', field: 'what' });
  if (!city || city.length > 100) return json(res, 400, { ok: false, error: 'Enter your city or town.', field: 'city' });
  const digits = phone.replace(/\D/g, '');
  if (!/^[0-9+(). \-xX]+$/.test(phone) || phone.length > 30 || digits.length < 7) {
    return json(res, 400, { ok: false, error: 'Enter a valid phone number.', field: 'phone' });
  }
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(res, 400, { ok: false, error: 'Enter a valid email address.', field: 'email' });
  }
  if (services.length > 1000) return json(res, 400, { ok: false, error: 'Services are too long (1000 characters max).', field: 'services' });

  const now = new Date();
  const id = now.getTime().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
  const lead = {
    id,
    business,
    what,
    city,
    phone,
    email,
    services: services || '',
    currentSite: currentSite || '',
    done: false,
    createdAt: now.toISOString()
  };

  const leads = await loadLeads();
  leads.unshift(lead);
  await saveLeads(leads);
  return json(res, 200, { ok: true, id });
}

async function handleAdmin(req, res) {
  const body = await readJson(req);
  if (!safeEqual(String(body.passcode || ''), LOCAL_PASSCODE)) {
    return json(res, 401, { ok: false, error: 'Wrong passcode.' });
  }
  const action = String(body.action || 'list');
  const leads = await loadLeads();

  if (action === 'list') {
    return json(res, 200, { ok: true, leads });
  }
  if (action === 'update') {
    const lead = leads.find((item) => item.id === body.id);
    if (!lead) return json(res, 404, { ok: false, error: 'Request not found.' });
    lead.done = Boolean(body.done);
    await saveLeads(leads);
    return json(res, 200, { ok: true });
  }
  if (action === 'delete') {
    const next = leads.filter((item) => item.id !== body.id);
    if (next.length === leads.length) return json(res, 404, { ok: false, error: 'Request not found.' });
    await saveLeads(next);
    return json(res, 200, { ok: true });
  }
  return json(res, 400, { ok: false, error: 'Unknown action.' });
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end('Method not allowed');
  }

  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  else if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
  else if (rel.endsWith('/')) rel += 'index.html';

  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      const indexPath = path.join(filePath, 'index.html');
      stat = await fsp.stat(indexPath);
      return sendFile(req, res, indexPath, stat);
    }
  } catch (_) {
    const notFound = path.join(PUBLIC_DIR, '404.html');
    if (fs.existsSync(notFound)) {
      const st = await fsp.stat(notFound);
      res.statusCode = 404;
      return sendFile(req, res, notFound, st, 404);
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  return sendFile(req, res, filePath, stat);
}

function sendFile(req, res, filePath, stat, forceStatus) {
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
  };
  if (filePath.includes(`${path.sep}admin.html`)) headers['X-Robots-Tag'] = 'noindex, nofollow';
  res.writeHead(forceStatus || 200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (pathname === '/api/lead') {
      if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Method not allowed.' }, { Allow: 'POST' });
      return await handleLead(req, res);
    }
    if (pathname === '/api/admin') {
      if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Method not allowed.' }, { Allow: 'POST' });
      return await handleAdmin(req, res);
    }
    return await serveStatic(req, res, pathname);
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    if (status === 413) return json(res, 413, { ok: false, error: 'Request is too large.' });
    if (status === 400) return json(res, 400, { ok: false, error: 'Invalid request.' });
    console.error('server error', err);
    return json(res, 500, { ok: false, error: 'Server error.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Mobetta Sites preview: http://localhost:${PORT}`);
  console.log(`Admin: http://localhost:${PORT}/admin`);
  if (!process.env.ADMIN_PASSCODE) {
    console.log('Local admin passcode: mobetta-preview (set ADMIN_PASSCODE to change it)');
  }
});
