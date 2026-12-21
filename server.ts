import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_LEADS = 5000;

interface LeadRecord {
  id: string;
  sessionId: string;
  name: string;
  dob: string;
  sex: string;
  phone: string;
  source: string;
  submittedAt: string;
  updatedAt: string;
  sheetSyncedAt: string | null;
}

interface AdminAuthRecord {
  salt: string;
  hash: string;
  createdAt: string;
}

interface PlanningAuthRecord {
  username: string;
  salt: string;
  hash: string;
  createdAt: string;
}

interface SheetConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
  tabName: string;
  lastSyncedAt: string | null;
}

interface StoreData {
  leads: LeadRecord[];
  adminAuth: AdminAuthRecord | null;
  planningAuth: PlanningAuthRecord | null;
  sheetConfig: SheetConfig | null;
}

function readStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return { leads: [], adminAuth: null, planningAuth: null, sheetConfig: null };
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      leads: Array.isArray(parsed.leads) ? parsed.leads : [],
      adminAuth: parsed.adminAuth && parsed.adminAuth.salt && parsed.adminAuth.hash ? parsed.adminAuth : null,
      planningAuth:
        parsed.planningAuth &&
        parsed.planningAuth.username &&
        parsed.planningAuth.salt &&
        parsed.planningAuth.hash
          ? parsed.planningAuth
          : null,
      sheetConfig: parsed.sheetConfig && parsed.sheetConfig.spreadsheetId ? parsed.sheetConfig : null,
    };
  } catch {
    return { leads: [], adminAuth: null, planningAuth: null, sheetConfig: null };
  }
}

function ensureStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const empty: StoreData = { leads: [], adminAuth: null, planningAuth: null, sheetConfig: null };
    saveStore(empty);
    return empty;
  }
  return readStore();
}

function saveStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

const sessions = new Map<string, number>();
const planningSessions = new Map<string, number>();

function createSessionToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function createPlanningSessionToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  planningSessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function pruneSessionMap(map: Map<string, number>): void {
  const now = Date.now();
  for (const [token, exp] of map.entries()) {
    if (exp <= now) {
      map.delete(token);
    }
  }
}

function verifyBearer(req: Request, res: Response, next: NextFunction): void {
  pruneSessionMap(sessions);
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Vui lòng đăng nhập Admin.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const exp = sessions.get(token);
  if (!token || !exp || exp <= Date.now()) {
    sessions.delete(token);
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.' });
    return;
  }
  next();
}

function verifyPlanningBearer(req: Request, res: Response, next: NextFunction): void {
  pruneSessionMap(planningSessions);
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để vào Hoạch định Tài chính.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const exp = planningSessions.get(token);
  if (!token || !exp || exp <= Date.now()) {
    planningSessions.delete(token);
    res.status(401).json({ error: 'Phiên đăng nhập Hoạch định đã hết hạn, vui lòng đăng nhập lại.' });
    return;
  }
  next();
}

function sha256Equal(a: string, b: string): boolean {
  const da = crypto.createHash('sha256').update(a, 'utf8').digest();
  const db = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(da, db);
}

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyScryptPassword(password: string, auth: { salt: string; hash: string }): boolean {
  const derived = crypto.scryptSync(password, auth.salt, 64);
  const stored = Buffer.from(auth.hash, 'hex');
  if (derived.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, stored);
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function normalizeUsername(raw: string): string {
  return raw.replace(/\s+/g, '').trim().toLowerCase();
}

function getEnvPlanningCredentials(): { username: string; password: string } | null {
  const username = normalizeUsername(process.env.PLANNING_USERNAME || '');
  const password = (process.env.PLANNING_PASSWORD || '').trim();
  if (!username || !password) return null;
  return { username, password };
}

const PROTECTED_HTML_URL = '/assets/aistudio/Hoach_dinh_tai_chinh_6611add4.html';
const PROTECTED_HTML_FILE = IS_PROD
  ? path.resolve(__dirname, 'dist', 'assets', 'aistudio', 'Hoach_dinh_tai_chinh_6611add4.html')
  : path.resolve(__dirname, 'public', 'assets', 'aistudio', 'Hoach_dinh_tai_chinh_6611add4.html');

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeCsvCell(value: string): string {
  const neutralized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

// Simple in-memory rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(keyPrefix: string, maxReq: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxReq) {
      res.status(429).json({ error: 'Thao tác quá nhanh, vui lòng thử lại sau ít phút.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

const ALLOWED_SEX = new Set(['', 'Nam', 'Nữ', 'Khác']);
const ALLOWED_SOURCE = new Set(['trang-chu', 'nhap-lieu', 'xem-ket-qua']);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// Block direct unauthenticated URL access to the inner planning HTML asset (including encoded/case variants)
app.use((req: Request, res: Response, next: NextFunction) => {
  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    res.status(400).json({ error: 'Đường dẫn không hợp lệ.' });
    return;
  }
  const normalized = path.posix.normalize(decodedPath).toLowerCase();
  if (normalized === PROTECTED_HTML_URL.toLowerCase()) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để xem nội dung Hoạch định Tài chính.' });
    return;
  }
  next();
});

// Planning login status
app.get('/api/planning/status', (_req: Request, res: Response) => {
  const envCreds = getEnvPlanningCredentials();
  const store = readStore();
  res.json({
    envManaged: Boolean(envCreds),
    needsSetup: !envCreds && !store.planningAuth,
  });
});

// One-time planning credential claim when env vars are not configured
app.post('/api/planning/setup', rateLimit('planning-setup', 10, 60_000), (req: Request, res: Response) => {
  if (getEnvPlanningCredentials()) {
    res.status(409).json({
      error: 'Tài khoản Hoạch định đang được quản lý qua biến môi trường hệ thống.',
    });
    return;
  }
  const store = ensureStore();
  if (store.planningAuth) {
    res.status(409).json({ error: 'Tài khoản Hoạch định đã được thiết lập trước đó.' });
    return;
  }
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const rawUsername = cleanText(body.username, 80);
  const username = normalizeUsername(rawUsername);
  const password = typeof body.password === 'string' ? body.password : '';

  if (username.length < 3 || username.length > 64) {
    res.status(400).json({ error: 'Tên đăng nhập phải từ 3 đến 64 ký tự.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Mật khẩu phải từ 6 đến 128 ký tự.' });
    return;
  }

  const { salt, hash } = hashPassword(password);
  store.planningAuth = {
    username,
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  saveStore(store);
  const token = createPlanningSessionToken();
  res.status(201).json({ ok: true, token });
});

// Planning login
app.post('/api/planning/login', rateLimit('planning-login', 15, 60_000), (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const rawUsername = cleanText(body.username, 80);
  const username = normalizeUsername(rawUsername);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password || password.length > 128) {
    res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' });
    return;
  }

  const envCreds = getEnvPlanningCredentials();
  const store = ensureStore();

  let valid = false;
  if (envCreds) {
    const userOk = sha256Equal(username, envCreds.username);
    const passOk = sha256Equal(password, envCreds.password);
    valid = userOk && passOk;
  } else if (store.planningAuth) {
    const userOk = sha256Equal(username, store.planningAuth.username);
    const passOk = verifyScryptPassword(password, store.planningAuth);
    valid = userOk && passOk;
  } else {
    res.status(409).json({ error: 'Chưa thiết lập tài khoản đăng nhập Hoạch định.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
    return;
  }

  const token = createPlanningSessionToken();
  res.json({ ok: true, token });
});

app.post('/api/planning/logout', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    planningSessions.delete(authHeader.slice(7).trim());
  }
  res.json({ ok: true });
});

// Authenticated endpoint serving the untouched original financial planning HTML
app.get('/api/planning/content', verifyPlanningBearer, (_req: Request, res: Response) => {
  try {
    const fallbackPath = path.resolve(__dirname, 'public', 'assets', 'aistudio', 'Hoach_dinh_tai_chinh_6611add4.html');
    const targetPath = fs.existsSync(PROTECTED_HTML_FILE) ? PROTECTED_HTML_FILE : fallbackPath;
    if (!fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Không tìm thấy nội dung Hoạch định Tài chính.' });
      return;
    }
    const html = fs.readFileSync(targetPath, 'utf8');
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Planning-Content', '1');
    res.send(html);
  } catch {
    res.status(500).json({ error: 'Không thể tải nội dung Hoạch định Tài chính.' });
  }
});

// Lead submission endpoint (called automatically when authenticated user enters info in the original HTML)
app.post('/api/leads', verifyPlanningBearer, rateLimit('leads', 60, 60_000), (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const rawSessionId = cleanText(body.sessionId, 80);
  const sessionId = /^[a-zA-Z0-9_-]{8,80}$/.test(rawSessionId) ? rawSessionId : crypto.randomUUID();
  const name = cleanText(body.name, 120);
  const rawDob = cleanText(body.dob, 20);
  const dob = /^\d{4}-\d{2}-\d{2}$/.test(rawDob) ? rawDob : '';
  const rawSex = cleanText(body.sex, 20);
  const sex = ALLOWED_SEX.has(rawSex) ? rawSex : '';
  const rawPhone = cleanText(body.phone, 30);
  const phone = rawPhone.replace(/[^0-9+\s.-]/g, '').slice(0, 25);
  const rawSource = cleanText(body.source, 30);
  const source = ALLOWED_SOURCE.has(rawSource) ? rawSource : 'trang-chu';

  if (!name && !dob && !sex && !phone) {
    res.status(400).json({ error: 'Thiếu thông tin người dùng.' });
    return;
  }

  const store = ensureStore();
  const nowIso = new Date().toISOString();
  const existingIdx = store.leads.findIndex((item) => item.sessionId === sessionId);

  if (existingIdx >= 0) {
    const current = store.leads[existingIdx];
    const nextName = name || current.name;
    const nextDob = dob || current.dob;
    const nextSex = sex || current.sex;
    const nextPhone = phone || current.phone;

    const changed =
      nextName !== current.name ||
      nextDob !== current.dob ||
      nextSex !== current.sex ||
      nextPhone !== current.phone;

    if (!changed) {
      res.json({ ok: true, id: current.id, updatedAt: current.updatedAt, unchanged: true });
      return;
    }

    const updated: LeadRecord = {
      ...current,
      name: nextName,
      dob: nextDob,
      sex: nextSex,
      phone: nextPhone,
      source,
      updatedAt: nowIso,
      sheetSyncedAt: null,
    };
    store.leads[existingIdx] = updated;
    saveStore(store);
    res.json({ ok: true, id: updated.id, updatedAt: updated.updatedAt });
    return;
  }

  if (store.leads.length >= MAX_LEADS) {
    store.leads = store.leads.slice(-(MAX_LEADS - 1));
  }

  const newLead: LeadRecord = {
    id: crypto.randomUUID(),
    sessionId,
    name,
    dob,
    sex,
    phone,
    source,
    submittedAt: nowIso,
    updatedAt: nowIso,
    sheetSyncedAt: null,
  };
  store.leads.push(newLead);
  saveStore(store);
  res.status(201).json({ ok: true, id: newLead.id, updatedAt: newLead.updatedAt });
});

// Admin auth status
app.get('/api/admin/status', (_req: Request, res: Response) => {
  const envPass = getEnvPasscode();
  const store = readStore();
  res.json({
    envManaged: Boolean(envPass),
    needsSetup: !envPass && !store.adminAuth,
  });
});

// One-time admin password claim when ADMIN_PASSCODE env var is not configured
app.post('/api/admin/setup', rateLimit('admin-setup', 10, 60_000), (req: Request, res: Response) => {
  if (getEnvPasscode()) {
    res.status(409).json({ error: 'Mật khẩu Admin đang được quản lý qua biến môi trường hệ thống.' });
    return;
  }
  const store = ensureStore();
  if (store.adminAuth) {
    res.status(409).json({ error: 'Mật khẩu Admin đã được thiết lập trước đó.' });
    return;
  }
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Mật khẩu phải từ 6 đến 128 ký tự.' });
    return;
  }
  const { salt, hash } = hashPassword(password);
  store.adminAuth = { salt, hash, createdAt: new Date().toISOString() };
  saveStore(store);
  const token = createSessionToken();
  res.status(201).json({ ok: true, token });
});

// Admin login
app.post('/api/admin/login', rateLimit('admin-login', 15, 60_000), (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || password.length > 128) {
    res.status(400).json({ error: 'Vui lòng nhập mật khẩu.' });
    return;
  }

  const envPass = getEnvPasscode();
  const store = ensureStore();

  let valid = false;
  if (envPass) {
    valid = sha256Equal(password, envPass);
  } else if (store.adminAuth) {
    valid = verifyScryptPassword(password, store.adminAuth);
  } else {
    res.status(409).json({ error: 'Chưa thiết lập mật khẩu Admin.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Mật khẩu Admin không đúng.' });
    return;
  }

  const token = createSessionToken();
  res.json({ ok: true, token });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    sessions.delete(authHeader.slice(7).trim());
  }
  res.json({ ok: true });
});

// Protected admin endpoints
app.get('/api/admin/leads', verifyBearer, (_req: Request, res: Response) => {
  const store = ensureStore();
  const sorted = [...store.leads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({
    leads: sorted,
    total: sorted.length,
    sheetConfig: store.sheetConfig,
  });
});

app.delete('/api/admin/leads/:id', verifyBearer, (req: Request, res: Response) => {
  const id = cleanText(req.params.id, 80);
  const store = ensureStore();
  const before = store.leads.length;
  store.leads = store.leads.filter((item) => item.id !== id);
  if (store.leads.length === before) {
    res.status(404).json({ error: 'Không tìm thấy dòng dữ liệu.' });
    return;
  }
  saveStore(store);
  res.json({ ok: true });
});

app.delete('/api/admin/leads', verifyBearer, (_req: Request, res: Response) => {
  const store = ensureStore();
  store.leads = [];
  saveStore(store);
  res.json({ ok: true });
});

app.post('/api/admin/sheet-config', verifyBearer, (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const spreadsheetId = cleanText(body.spreadsheetId, 120);
  const sheetTitle = cleanText(body.sheetTitle, 160) || 'Google Sheet';
  const tabName = cleanText(body.tabName, 100) || 'Sheet1';
  const rawUrl = cleanText(body.spreadsheetUrl, 300);

  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(spreadsheetId)) {
    res.status(400).json({ error: 'Mã Google Sheet không hợp lệ.' });
    return;
  }

  let spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' && parsed.hostname === 'docs.google.com') {
        spreadsheetUrl = parsed.toString();
      }
    } catch {
      // Keep safe canonical URL
    }
  }

  const store = ensureStore();
  store.sheetConfig = {
    spreadsheetId,
    spreadsheetUrl,
    sheetTitle,
    tabName,
    lastSyncedAt: store.sheetConfig?.spreadsheetId === spreadsheetId ? store.sheetConfig.lastSyncedAt : null,
  };
  saveStore(store);
  res.json({ ok: true, sheetConfig: store.sheetConfig });
});

app.post('/api/admin/leads/mark-synced', verifyBearer, (req: Request, res: Response) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const items = Array.isArray(body.items) ? body.items : [];
  const syncMap = new Map<string, string>();
  for (const item of items) {
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const id = cleanText(rec.id, 80);
      const updatedAt = cleanText(rec.updatedAt, 40);
      if (id && updatedAt) {
        syncMap.set(id, updatedAt);
      }
    }
  }

  const store = ensureStore();
  const syncedAt = new Date().toISOString();
  let updatedCount = 0;
  for (const lead of store.leads) {
    const expected = syncMap.get(lead.id);
    if (expected && lead.updatedAt === expected) {
      lead.sheetSyncedAt = syncedAt;
      updatedCount += 1;
    }
  }
  if (store.sheetConfig) {
    store.sheetConfig.lastSyncedAt = syncedAt;
  }
  saveStore(store);
  res.json({ ok: true, updatedCount, syncedAt, sheetConfig: store.sheetConfig });
});

app.get('/api/admin/leads/export', verifyBearer, (_req: Request, res: Response) => {
  const store = ensureStore();
  const sorted = [...store.leads].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  const headers = ['STT', 'Họ và tên', 'Ngày tháng năm sinh', 'Giới tính', 'Số điện thoại', 'Thời gian nhập', 'Cập nhật lúc', 'Nguồn', 'Đã đồng bộ Sheet'];
  const lines = [headers.map(sanitizeCsvCell).join(',')];

  sorted.forEach((lead, idx) => {
    const row = [
      String(idx + 1),
      lead.name,
      lead.dob,
      lead.sex,
      lead.phone,
      new Date(lead.submittedAt).toLocaleString('vi-VN'),
      new Date(lead.updatedAt).toLocaleString('vi-VN'),
      lead.source,
      lead.sheetSyncedAt ? new Date(lead.sheetSyncedAt).toLocaleString('vi-VN') : 'Chưa',
    ];
    lines.push(row.map(sanitizeCsvCell).join(','));
  });

  const csvBody = '\uFEFF' + lines.join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="danh-sach-khach-hang.csv"');
  res.send(csvBody);
});

async function start(): Promise<void> {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
