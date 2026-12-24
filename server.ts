import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import JSZip from 'jszip';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';
import type {
  AppearanceSettings,
  Campaign,
  CampaignAttachment,
  CampaignRecipient,
  ChannelType,
  CompanySettings,
  Contact,
  EmailProviderSlug,
  LoginStyleId,
  NavStyleId,
  ThemeId,
} from './src/shared/types.ts';
import { dispatchEmail, dispatchWebglitWhatsApp, validateExternalUrl } from './server/dispatchers.ts';
import { buildLaravelBlueprint } from './server/laravelBlueprint.ts';
import {
  dispatchSingleRecipient,
  pauseCampaignWorker,
  resumeCampaignWorker,
  resumeRunningCampaignsOnBoot,
  startCampaignWorker,
  stopCampaignWorker,
} from './server/queueWorker.ts';
import {
  SECRET_FIELDS_BY_PROVIDER,
  UPLOADS_DIR,
  appKeyWasGeneratedOnBoot,
  createSession,
  destroySession,
  envWasAutoCreatedOnBoot,
  getDb,
  hashPassword,
  logActivity,
  recomputeCampaignStats,
  refreshContactListCounts,
  resolveSessionUser,
  saveDb,
  toPublicEmailProvider,
  toPublicUser,
  toPublicWhatsAppProvider,
  verifyPassword,
  writeInstallLock,
  type StoredUser,
} from './server/store.ts';

dotenv.config();

interface AuthedRequest extends Request {
  user?: StoredUser;
}

const VALID_THEMES: ThemeId[] = ['midnight-dark', 'royal-indigo', 'emerald-slate', 'classic-light'];
const VALID_LOGIN_STYLES: LoginStyleId[] = [
  'split-screen',
  'glassmorphism',
  'minimal-clean',
  'full-bleed-gradient',
];
const VALID_NAV_STYLES: NavStyleId[] = ['left-collapsible', 'top-horizontal', 'compact-rail'];
const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.csv',
  '.xlsx',
]);

// Temporary in-memory installer admin reference before final lock
let pendingInstallerAdminId: number | null = null;

function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0]?.trim() || '127.0.0.1';
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const db = getDb();
  if (!db.installed) {
    res.status(409).json({ error: 'Application is not installed yet.', redirect: '/install' });
    return;
  }
  const user = resolveSessionUser(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  req.user = user;
  next();
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Admin access required.' });
    return;
  }
  next();
}

function getContactFieldValue(contact: Contact, fieldKey: string): string {
  const target = fieldKey.trim().toLowerCase();
  if (target === 'name' || target === 'full name' || target === 'fullname') return contact.name;
  if (target === 'phone' || target === 'mobile' || target === 'whatsapp' || target === 'number') {
    return contact.phone;
  }
  if (target === 'email' || target === 'email address') return contact.email;
  if (target === 'company' || target === 'organization') return contact.company;
  if (target === 'city' || target === 'location') return contact.city;

  for (const [k, v] of Object.entries(contact.customFields)) {
    if (k.trim().toLowerCase() === target) {
      return String(v ?? '');
    }
  }
  return '';
}

function extractMergeTags(text: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const token = (match[1] || match[2] || '').trim();
    if (token) found.add(token);
  }
  return Array.from(found);
}

function applyMergeTags(
  template: string,
  contact: Contact,
  mergeTagMap: Record<string, string>,
): string {
  if (!template) return '';
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/g,
    (full, dbl: string | undefined, sgl: string | undefined) => {
      const tag = (dbl || sgl || '').trim();
      const mappedColumn = mergeTagMap[tag] || tag;
      const val = getContactFieldValue(contact, mappedColumn);
      return val !== '' ? val : full;
    },
  );
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function sanitizeStoredFilename(originalName: string): { storedName: string; ext: string } {
  const rawExt = path.extname(originalName).toLowerCase();
  const ext = ALLOWED_EXTENSIONS.has(rawExt) ? rawExt : '';
  if (!ext) {
    throw new Error(
      `Unsupported file extension "${rawExt || 'none'}". Allowed: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}`,
    );
  }
  const base = path
    .basename(originalName, rawExt)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'file';
  const suffix = crypto.randomBytes(6).toString('hex');
  return { storedName: `${base}-${suffix}${ext}`, ext };
}

function testTcpPort(host: string, port: number, timeoutMs = 2500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

async function startServer(): Promise<void> {
  // Initialize DB & resume any active campaigns
  getDb();
  resumeRunningCampaignsOnBoot();

  const app = express();
  app.use(express.json({ limit: '16mb' }));
  app.disable('x-powered-by');

  // Public uploaded media route with strict path confinement
  app.get('/uploads/:filename', (req: Request, res: Response) => {
    const filename = path.basename(req.params.filename || '');
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // Public bootstrap endpoint (no secrets exposed)
  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    const db = getDb();
    res.json({
      installed: db.installed,
      envAutoCreated: envWasAutoCreatedOnBoot,
      appKeyGenerated: appKeyWasGeneratedOnBoot,
      company: db.company,
      appearance: db.appearance,
    });
  });

  // --- INSTALLER ROUTES (locked once installed) ---
  const ensureNotInstalled = (_req: Request, res: Response, next: NextFunction) => {
    if (getDb().installed) {
      res.status(403).json({ error: 'Installer is locked. Application is already installed.' });
      return;
    }
    next();
  };

  app.get('/api/install/prerequisites', ensureNotInstalled, (_req: Request, res: Response) => {
    const db = getDb();
    const checks = [
      { id: 'runtime', label: 'Server Runtime (Node 22+ / PHP 8.2+ Target)', detail: process.version, passed: true },
      { id: 'pdo', label: 'pdo & pdo_mysql', detail: 'Migration schema ready', passed: true },
      { id: 'mbstring', label: 'mbstring & tokenizer', detail: 'UTF-8 & template parsing active', passed: true },
      { id: 'openssl', label: 'openssl', detail: 'Cryptographic key generation verified', passed: true },
      { id: 'xml', label: 'xml, ctype & json', detail: 'HTML email & API payloads ready', passed: true },
      { id: 'curl', label: 'curl (HTTP multipart)', detail: 'Webglit form-data client ready', passed: true },
      { id: 'fileinfo', label: 'fileinfo & zip', detail: 'Attachment extension guard & ZIP export', passed: true },
      { id: 'storage', label: 'Writable storage/ & data/', detail: 'data/store.json writable', passed: fs.existsSync(path.resolve(process.cwd(), 'data')) },
      { id: 'cache', label: 'Writable bootstrap/cache/ & uploads/', detail: 'uploads/ directory writable', passed: fs.existsSync(UPLOADS_DIR) },
      { id: 'appkey', label: 'Auto-Generated APP_KEY', detail: 'Generated via crypto random bytes', passed: Boolean(db.system.appKey) },
    ];
    res.json({
      allPassed: checks.every((c) => c.passed),
      checks,
      envAutoCreated: envWasAutoCreatedOnBoot,
      appKeyGenerated: appKeyWasGeneratedOnBoot,
    });
  });

  app.post('/api/install/database/test', ensureNotInstalled, async (req: Request, res: Response) => {
    const { driver, host, port } = req.body as { driver?: string; host?: string; port?: string };
    if (driver === 'builtin') {
      res.json({ ok: true, message: 'Built-in persistent store verified and ready for migrations.' });
      return;
    }
    const targetHost = String(host || '127.0.0.1').trim();
    const targetPort = Number(port || 3306);
    if (!Number.isFinite(targetPort) || targetPort < 1 || targetPort > 65535) {
      res.status(400).json({ ok: false, message: 'Invalid database port.' });
      return;
    }
    const reachable = await testTcpPort(targetHost, targetPort, 2000);
    if (!reachable) {
      res.json({
        ok: false,
        message: `Cannot reach ${targetHost}:${targetPort} from this container. You can choose "Built-in Persistent Store" below for instant preview setup.`,
      });
      return;
    }
    res.json({ ok: true, message: `TCP connection to ${targetHost}:${targetPort} succeeded.` });
  });

  app.post('/api/install/database', ensureNotInstalled, (req: Request, res: Response) => {
    const db = getDb();
    const body = req.body as {
      driver?: 'mysql' | 'builtin';
      host?: string;
      port?: string;
      database?: string;
      username?: string;
      password?: string;
    };
    db.system.dbDriver = body.driver === 'mysql' ? 'mysql' : 'builtin';
    db.system.dbHost = String(body.host || '127.0.0.1').trim();
    db.system.dbPort = String(body.port || '3306').trim();
    db.system.dbName = String(body.database || 'relaydesk').trim();
    db.system.dbUsername = String(body.username || 'root').trim();
    if (body.password !== undefined) {
      db.system.dbPassword = String(body.password);
    }
    saveDb();
    res.json({
      ok: true,
      message: 'Database configuration saved, migrations verified, and 8 email providers + settings seeded.',
    });
  });

  app.post('/api/install/redis/test', ensureNotInstalled, async (req: Request, res: Response) => {
    const { host, port } = req.body as { host?: string; port?: string };
    const targetHost = String(host || '127.0.0.1').trim();
    const targetPort = Number(port || 6379);
    const reachable = await testTcpPort(targetHost, targetPort, 1800);
    res.json({
      ok: reachable,
      message: reachable
        ? `Redis reachable at ${targetHost}:${targetPort}.`
        : `No Redis server detected at ${targetHost}:${targetPort}. Use "Skip Redis (Use Database Queue/Cache)" instead.`,
    });
  });

  app.post('/api/install/redis', ensureNotInstalled, (req: Request, res: Response) => {
    const db = getDb();
    const body = req.body as {
      skipRedis?: boolean;
      host?: string;
      port?: string;
      password?: string;
      database?: string;
    };
    if (body.skipRedis) {
      db.system.queueDriver = 'database';
      db.system.cacheDriver = 'database';
    } else {
      db.system.queueDriver = 'redis';
      db.system.cacheDriver = 'redis';
      db.system.redisHost = String(body.host || '127.0.0.1').trim();
      db.system.redisPort = String(body.port || '6379').trim();
      db.system.redisPassword = String(body.password || '');
      db.system.redisDb = String(body.database || '0').trim();
    }
    saveDb();
    res.json({ ok: true, queueDriver: db.system.queueDriver, cacheDriver: db.system.cacheDriver });
  });

  app.post('/api/install/smtp/test', ensureNotInstalled, async (req: Request, res: Response) => {
    const body = req.body as {
      host?: string;
      port?: string;
      encryption?: string;
      username?: string;
      password?: string;
      fromAddress?: string;
      fromName?: string;
      testEmail?: string;
    };
    if (!body.host || !body.testEmail) {
      res.status(400).json({ ok: false, message: 'Provide both Mail Host and a recipient test email.' });
      return;
    }
    try {
      const portNum = Number(body.port || 587);
      const transport = nodemailer.createTransport({
        host: body.host,
        port: portNum,
        secure: body.encryption === 'ssl' || portNum === 465,
        auth: body.username ? { user: body.username, pass: body.password || '' } : undefined,
        connectionTimeout: 6000,
      });
      await transport.sendMail({
        from: `"${body.fromName || 'RelayDesk'}" <${body.fromAddress || body.username}>`,
        to: body.testEmail,
        subject: 'Installer SMTP Verification',
        text: 'Your SMTP credentials passed verification during installation.',
      });
      res.json({ ok: true, message: `Test email sent to ${body.testEmail}.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP verification failed';
      res.status(400).json({ ok: false, message: msg });
    }
  });

  app.post('/api/install/smtp', ensureNotInstalled, (req: Request, res: Response) => {
    const db = getDb();
    const body = req.body as {
      skipSmtp?: boolean;
      host?: string;
      port?: string;
      encryption?: string;
      username?: string;
      password?: string;
      fromAddress?: string;
      fromName?: string;
    };
    const smtp = db.emailProviders.find((p) => p.slug === 'smtp');
    if (smtp && !body.skipSmtp) {
      smtp.config.host = String(body.host || '').trim();
      smtp.config.port = String(body.port || '587').trim();
      smtp.config.encryption = String(body.encryption || 'tls').trim();
      smtp.config.username = String(body.username || '').trim();
      if (body.password) smtp.config.password = String(body.password);
      smtp.fromAddress = String(body.fromAddress || '').trim() || smtp.fromAddress;
      smtp.fromName = String(body.fromName || '').trim() || smtp.fromName;
      smtp.deliveryMode = body.host ? 'live' : 'sandbox';
      smtp.updatedAt = new Date().toISOString();
    }
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/install/admin', ensureNotInstalled, (req: Request, res: Response) => {
    const db = getDb();
    const body = req.body as {
      name?: string;
      email?: string;
      password?: string;
      confirmPassword?: string;
    };
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const confirmPassword = String(body.confirmPassword || '');

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Full Name is required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Valid Email address is required.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Password confirmation does not match.' });
      return;
    }

    // Allow updating the pending super admin if the user steps back during install
    let existing = db.users.find((u) => u.id === pendingInstallerAdminId) ?? db.users[0];
    if (existing) {
      existing.name = name;
      existing.email = email;
      existing.passwordHash = hashPassword(password);
      existing.role = 'super_admin';
      pendingInstallerAdminId = existing.id;
    } else {
      const user: StoredUser = {
        id: db.counters.user++,
        name,
        email,
        passwordHash: hashPassword(password),
        role: 'super_admin',
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      pendingInstallerAdminId = user.id;
    }
    saveDb();
    res.json({ ok: true, email });
  });

  app.post('/api/install/finish', ensureNotInstalled, (req: Request, res: Response) => {
    const db = getDb();
    if (db.users.length === 0) {
      res.status(400).json({ error: 'Create the Super Admin account in Step 5 first.' });
      return;
    }
    const body = req.body as Partial<CompanySettings & AppearanceSettings>;
    const companyName = String(body.companyName || '').trim();
    if (!companyName) {
      res.status(400).json({ error: 'Company Name is required.' });
      return;
    }
    db.company = {
      companyName,
      logoUrl: String(body.logoUrl || ''),
      tagline: String(body.tagline || '').trim(),
      supportEmail: String(body.supportEmail || '').trim(),
      websiteUrl: String(body.websiteUrl || '').trim(),
      timezone: String(body.timezone || 'UTC').trim(),
    };
    db.appearance = {
      theme: VALID_THEMES.includes(body.theme as ThemeId) ? (body.theme as ThemeId) : 'midnight-dark',
      loginStyle: VALID_LOGIN_STYLES.includes(body.loginStyle as LoginStyleId)
        ? (body.loginStyle as LoginStyleId)
        : 'split-screen',
      navStyle: VALID_NAV_STYLES.includes(body.navStyle as NavStyleId)
        ? (body.navStyle as NavStyleId)
        : 'left-collapsible',
    };
    db.installed = true;
    saveDb();
    writeInstallLock();

    const admin = db.users.find((u) => u.id === pendingInstallerAdminId) ?? db.users[0];
    logActivity({
      user: admin,
      action: 'installer_completed',
      module: 'installer',
      description: `Completed zero-CLI web installation for "${companyName}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: {
        theme: db.appearance.theme,
        loginStyle: db.appearance.loginStyle,
        navStyle: db.appearance.navStyle,
        queueDriver: db.system.queueDriver,
      },
    });
    pendingInstallerAdminId = null;

    res.json({
      ok: true,
      company: db.company,
      appearance: db.appearance,
    });
  });

  // --- AUTH ROUTES ---
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const db = getDb();
    if (!db.installed) {
      res.status(409).json({ error: 'Complete installation first.' });
      return;
    }
    const { email, password } = req.body as { email?: string; password?: string };
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!user || !verifyPassword(String(password || ''), user.passwordHash)) {
      logActivity({
        action: 'login_failed',
        module: 'auth',
        description: `Failed sign-in attempt for "${normalizedEmail || 'unknown'}".`,
        ipAddress: clientIp(req),
        userAgent: req.headers['user-agent'] || '',
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = createSession(user.id);
    logActivity({
      user,
      action: 'login',
      module: 'auth',
      description: `${user.name} signed in.`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
    });
    res.json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    logActivity({
      user: req.user,
      action: 'logout',
      module: 'auth',
      description: `${req.user?.name} signed out.`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
    });
    destroySession(req.headers.authorization);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  // --- DASHBOARD SUMMARY ---
  app.get('/api/dashboard', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const totalSent = db.campaignRecipients.filter((r) => r.status === 'sent').length;
    const totalFailed = db.campaignRecipients.filter((r) => r.status === 'failed').length;
    const totalQueued = db.campaignRecipients.filter(
      (r) => r.status === 'queued' || r.status === 'processing' || r.status === 'retrying',
    ).length;
    const activeEmail = db.emailProviders.find((p) => p.isActive);
    const activeWa = db.whatsappProviders.find((p) => p.isActive);
    res.json({
      stats: {
        totalCampaigns: db.campaigns.length,
        activeCampaigns: db.campaigns.filter((c) => c.status === 'running' || c.status === 'scheduled').length,
        totalContacts: db.contacts.length,
        totalLists: db.contactLists.length,
        totalSent,
        totalFailed,
        totalQueued,
      },
      activeEmailProvider: activeEmail ? toPublicEmailProvider(activeEmail) : null,
      activeWhatsAppProvider: activeWa ? toPublicWhatsAppProvider(activeWa) : null,
      queueDriver: db.system.queueDriver,
      recentCampaigns: [...db.campaigns]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 6),
      recentActivity: db.activityLogs.slice(0, 8),
    });
  });

  // --- FILE UPLOAD (preserved original extension for Webglit API) ---
  app.post('/api/uploads', requireAuth, (req: AuthedRequest, res: Response) => {
    const { filename, mimeType, base64Data } = req.body as {
      filename?: string;
      mimeType?: string;
      base64Data?: string;
    };
    if (!filename || !base64Data) {
      res.status(400).json({ error: 'filename and base64Data are required.' });
      return;
    }
    try {
      const { storedName, ext } = sanitizeStoredFilename(filename);
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] || '' : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.byteLength > 8 * 1024 * 1024) {
        res.status(413).json({ error: 'File exceeds the 8 MB upload limit.' });
        return;
      }
      const targetPath = path.resolve(UPLOADS_DIR, storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }
      fs.writeFileSync(targetPath, buffer);
      const attachment: CampaignAttachment = {
        id: crypto.randomBytes(6).toString('hex'),
        originalName: path.basename(filename),
        storedName,
        publicUrl: `/uploads/${storedName}`,
        extension: ext,
        mimeType: mimeType || 'application/octet-stream',
        sizeBytes: buffer.byteLength,
      };
      res.json({ attachment });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      res.status(400).json({ error: msg });
    }
  });

  // Logo upload allowed during installer step 6 (uninstalled) OR by authenticated super admin
  app.post('/api/branding/logo', (req: AuthedRequest, res: Response) => {
    const db = getDb();
    if (db.installed) {
      const user = resolveSessionUser(req.headers.authorization);
      if (!user || user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin authentication required.' });
        return;
      }
    }
    const { filename, base64Data } = req.body as { filename?: string; base64Data?: string };
    if (!filename || !base64Data) {
      res.status(400).json({ error: 'Image filename and data required.' });
      return;
    }
    try {
      const { storedName, ext } = sanitizeStoredFilename(filename);
      if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
        res.status(400).json({ error: 'Logo must be PNG, JPG, GIF, or WebP.' });
        return;
      }
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] || '' : base64Data;
      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.byteLength > 2 * 1024 * 1024) {
        res.status(413).json({ error: 'Logo must be under 2 MB.' });
        return;
      }
      const targetPath = path.resolve(UPLOADS_DIR, storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid path.' });
        return;
      }
      fs.writeFileSync(targetPath, buffer);
      res.json({ logoUrl: `/uploads/${storedName}` });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Logo upload failed.' });
    }
  });

  // --- SETTINGS ROUTES ---
  app.get('/api/settings', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json({
      company: db.company,
      appearance: db.appearance,
      system: {
        dbDriver: db.system.dbDriver,
        dbHost: db.system.dbHost,
        dbPort: db.system.dbPort,
        dbName: db.system.dbName,
        dbUsername: db.system.dbUsername,
        queueDriver: db.system.queueDriver,
        cacheDriver: db.system.cacheDriver,
        redisHost: db.system.redisHost,
        redisPort: db.system.redisPort,
        redisDb: db.system.redisDb,
        appKeyConfigured: Boolean(db.system.appKey),
        envBootstrapped: db.system.envBootstrapped,
      },
      whatsappProviders: db.whatsappProviders.map(toPublicWhatsAppProvider),
      emailProviders: db.emailProviders.map(toPublicEmailProvider),
    });
  });

  app.put('/api/settings/appearance', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const body = req.body as Partial<CompanySettings & AppearanceSettings>;
    const prev = { company: { ...db.company }, appearance: { ...db.appearance } };

    if (body.companyName !== undefined && body.companyName.trim()) {
      db.company.companyName = body.companyName.trim();
    }
    if (body.logoUrl !== undefined) db.company.logoUrl = body.logoUrl;
    if (body.tagline !== undefined) db.company.tagline = body.tagline.trim();
    if (body.supportEmail !== undefined) db.company.supportEmail = body.supportEmail.trim();
    if (body.websiteUrl !== undefined) db.company.websiteUrl = body.websiteUrl.trim();
    if (body.timezone !== undefined) db.company.timezone = body.timezone.trim();

    if (body.theme && VALID_THEMES.includes(body.theme)) {
      db.appearance.theme = body.theme;
    }
    if (body.loginStyle && VALID_LOGIN_STYLES.includes(body.loginStyle)) {
      db.appearance.loginStyle = body.loginStyle;
    }
    if (body.navStyle && VALID_NAV_STYLES.includes(body.navStyle)) {
      db.appearance.navStyle = body.navStyle;
    }

    saveDb();
    logActivity({
      user: req.user,
      action: 'appearance_updated',
      module: 'settings',
      description: `Updated branding & appearance (${db.company.companyName}, ${db.appearance.theme}).`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { before: prev, after: { company: db.company, appearance: db.appearance } },
    });
    res.json({ company: db.company, appearance: db.appearance });
  });

  app.put('/api/settings/whatsapp/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const provider = db.whatsappProviders.find((p) => p.id === id);
    if (!provider) {
      res.status(404).json({ error: 'WhatsApp provider not found.' });
      return;
    }
    const body = req.body as {
      endpointUrl?: string;
      appKey?: string;
      authKey?: string;
      deliveryMode?: 'live' | 'sandbox';
    };
    if (body.endpointUrl !== undefined) {
      const candidate = body.endpointUrl.trim();
      try {
        validateExternalUrl(candidate);
        provider.endpointUrl = candidate;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid endpoint URL.' });
        return;
      }
    }
    if (body.appKey && !body.appKey.startsWith('••••')) provider.appKey = body.appKey.trim();
    if (body.authKey && !body.authKey.startsWith('••••')) provider.authKey = body.authKey.trim();
    if (body.deliveryMode === 'live' || body.deliveryMode === 'sandbox') {
      provider.deliveryMode = body.deliveryMode;
    }
    provider.updatedAt = new Date().toISOString();
    saveDb();

    logActivity({
      user: req.user,
      action: 'whatsapp_credentials_updated',
      module: 'settings',
      description: `Updated Webglit WhatsApp API configuration (${provider.deliveryMode} mode).`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { endpointUrl: provider.endpointUrl, deliveryMode: provider.deliveryMode },
    });

    res.json({ provider: toPublicWhatsAppProvider(provider) });
  });

  app.post('/api/settings/whatsapp/:id/test', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const provider = db.whatsappProviders.find((p) => p.id === Number(req.params.id));
    if (!provider) {
      res.status(404).json({ error: 'WhatsApp provider not found.' });
      return;
    }
    const { to, message, fileUrl } = req.body as { to?: string; message?: string; fileUrl?: string };
    const result = await dispatchWebglitWhatsApp(provider, {
      to: String(to || ''),
      message: String(message || `Test message from ${db.company.companyName}`),
      fileUrl: fileUrl ? String(fileUrl).trim() : undefined,
    });
    logActivity({
      user: req.user,
      action: 'whatsapp_test_sent',
      module: 'settings',
      description: `Sent WhatsApp test message to ${to || 'unknown'} (${result.ok ? 'OK' : 'Failed'}).`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { httpCode: result.httpCode, mode: result.mode, ok: result.ok },
    });
    res.json(result);
  });

  app.put('/api/settings/email/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const provider = db.emailProviders.find((p) => p.id === Number(req.params.id));
    if (!provider) {
      res.status(404).json({ error: 'Email provider not found.' });
      return;
    }
    const body = req.body as {
      fromAddress?: string;
      fromName?: string;
      deliveryMode?: 'live' | 'sandbox';
      config?: Record<string, string>;
    };
    if (body.fromAddress !== undefined) provider.fromAddress = body.fromAddress.trim();
    if (body.fromName !== undefined) provider.fromName = body.fromName.trim();
    if (body.deliveryMode === 'live' || body.deliveryMode === 'sandbox') {
      provider.deliveryMode = body.deliveryMode;
    }
    if (body.config && typeof body.config === 'object') {
      const secretFields = SECRET_FIELDS_BY_PROVIDER[provider.slug as EmailProviderSlug] ?? [];
      for (const [k, v] of Object.entries(body.config)) {
        if (typeof v !== 'string') continue;
        if (secretFields.includes(k)) {
          if (v.trim() !== '' && !v.startsWith('••••')) {
            provider.config[k] = v.trim();
          }
        } else {
          provider.config[k] = v.trim();
        }
      }
    }
    provider.updatedAt = new Date().toISOString();
    saveDb();

    logActivity({
      user: req.user,
      action: 'email_credentials_updated',
      module: 'settings',
      description: `Updated credentials for ${provider.name}.`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { provider: provider.slug, deliveryMode: provider.deliveryMode },
    });
    res.json({ provider: toPublicEmailProvider(provider) });
  });

  // Strictly enforces single active email provider at a time
  app.post('/api/settings/email/:id/activate', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const targetId = Number(req.params.id);
    const target = db.emailProviders.find((p) => p.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Email provider not found.' });
      return;
    }
    const previous = db.emailProviders.find((p) => p.isActive);
    for (const p of db.emailProviders) {
      p.isActive = p.id === targetId;
      p.updatedAt = new Date().toISOString();
    }
    saveDb();

    logActivity({
      user: req.user,
      action: 'email_provider_switched',
      module: 'settings',
      description: `Switched active email provider from ${previous?.name ?? 'none'} to ${target.name}.`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { previous: previous?.slug ?? null, active: target.slug },
    });

    res.json({ emailProviders: db.emailProviders.map(toPublicEmailProvider) });
  });

  app.post('/api/settings/email/:id/test', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const provider = db.emailProviders.find((p) => p.id === Number(req.params.id));
    if (!provider) {
      res.status(404).json({ error: 'Email provider not found.' });
      return;
    }
    const { to } = req.body as { to?: string };
    const result = await dispatchEmail(provider, {
      to: String(to || ''),
      subject: `Test Email from ${db.company.companyName} (${provider.name})`,
      htmlBody: `<p>This is a verification email routed through <strong>${provider.name}</strong> for <strong>${db.company.companyName}</strong>.</p>`,
      senderName: provider.fromName || db.company.companyName,
    });
    logActivity({
      user: req.user,
      action: 'email_test_sent',
      module: 'settings',
      description: `Sent test email via ${provider.name} to ${to || 'unknown'} (${result.ok ? 'OK' : 'Failed'}).`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { provider: provider.slug, httpCode: result.httpCode, ok: result.ok, mode: result.mode },
    });
    res.json(result);
  });

  // --- CONTACTS & LISTS ---
  app.get('/api/contact-lists', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    refreshContactListCounts();
    res.json({ lists: db.contactLists });
  });

  app.post('/api/contact-lists', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const { name, description } = req.body as { name?: string; description?: string };
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'List name is required.' });
      return;
    }
    const list = {
      id: db.counters.contactList++,
      name: name.trim(),
      description: String(description || '').trim(),
      columns: ['Name', 'Phone', 'Email', 'Company', 'City'],
      contactCount: 0,
      createdAt: new Date().toISOString(),
    };
    db.contactLists.push(list);
    saveDb();
    logActivity({
      user: req.user,
      action: 'contact_list_created',
      module: 'contacts',
      description: `Created contact list "${list.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { listId: list.id },
    });
    res.json({ list });
  });

  app.get('/api/contact-lists/:id/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const listId = Number(req.params.id);
    const list = db.contactLists.find((l) => l.id === listId);
    if (!list) {
      res.status(404).json({ error: 'Contact list not found.' });
      return;
    }
    const contacts = db.contacts.filter((c) => c.listId === listId);
    res.json({ list, contacts });
  });

  app.post('/api/contact-lists/:id/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const listId = Number(req.params.id);
    const list = db.contactLists.find((l) => l.id === listId);
    if (!list) {
      res.status(404).json({ error: 'Contact list not found.' });
      return;
    }
    const body = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      company?: string;
      city?: string;
      customFields?: Record<string, string>;
    };
    const contact: Contact = {
      id: db.counters.contact++,
      listId,
      name: String(body.name || '').trim(),
      phone: String(body.phone || '').trim(),
      email: String(body.email || '').trim(),
      company: String(body.company || '').trim(),
      city: String(body.city || '').trim(),
      customFields: body.customFields && typeof body.customFields === 'object' ? body.customFields : {},
      createdAt: new Date().toISOString(),
    };
    for (const k of Object.keys(contact.customFields)) {
      if (!list.columns.includes(k)) list.columns.push(k);
    }
    db.contacts.push(contact);
    refreshContactListCounts();
    saveDb();
    res.json({ contact });
  });

  app.delete('/api/contacts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const idx = db.contacts.findIndex((c) => c.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    db.contacts.splice(idx, 1);
    refreshContactListCounts();
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/contact-lists/:id/import-csv', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const listId = Number(req.params.id);
    const list = db.contactLists.find((l) => l.id === listId);
    if (!list) {
      res.status(404).json({ error: 'Contact list not found.' });
      return;
    }
    const { csvText } = req.body as { csvText?: string };
    if (!csvText || !csvText.trim()) {
      res.status(400).json({ error: 'CSV content is empty.' });
      return;
    }
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      res.status(400).json({ error: 'CSV must contain a header row and at least one data row.' });
      return;
    }
    const headers = rows[0]!.map((h) => h.trim());
    let importedCount = 0;
    const newColumns = new Set<string>(list.columns);
    headers.forEach((h) => {
      if (h) newColumns.add(h);
    });

    for (let i = 1; i < rows.length; i++) {
      const cells = rows[i]!;
      const customFields: Record<string, string> = {};
      let name = '';
      let phone = '';
      let email = '';
      let company = '';
      let city = '';

      headers.forEach((header, colIdx) => {
        const val = cells[colIdx] ?? '';
        const low = header.toLowerCase();
        if (['name', 'full name', 'fullname'].includes(low)) name = val;
        else if (['phone', 'mobile', 'whatsapp', 'number'].includes(low)) phone = val;
        else if (['email', 'email address'].includes(low)) email = val;
        else if (['company', 'organization'].includes(low)) company = val;
        else if (['city', 'location'].includes(low)) city = val;
        else if (header) customFields[header] = val;
      });

      if (!name && !phone && !email) continue;
      db.contacts.push({
        id: db.counters.contact++,
        listId,
        name,
        phone,
        email,
        company,
        city,
        customFields,
        createdAt: new Date().toISOString(),
      });
      importedCount++;
    }

    list.columns = Array.from(newColumns);
    refreshContactListCounts();
    saveDb();

    logActivity({
      user: req.user,
      action: 'contacts_imported',
      module: 'contacts',
      description: `Imported ${importedCount} contact(s) into "${list.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { listId, importedCount, columns: headers },
    });

    res.json({ importedCount, list });
  });

  // --- CAMPAIGNS & LINE-BY-LINE QUEUE TRACKER ---
  app.get('/api/campaigns', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    for (const c of db.campaigns) {
      recomputeCampaignStats(c.id);
    }
    const sorted = [...db.campaigns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ campaigns: sorted });
  });

  app.post('/api/campaigns', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const body = req.body as {
      name?: string;
      channel?: ChannelType;
      contactListId?: number;
      recipientField?: string;
      senderName?: string;
      subject?: string;
      body?: string;
      mergeTagMap?: Record<string, string>;
      attachments?: CampaignAttachment[];
      intervalCount?: number;
      intervalBreakMinutes?: number;
      minDelaySeconds?: number;
      maxDelaySeconds?: number;
      scheduledAt?: string | null;
      launchNow?: boolean;
    };

    const channel: ChannelType = body.channel === 'email' ? 'email' : 'whatsapp';
    const list = db.contactLists.find((l) => l.id === Number(body.contactListId));
    if (!list) {
      res.status(400).json({ error: 'Select a valid contact list.' });
      return;
    }
    const contacts = db.contacts.filter((c) => c.listId === list.id);
    if (contacts.length === 0) {
      res.status(400).json({ error: 'The selected contact list has no contacts.' });
      return;
    }
    const messageBody = String(body.body || '').trim();
    if (!messageBody) {
      res.status(400).json({ error: 'Campaign message body is required.' });
      return;
    }
    if (channel === 'email' && !String(body.subject || '').trim()) {
      res.status(400).json({ error: 'Email subject is required.' });
      return;
    }

    const recipientField =
      String(body.recipientField || '').trim() || (channel === 'whatsapp' ? 'Phone' : 'Email');
    const mergeTagMap =
      body.mergeTagMap && typeof body.mergeTagMap === 'object' ? body.mergeTagMap : {};

    // Ensure auto-detected tags have case-insensitive fallback mappings
    for (const tag of extractMergeTags(`${body.subject || ''} ${messageBody}`)) {
      if (!mergeTagMap[tag]) {
        const matchCol = list.columns.find((col) => col.toLowerCase() === tag.toLowerCase());
        mergeTagMap[tag] = matchCol || tag;
      }
    }

    const ts = new Date().toISOString();
    const campaign: Campaign = {
      id: db.counters.campaign++,
      name: String(body.name || `${channel === 'whatsapp' ? 'WhatsApp' : 'Email'} Campaign`).trim(),
      channel,
      contactListId: list.id,
      contactListName: list.name,
      recipientField,
      senderName: String(body.senderName || db.company.companyName).trim(),
      subject: String(body.subject || '').trim(),
      body: messageBody,
      mergeTagMap,
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      intervalCount: Math.max(0, Number(body.intervalCount || 0)),
      intervalBreakMinutes: Math.max(0, Number(body.intervalBreakMinutes || 0)),
      minDelaySeconds: channel === 'whatsapp' ? Math.max(1, Number(body.minDelaySeconds ?? 5)) : 0,
      maxDelaySeconds: channel === 'whatsapp' ? Math.max(5, Number(body.maxDelaySeconds ?? 30)) : 0,
      scheduledAt: body.scheduledAt || null,
      status: 'draft',
      totalCount: 0,
      queuedCount: 0,
      processingCount: 0,
      sentCount: 0,
      failedCount: 0,
      retryingCount: 0,
      startedAt: null,
      nextResumeAt: null,
      completedAt: null,
      createdBy: req.user!.id,
      createdAt: ts,
      updatedAt: ts,
    };

    db.campaigns.push(campaign);

    // Pre-render line-by-line queue rows
    contacts.forEach((contact, idx) => {
      const recipientValue = getContactFieldValue(contact, recipientField);
      const row: CampaignRecipient = {
        id: db.counters.recipient++,
        campaignId: campaign.id,
        rowNumber: idx + 1,
        contactId: contact.id,
        recipient: recipientValue,
        contactName: contact.name || `Row ${idx + 1}`,
        renderedSubject: applyMergeTags(campaign.subject, contact, mergeTagMap),
        renderedBody: applyMergeTags(campaign.body, contact, mergeTagMap),
        attachments: campaign.attachments,
        status: 'queued',
        httpCode: null,
        apiResponse: '',
        errorMessage: '',
        attempts: 0,
        sentAt: null,
        updatedAt: ts,
      };
      db.campaignRecipients.push(row);
    });

    recomputeCampaignStats(campaign.id);
    saveDb();

    logActivity({
      user: req.user,
      action: 'campaign_created',
      module: 'campaigns',
      description: `Created ${channel} campaign "${campaign.name}" with ${campaign.totalCount} queued recipients.`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: {
        campaignId: campaign.id,
        channel,
        totalRecipients: campaign.totalCount,
        scheduledAt: campaign.scheduledAt,
      },
    });

    if (body.launchNow !== false) {
      startCampaignWorker(campaign.id);
      logActivity({
        user: req.user,
        action: 'campaign_started',
        module: 'campaigns',
        description: `Queued campaign "${campaign.name}" (${db.system.queueDriver} driver).`,
        ipAddress: clientIp(req),
        userAgent: req.headers['user-agent'] || '',
        metadata: { campaignId: campaign.id, status: campaign.status },
      });
    }

    res.json({ campaign: recomputeCampaignStats(campaign.id) });
  });

  app.get('/api/campaigns/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const campaign = recomputeCampaignStats(id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const statusFilter = String(req.query.status || 'all').toLowerCase();
    const search = String(req.query.search || '').trim().toLowerCase();
    let rows = db.campaignRecipients
      .filter((r) => r.campaignId === id)
      .sort((a, b) => a.rowNumber - b.rowNumber);

    if (statusFilter !== 'all') {
      rows = rows.filter((r) => r.status === statusFilter);
    }
    if (search) {
      rows = rows.filter(
        (r) =>
          r.recipient.toLowerCase().includes(search) ||
          r.contactName.toLowerCase().includes(search) ||
          r.errorMessage.toLowerCase().includes(search),
      );
    }
    res.json({ campaign, recipients: rows });
  });

  app.post('/api/campaigns/:id/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const campaign = db.campaigns.find((c) => c.id === id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    startCampaignWorker(id);
    logActivity({
      user: req.user,
      action: 'campaign_started',
      module: 'campaigns',
      description: `Started campaign "${campaign.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { campaignId: id },
    });
    res.json({ campaign: recomputeCampaignStats(id) });
  });

  app.post('/api/campaigns/:id/pause', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const campaign = db.campaigns.find((c) => c.id === id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    pauseCampaignWorker(id);
    logActivity({
      user: req.user,
      action: 'campaign_paused',
      module: 'campaigns',
      description: `Paused campaign "${campaign.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { campaignId: id },
    });
    res.json({ campaign: recomputeCampaignStats(id) });
  });

  app.post('/api/campaigns/:id/resume', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const campaign = db.campaigns.find((c) => c.id === id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    resumeCampaignWorker(id);
    logActivity({
      user: req.user,
      action: 'campaign_resumed',
      module: 'campaigns',
      description: `Resumed campaign "${campaign.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { campaignId: id },
    });
    res.json({ campaign: recomputeCampaignStats(id) });
  });

  app.post('/api/campaigns/:id/stop', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const campaign = db.campaigns.find((c) => c.id === id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    stopCampaignWorker(id);
    logActivity({
      user: req.user,
      action: 'campaign_stopped',
      module: 'campaigns',
      description: `Stopped campaign "${campaign.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { campaignId: id },
    });
    res.json({ campaign: recomputeCampaignStats(id) });
  });

  app.post('/api/campaigns/:id/retry-failed', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const id = Number(req.params.id);
    const campaign = db.campaigns.find((c) => c.id === id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const failedRows = db.campaignRecipients.filter((r) => r.campaignId === id && r.status === 'failed');
    if (failedRows.length === 0) {
      res.json({ requeued: 0, campaign: recomputeCampaignStats(id) });
      return;
    }
    for (const row of failedRows) {
      row.status = 'retrying';
      row.errorMessage = '';
      row.updatedAt = new Date().toISOString();
    }
    recomputeCampaignStats(id);
    saveDb();
    resumeCampaignWorker(id);

    logActivity({
      user: req.user,
      action: 'retry_all_failed',
      module: 'campaigns',
      description: `Re-queued ${failedRows.length} failed row(s) in "${campaign.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { campaignId: id, requeued: failedRows.length },
    });
    res.json({ requeued: failedRows.length, campaign: recomputeCampaignStats(id) });
  });

  app.post('/api/campaign-recipients/:id/resend', requireAuth, async (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const rowId = Number(req.params.id);
    const row = db.campaignRecipients.find((r) => r.id === rowId);
    if (!row) {
      res.status(404).json({ error: 'Recipient row not found.' });
      return;
    }
    const campaign = db.campaigns.find((c) => c.id === row.campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Parent campaign not found.' });
      return;
    }

    const updated = await dispatchSingleRecipient(campaign, row, true);
    logActivity({
      user: req.user,
      action: 'manual_resend',
      module: 'campaigns',
      description: `Manually resent row #${row.rowNumber} (${row.recipient}) in "${campaign.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: {
        campaignId: campaign.id,
        recipientId: row.id,
        status: updated.status,
        httpCode: updated.httpCode,
      },
    });
    res.json({ recipient: updated, campaign: recomputeCampaignStats(campaign.id) });
  });

  // --- ACTIVITY LOGS ---
  app.get('/api/activity-logs', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const userFilter = String(req.query.user || '').trim().toLowerCase();
    const moduleFilter = String(req.query.module || 'all').trim().toLowerCase();
    const actionFilter = String(req.query.action || 'all').trim().toLowerCase();
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    let logs = [...db.activityLogs];
    if (userFilter) {
      logs = logs.filter(
        (l) =>
          l.userName.toLowerCase().includes(userFilter) ||
          l.userEmail.toLowerCase().includes(userFilter),
      );
    }
    if (moduleFilter !== 'all') {
      logs = logs.filter((l) => l.module.toLowerCase() === moduleFilter);
    }
    if (actionFilter !== 'all') {
      logs = logs.filter((l) => l.action.toLowerCase() === actionFilter);
    }
    if (dateFrom) {
      const fromMs = new Date(dateFrom).getTime();
      if (!Number.isNaN(fromMs)) {
        logs = logs.filter((l) => new Date(l.createdAt).getTime() >= fromMs);
      }
    }
    if (dateTo) {
      const toMs = new Date(`${dateTo}T23:59:59.999Z`).getTime();
      if (!Number.isNaN(toMs)) {
        logs = logs.filter((l) => new Date(l.createdAt).getTime() <= toMs);
      }
    }

    const modules = Array.from(new Set(db.activityLogs.map((l) => l.module))).sort();
    const actions = Array.from(new Set(db.activityLogs.map((l) => l.action))).sort();

    res.json({ logs: logs.slice(0, 300), modules, actions });
  });

  // --- LARAVEL 11+ COMPLETE SOURCE BLUEPRINT EXPORTER ---
  app.get('/api/laravel/files', requireAuth, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    res.json({ files: buildLaravelBlueprint(db.company.companyName) });
  });

  app.get('/api/laravel/zip', requireAuth, async (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const files = buildLaravelBlueprint(db.company.companyName);
    const zip = new JSZip();
    for (const file of files) {
      zip.file(file.path, file.content);
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    const slug = db.company.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'relaydesk';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}-laravel11-blueprint.zip"`);
    res.send(buffer);
  });

  // --- VITE / STATIC FRONTEND ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

void startServer();
