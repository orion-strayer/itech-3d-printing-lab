// 3D Printing Lab log — a small, dependency-free web server.
// Run with:  node server.js   (or double-click start.bat)
// All data lives in ./data as plain files: data/db.json + data/media/*.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, '..', 'data');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DB_FILE = path.join(DATA_DIR, 'db.json');

for (const dir of [DATA_DIR, MEDIA_DIR, BACKUP_DIR]) fs.mkdirSync(dir, { recursive: true });

// ---------- storage ----------

function emptyDb() {
  return { version: 1, printers: [], issues: [], entries: [] };
}

function loadDb() {
  if (!fs.existsSync(DB_FILE)) return emptyDb();
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  try {
    return { ...emptyDb(), ...JSON.parse(raw) };
  } catch (err) {
    // Never silently overwrite a file we couldn't read.
    console.error(`\nCould not parse ${DB_FILE}: ${err.message}`);
    console.error('Restore it from data/backups/ and restart.\n');
    process.exit(1);
  }
}

let db = loadDb();

function saveDb() {
  const json = JSON.stringify(db, null, 2);
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, json);
  // Rename is atomic, so a crash mid-write can't corrupt db.json.
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(tmp, DB_FILE);
      break;
    } catch (err) {
      // Windows can briefly lock files (antivirus, backup tools).
      if (attempt >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  // One snapshot per day for posterity / undo.
  const day = new Date().toISOString().slice(0, 10);
  const backup = path.join(BACKUP_DIR, `db-${day}.json`);
  fs.writeFileSync(backup, json);
}

const newId = () => crypto.randomBytes(6).toString('hex');
const now = () => new Date().toISOString();
const str = (v, max = 20000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const ENTRY_KINDS = ['note', 'tried', 'result', 'fix'];

// ---------- http helpers ----------

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(data);
}

const fail = (res, status, message) => send(res, status, { error: message });

async function readJson(req, limit = 1_000_000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Request too large'), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.gcode': 'text/plain; charset=utf-8',
};

// Serves a file with HTTP Range support (required for video seeking, and for
// any video playback at all in iPhone Safari).
function serveFile(req, res, filePath, { download = false, cache = 'no-cache' } = {}) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return fail(res, 404, 'Not found');
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cache,
      'Last-Modified': stat.mtime.toUTCString(),
    };
    if (download) headers['Content-Disposition'] = 'attachment';

    const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range && stat.size > 0) {
      let start = range[1] === '' ? stat.size - Number(range[2]) : Number(range[1]);
      let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : stat.size - 1;
      start = Math.max(0, start);
      end = Math.min(end, stat.size - 1);
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

// ---------- views of the data ----------

function printerSummary(p) {
  const issues = db.issues.filter((i) => i.printerId === p.id);
  const lastActivity = issues.reduce((max, i) => (i.updatedAt > max ? i.updatedAt : max), p.updatedAt || p.createdAt);
  return { ...p, openIssues: issues.filter((i) => i.status === 'open').length, totalIssues: issues.length, lastActivity };
}

function issueSummary(i) {
  const entries = db.entries.filter((e) => e.issueId === i.id);
  return { ...i, entryCount: entries.length, attachmentCount: entries.reduce((n, e) => n + e.attachments.length, 0) };
}

function touchIssue(issueId) {
  const issue = db.issues.find((i) => i.id === issueId);
  if (issue) issue.updatedAt = now();
}

// ---------- API ----------

async function api(req, res, parts) {
  const [resource, id, sub] = parts;
  const m = req.method;

  // Printers
  if (resource === 'printers' && !id && m === 'GET') {
    const list = db.printers.map(printerSummary).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return send(res, 200, list);
  }
  if (resource === 'printers' && !id && m === 'POST') {
    const body = await readJson(req);
    const name = str(body.name, 200);
    if (!name) return fail(res, 400, 'Printer name is required');
    const p = { id: newId(), name, model: str(body.model, 200), location: str(body.location, 200), notes: str(body.notes), createdAt: now(), updatedAt: now() };
    db.printers.push(p);
    saveDb();
    return send(res, 201, p);
  }
  if (resource === 'printers' && id) {
    const p = db.printers.find((x) => x.id === id);
    if (!p) return fail(res, 404, 'Printer not found');
    if (!sub && m === 'GET') {
      const issues = db.issues.filter((i) => i.printerId === id).map(issueSummary)
        .sort((a, b) => (a.status === b.status ? b.updatedAt.localeCompare(a.updatedAt) : a.status === 'open' ? -1 : 1));
      return send(res, 200, { printer: printerSummary(p), issues });
    }
    if (!sub && m === 'PATCH') {
      const body = await readJson(req);
      if ('name' in body) {
        const name = str(body.name, 200);
        if (!name) return fail(res, 400, 'Printer name is required');
        p.name = name;
      }
      for (const k of ['model', 'location']) if (k in body) p[k] = str(body[k], 200);
      if ('notes' in body) p.notes = str(body.notes);
      p.updatedAt = now();
      saveDb();
      return send(res, 200, p);
    }
    if (sub === 'issues' && m === 'POST') {
      const body = await readJson(req);
      const title = str(body.title, 300);
      if (!title) return fail(res, 400, 'Issue title is required');
      const issue = { id: newId(), printerId: id, title, description: str(body.description), status: 'open', resolution: '', createdAt: now(), updatedAt: now(), resolvedAt: null };
      db.issues.push(issue);
      saveDb();
      return send(res, 201, issue);
    }
  }

  // Issues
  if (resource === 'issues' && id) {
    const issue = db.issues.find((x) => x.id === id);
    if (!issue) return fail(res, 404, 'Issue not found');
    if (!sub && m === 'GET') {
      const printer = db.printers.find((p) => p.id === issue.printerId);
      const entries = db.entries.filter((e) => e.issueId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return send(res, 200, { issue, printer, entries });
    }
    if (!sub && m === 'PATCH') {
      const body = await readJson(req);
      if ('title' in body) {
        const title = str(body.title, 300);
        if (!title) return fail(res, 400, 'Issue title is required');
        issue.title = title;
      }
      if ('description' in body) issue.description = str(body.description);
      if ('resolution' in body) issue.resolution = str(body.resolution);
      if ('status' in body) {
        if (!['open', 'resolved'].includes(body.status)) return fail(res, 400, 'Bad status');
        if (body.status !== issue.status) issue.resolvedAt = body.status === 'resolved' ? now() : null;
        issue.status = body.status;
      }
      issue.updatedAt = now();
      saveDb();
      return send(res, 200, issue);
    }
    if (sub === 'entries' && m === 'POST') {
      const body = await readJson(req);
      const attachments = Array.isArray(body.attachments) ? body.attachments.map(cleanAttachment).filter(Boolean) : [];
      const text = str(body.text);
      if (!text && !attachments.length) return fail(res, 400, 'Write a note or attach a file');
      const entry = { id: newId(), issueId: id, kind: ENTRY_KINDS.includes(body.kind) ? body.kind : 'note', text, attachments, createdAt: now(), updatedAt: now() };
      db.entries.push(entry);
      touchIssue(id);
      saveDb();
      return send(res, 201, entry);
    }
  }

  // Entries
  if (resource === 'entries' && id) {
    const entry = db.entries.find((x) => x.id === id);
    if (!entry) return fail(res, 404, 'Entry not found');
    if (m === 'PATCH') {
      const body = await readJson(req);
      if ('text' in body) entry.text = str(body.text);
      if ('kind' in body && ENTRY_KINDS.includes(body.kind)) entry.kind = body.kind;
      entry.updatedAt = now();
      touchIssue(entry.issueId);
      saveDb();
      return send(res, 200, entry);
    }
    if (m === 'DELETE') {
      // Media files are kept on disk (in data/media) so nothing is ever lost by accident.
      db.entries = db.entries.filter((x) => x.id !== id);
      touchIssue(entry.issueId);
      saveDb();
      return send(res, 200, { ok: true });
    }
  }

  // Uploads: the raw file is the request body, streamed straight to disk,
  // so large phone videos don't need to fit in memory.
  if (resource === 'upload' && m === 'POST') {
    const original = path.basename(decodeURIComponent(String(req.headers['x-filename'] || 'file'))).slice(0, 150);
    const ext = path.extname(original).toLowerCase().replace(/[^.a-z0-9]/g, '');
    const stem = path.basename(original, path.extname(original)).replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').slice(0, 60) || 'file';
    const day = new Date().toISOString().slice(0, 10);
    const file = `${day}_${newId()}_${stem}${ext}`;
    const dest = path.join(MEDIA_DIR, file);
    const tmp = dest + '.part';
    try {
      await pipeline(req, fs.createWriteStream(tmp));
      fs.renameSync(tmp, dest);
    } catch (err) {
      fs.rm(tmp, { force: true }, () => {});
      throw err;
    }
    const size = fs.statSync(dest).size;
    const type = String(req.headers['content-type'] || MIME[ext] || 'application/octet-stream').split(';')[0];
    return send(res, 201, { file, name: original, type, size });
  }

  // Health / info
  if (resource === 'info' && m === 'GET') {
    return send(res, 200, { dataDir: DATA_DIR, printers: db.printers.length, issues: db.issues.length, entries: db.entries.length });
  }

  return fail(res, 404, 'Unknown API route');
}

function cleanAttachment(a) {
  if (!a || typeof a.file !== 'string') return null;
  const file = path.basename(a.file);
  if (!fs.existsSync(path.join(MEDIA_DIR, file))) return null;
  return { file, name: str(a.name, 200) || file, type: str(a.type, 100), size: Number(a.size) || 0 };
}

// ---------- server ----------

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith('/api/')) {
      return await api(req, res, pathname.slice(5).split('/').filter(Boolean));
    }
    if (pathname.startsWith('/media/') && (req.method === 'GET' || req.method === 'HEAD')) {
      const file = path.basename(pathname.slice(7));
      return serveFile(req, res, path.join(MEDIA_DIR, file), { download: url.searchParams.has('download'), cache: 'private, max-age=31536000, immutable' });
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
      const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
      if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return fail(res, 403, 'Forbidden');
      return serveFile(req, res, fs.existsSync(filePath) ? filePath : path.join(PUBLIC_DIR, 'index.html'));
    }
    fail(res, 405, 'Method not allowed');
  } catch (err) {
    console.error(err);
    if (!res.headersSent) fail(res, err.status || 500, err.status ? err.message : 'Server error');
    else res.destroy();
  }
});

// Big videos on slow Wi-Fi can take a while.
server.requestTimeout = 0;
server.headersTimeout = 60_000;

server.listen(PORT, '0.0.0.0', () => {
  const addrs = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  console.log('\n  3D Printing Lab log is running.\n');
  console.log(`  On this computer:  http://localhost:${PORT}`);
  for (const a of addrs) console.log(`  On your phone:     http://${a}:${PORT}   (same Wi-Fi)`);
  console.log(`\n  Data folder: ${DATA_DIR}`);
  console.log('  Leave this window open while you use the app. Ctrl+C to stop.\n');
});
