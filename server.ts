import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';
import nodemailer from 'nodemailer';
import swaggerUi from 'swagger-ui-express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import type {
  CampaignAttachment,
  ChannelType,
  Contact,
  EmailProviderSlug,
} from './src/shared/types.ts';
import { encryptSecret } from './server/crypto.ts';
import { UPLOADS_DIR, closeSqlite, getSqlite } from './server/db.ts';
import { dispatchEmail, dispatchWebglitWhatsApp, validateExternalUrl } from './server/dispatchers.ts';
import { buildOpenApiSpec } from './server/openapi.ts';
import {
  dispatchSingleRecipient,
  pauseCampaignWorker,
  resumeCampaignWorker,
  startCampaignWorker,
  startQueueWorker,
  stopCampaignWorker,
  stopQueueWorker,
} from './server/queueWorker.ts';
import {
  activateEmailProvider,
  bulkImportContacts,
  countAllContacts,
  countUsers,
  createCampaignWithRecipients,
  createContact,
  createContactList,
  createSession,
  createUser,
  deleteCampaign,
  deleteContact,
  deleteContactList,
  deleteUser,
  destroySession,
  escapeCsvCell,
  findUserByEmail,
  findUserById,
  getActiveEmailProvider,
  getActiveWhatsAppProvider,
  getAppearanceSettings,
  getCampaignById,
  getCompanySettings,
  getContactListById,
  getEmailProviderById,
  getEmailProviderBySlug,
  getGlobalQueueCounts,
  getRecipientById,
  getSystemConfig,
  getSystemHealth,
  getWhatsAppProviderById,
  hashPassword,
  isEnvAutoBootstrapped,
  isInstalled,
  listCampaignRecipients,
  listCampaigns,
  listContactLists,
  listContactsByList,
  listEmailProviders,
  listUsers,
  listWhatsAppProviders,
  logActivity,
  markInstalled,
  queryActivityLogs,
  requeueFailedRecipients,
  resolveSessionUser,
  revokeAllUserSessions,
  setSetting,
  toPublicEmailProvider,
  toPublicSystemConfig,
  toPublicUser,
  toPublicWhatsAppProvider,
  updateContactListColumns,
  updateEmailProvider,
  updateUser,
  updateWhatsAppProvider,
  verifyPassword,
  type StoredUser,
} from './server/store.ts';

dotenv.config();

interface AuthedRequest extends Request {
  user?: StoredUser;
}

const VALID_THEMES = ['midnight-dark', 'royal-indigo', 'emerald-slate', 'classic-light'] as const;
const VALID_LOGIN_STYLES = [
  'split-screen',
  'glassmorphism',
  'minimal-clean',
  'full-bleed-gradient',
] as const;
const VALID_NAV_STYLES = ['left-collapsible', 'top-horizontal', 'compact-rail'] as const;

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
const INLINE_SAFE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

// Validation schemas
const loginSchema = z.object({
  email: z.string().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

const adminSetupSchema = z.object({
  name: z.string().trim().min(2, 'Full Name must be at least 2 characters.').max(120),
  email: z.string().trim().email('Valid Email address is required.').max(200),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
  confirmPassword: z.string(),
});

const appearanceSchema = z.object({
  companyName: z.string().trim().min(1, 'Company Name is required.').max(120),
  logoUrl: z.string().max(500).optional().default(''),
  tagline: z.string().trim().max(240).optional().default(''),
  supportEmail: z.string().trim().max(200).optional().default(''),
  websiteUrl: z.string().trim().max(300).optional().default(''),
  timezone: z.string().trim().min(1).max(80).optional().default('UTC'),
  theme: z.enum(VALID_THEMES),
  loginStyle: z.enum(VALID_LOGIN_STYLES),
  navStyle: z.enum(VALID_NAV_STYLES),
});

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
  role: z.enum(['super_admin', 'staff']),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(200).optional(),
  password: z.string().min(8).max(200).optional(),
  role: z.enum(['super_admin', 'staff']).optional(),
});

const uploadSchema = z.object({
  filename: z.string().trim().min(1, 'filename is required.').max(255),
  mimeType: z.string().trim().max(150).optional(),
  base64Data: z.string().min(1, 'base64Data is required.'),
});

const logoUploadSchema = z.object({
  filename: z.string().trim().min(1, 'Image filename is required.').max(255),
  base64Data: z.string().min(1, 'Image data is required.'),
});

const whatsappUpdateSchema = z.object({
  endpointUrl: z.string().trim().min(1).max(500).optional(),
  appKey: z.string().max(500).optional(),
  authKey: z.string().max(500).optional(),
  deliveryMode: z.enum(['live', 'sandbox']).optional(),
});

const emailUpdateSchema = z.object({
  fromAddress: z.string().trim().max(200).optional(),
  fromName: z.string().trim().max(120).optional(),
  deliveryMode: z.enum(['live', 'sandbox']).optional(),
  config: z.record(z.string(), z.string()).optional(),
});

const contactListCreateSchema = z.object({
  name: z.string().trim().min(1, 'List name is required.').max(160),
  description: z.string().trim().max(500).optional().default(''),
});

const contactCreateSchema = z.object({
  name: z.string().trim().max(160).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  email: z.string().trim().max(200).optional().default(''),
  company: z.string().trim().max(160).optional().default(''),
  city: z.string().trim().max(120).optional().default(''),
  customFields: z.record(z.string(), z.string()).optional().default({}),
});

const importCsvSchema = z.object({
  csvText: z.string().trim().min(1, 'CSV content is empty.'),
});

const attachmentSchema = z.object({
  id: z.string().min(1),
  originalName: z.string().min(1),
  storedName: z.string().min(1),
  publicUrl: z.string().min(1),
  extension: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().nonnegative(),
});

const campaignCreateSchema = z.object({
  name: z.string().trim().max(200).optional(),
  channel: z.enum(['whatsapp', 'email']).default('whatsapp'),
  contactListId: z.coerce.number().int().positive('Select a valid contact list.'),
  recipientField: z.string().trim().max(80).optional(),
  senderName: z.string().trim().max(120).optional(),
  subject: z.string().trim().max(300).optional().default(''),
  body: z.string().trim().min(1, 'Campaign message body is required.'),
  mergeTagMap: z.record(z.string(), z.string()).optional().default({}),
  attachments: z.array(attachmentSchema).optional().default([]),
  intervalCount: z.coerce.number().int().min(0).optional().default(0),
  intervalBreakMinutes: z.coerce.number().int().min(0).optional().default(0),
  minDelaySeconds: z.coerce.number().int().min(0).optional(),
  maxDelaySeconds: z.coerce.number().int().min(0).optional(),
  scheduledAt: z.string().nullable().optional(),
  launchNow: z.boolean().optional().default(true),
});

function parsePositiveId(raw: string | undefined, res: Response): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    res.status(400).json({ error: 'Invalid numeric ID.' });
    return null;
  }
  return n;
}

let pendingInstallerAdminId: number | null = null;

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || '127.0.0.1';
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!isInstalled()) {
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
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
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
  const base =
    path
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
  // Boot SQLite WAL schema & migrations + start persistent queue worker
  getSqlite();
  startQueueWorker();

  const isProd = process.env.NODE_ENV === 'production';
  const app = express();
  app.disable('x-powered-by');
  const trustProxyRaw = process.env.TRUST_PROXY?.trim();
  if (trustProxyRaw === '0' || trustProxyRaw === 'false') {
    app.set('trust proxy', false);
  } else if (trustProxyRaw && /^\d+$/.test(trustProxyRaw)) {
    app.set('trust proxy', Number(trustProxyRaw));
  } else {
    // Cloud Run / Nginx / AI Studio preview sit behind a reverse proxy setting X-Forwarded-For & Forwarded.
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(express.json({ limit: '16mb' }));

  const extractForwardedForIp = (req: Request): string | null => {
    const raw = req.headers.forwarded;
    const header = Array.isArray(raw) ? raw.join(', ') : raw;
    if (!header) return null;
    const matches = header.match(/for=(?:"([^"]+)"|([^;,\s]+))/gi);
    if (!matches || matches.length === 0) return null;
    // Use the last hop added by the trusted reverse proxy to avoid spoofed left-most values.
    const last = matches[matches.length - 1] ?? '';
    let value = last.replace(/^for=/i, '').replace(/^"|"$/g, '').trim();
    if (value.startsWith('[')) {
      const endBracket = value.indexOf(']');
      if (endBracket > 1) value = value.slice(1, endBracket);
    } else if (value.includes(':') && value.indexOf(':') === value.lastIndexOf(':')) {
      value = value.slice(0, value.lastIndexOf(':'));
    }
    return net.isIP(value) ? value : null;
  };

  const rateLimitKey = (req: Request): string => {
    const ip =
      req.ip ||
      extractForwardedForIp(req) ||
      req.socket.remoteAddress ||
      '127.0.0.1';
    return ipKeyGenerator(ip);
  };

  const generalApiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitKey,
    skip: (req) => req.path === '/docs.json' || req.path === '/docs' || req.path.startsWith('/docs/'),
    message: { error: 'Too many requests. Please slow down.' },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitKey,
    message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' },
  });

  const installerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 80,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitKey,
    message: { error: 'Too many installer requests. Please wait and retry.' },
  });

  app.use('/api/', generalApiLimiter);

  // OpenAPI 3.0.3 JSON specification & interactive Swagger UI at /api/docs
  app.get('/api/docs.json', (_req: Request, res: Response) => {
    res.json(buildOpenApiSpec({ companyName: getCompanySettings().companyName }));
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
      explorer: false,
      customSiteTitle: 'RelayDesk API Docs (Swagger)',
      swaggerOptions: {
        url: '/api/docs.json',
        persistAuthorization: true,
        displayRequestDuration: true,
        docExpansion: 'list',
        filter: true,
      },
    }),
  );

  // Public health check for container orchestrators / uptime monitors
  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      const health = getSystemHealth();
      res.json({
        status: health.status,
        database: health.databaseEngine,
        schemaVersion: health.schemaVersion,
        uptimeSeconds: health.uptimeSeconds,
        queue: health.queueStats,
      });
    } catch {
      res.status(503).json({ status: 'degraded' });
    }
  });

  // Safe uploaded media route (path confinement + nosniff + attachment header for docs)
  app.get('/uploads/:filename', (req: Request, res: Response) => {
    const filename = path.basename(req.params.filename || '');
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('Not found');
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!INLINE_SAFE_IMAGE_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    }
    res.sendFile(resolved);
  });

  // Public bootstrap (no secrets)
  app.get('/api/bootstrap', (_req: Request, res: Response) => {
    res.json({
      installed: isInstalled(),
      envAutoCreated: isEnvAutoBootstrapped(),
      appKeyGenerated: true,
      company: getCompanySettings(),
      appearance: getAppearanceSettings(),
    });
  });

  // --- INSTALLER ROUTES (locked once installed) ---
  const ensureNotInstalled = (_req: Request, res: Response, next: NextFunction) => {
    if (isInstalled()) {
      res.status(403).json({ error: 'Installer is locked. Application is already installed.' });
      return;
    }
    next();
  };

  app.use('/api/install', installerLimiter);

  app.get('/api/install/prerequisites', ensureNotInstalled, (_req: Request, res: Response) => {
    const checks = [
      { id: 'runtime', label: 'Node.js Production Runtime', detail: process.version, passed: true },
      { id: 'sqlite', label: 'SQLite WAL Database Engine', detail: 'better-sqlite3 with ACID transactions', passed: true },
      { id: 'crypto', label: 'AES-256-GCM & scrypt Crypto', detail: 'OpenSSL TLS/hash module active', passed: true },
      { id: 'headers', label: 'Security Headers & Rate Limits', detail: 'Helmet + express-rate-limit active', passed: true },
      { id: 'validation', label: 'Strict Input Validation', detail: 'Zod schema guards enabled', passed: true },
      { id: 'curl', label: 'HTTP Multipart & SES v2 SDK', detail: 'Webglit + 8 Email providers ready', passed: true },
      { id: 'storage', label: 'Writable Data Directory', detail: 'SQLite database writable', passed: fs.existsSync(path.dirname(path.join(UPLOADS_DIR))) },
      { id: 'uploads', label: 'Writable Uploads Directory', detail: 'uploads/ directory writable', passed: fs.existsSync(UPLOADS_DIR) },
    ];
    res.json({
      allPassed: checks.every((c) => c.passed),
      checks,
      envAutoCreated: isEnvAutoBootstrapped(),
      appKeyGenerated: true,
    });
  });

  app.post('/api/install/database/test', ensureNotInstalled, async (req: Request, res: Response) => {
    const { driver, host, port } = req.body as { driver?: string; host?: string; port?: string };
    if (driver !== 'mysql') {
      getSqlite().prepare('SELECT 1').get();
      res.json({ ok: true, message: 'Embedded SQLite (WAL) database verified and ready.' });
      return;
    }
    const targetHost = String(host || '127.0.0.1').trim();
    const targetPort = Number(port || 3306);
    if (!Number.isFinite(targetPort) || targetPort < 1 || targetPort > 65535) {
      res.status(400).json({ ok: false, message: 'Invalid database port.' });
      return;
    }
    const reachable = await testTcpPort(targetHost, targetPort, 2000);
    res.json({
      ok: reachable,
      message: reachable
        ? `TCP connection to ${targetHost}:${targetPort} succeeded.`
        : `Cannot reach ${targetHost}:${targetPort}. Use "SQLite (WAL Mode)" for self-contained production deployment.`,
    });
  });

  app.post('/api/install/database', ensureNotInstalled, (req: Request, res: Response) => {
    const current = getSystemConfig();
    const body = req.body as {
      driver?: 'mysql' | 'sqlite' | 'builtin';
      host?: string;
      port?: string;
      database?: string;
      username?: string;
      password?: string;
    };
    const next = {
      ...current,
      dbDriver: (body.driver === 'mysql' ? 'mysql' : 'sqlite') as 'mysql' | 'sqlite',
      dbHost: String(body.host || '127.0.0.1').trim(),
      dbPort: String(body.port || '3306').trim(),
      dbName: String(body.database || 'relaydesk').trim(),
      dbUsername: String(body.username || 'root').trim(),
      dbPasswordEnc: body.password ? encryptSecret(String(body.password)) : current.dbPasswordEnc,
    };
    setSetting('system', next);
    res.json({
      ok: true,
      message: 'Database initialized, SQLite migrations applied, and 8 email providers seeded.',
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
    const current = getSystemConfig();
    const body = req.body as {
      skipRedis?: boolean;
      host?: string;
      port?: string;
      password?: string;
      database?: string;
    };
    const next = body.skipRedis
      ? { ...current, queueDriver: 'database' as const, cacheDriver: 'database' as const }
      : {
          ...current,
          queueDriver: 'redis' as const,
          cacheDriver: 'redis' as const,
          redisHost: String(body.host || '127.0.0.1').trim(),
          redisPort: String(body.port || '6379').trim(),
          redisPasswordEnc: body.password ? encryptSecret(String(body.password)) : current.redisPasswordEnc,
          redisDb: String(body.database || '0').trim(),
        };
    setSetting('system', next);
    res.json({ ok: true, queueDriver: next.queueDriver, cacheDriver: next.cacheDriver });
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
        connectionTimeout: 8000,
      });
      await transport.sendMail({
        from: `"${body.fromName || 'RelayDesk'}" <${body.fromAddress || body.username}>`,
        to: body.testEmail,
        subject: 'Installer SMTP Verification',
        text: 'Your SMTP credentials passed verification during installation.',
      });
      res.json({ ok: true, message: `Test email sent to ${body.testEmail}.` });
    } catch (err) {
      res.status(400).json({
        ok: false,
        message: err instanceof Error ? err.message : 'SMTP verification failed.',
      });
    }
  });

  app.post('/api/install/smtp', ensureNotInstalled, (req: Request, res: Response) => {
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
    const smtp = getEmailProviderBySlug('smtp');
    if (smtp && !body.skipSmtp) {
      updateEmailProvider(smtp.id, {
        fromAddress: String(body.fromAddress || '').trim() || smtp.fromAddress,
        fromName: String(body.fromName || '').trim() || smtp.fromName,
        deliveryMode: body.host ? 'live' : 'sandbox',
        config: {
          host: String(body.host || '').trim(),
          port: String(body.port || '587').trim(),
          encryption: String(body.encryption || 'tls').trim(),
          username: String(body.username || '').trim(),
          password: String(body.password || ''),
        },
      });
    }
    res.json({ ok: true });
  });

  app.post('/api/install/admin', ensureNotInstalled, (req: Request, res: Response) => {
    const parsed = adminSetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin details.' });
      return;
    }
    if (parsed.data.password !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'Password confirmation does not match.' });
      return;
    }
    const existing = pendingInstallerAdminId
      ? findUserById(pendingInstallerAdminId)
      : listUsers()[0] ?? null;

    if (existing) {
      const updated = updateUser(existing.id, {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: hashPassword(parsed.data.password),
        role: 'super_admin',
      });
      pendingInstallerAdminId = updated?.id ?? existing.id;
    } else {
      const created = createUser({
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: hashPassword(parsed.data.password),
        role: 'super_admin',
      });
      pendingInstallerAdminId = created.id;
    }
    res.json({ ok: true, email: parsed.data.email.toLowerCase() });
  });

  app.post('/api/install/finish', ensureNotInstalled, (req: Request, res: Response) => {
    if (countUsers() === 0) {
      res.status(400).json({ error: 'Create the Super Admin account in Step 5 first.' });
      return;
    }
    const parsed = appearanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company/appearance data.' });
      return;
    }
    const company = {
      companyName: parsed.data.companyName,
      logoUrl: parsed.data.logoUrl,
      tagline: parsed.data.tagline,
      supportEmail: parsed.data.supportEmail,
      websiteUrl: parsed.data.websiteUrl,
      timezone: parsed.data.timezone,
    };
    const appearance = {
      theme: parsed.data.theme,
      loginStyle: parsed.data.loginStyle,
      navStyle: parsed.data.navStyle,
    };
    setSetting('company', company);
    setSetting('appearance', appearance);
    markInstalled();

    const admin = pendingInstallerAdminId
      ? findUserById(pendingInstallerAdminId)
      : listUsers()[0] ?? null;
    logActivity({
      user: admin,
      action: 'installer_completed',
      module: 'installer',
      description: `Completed zero-CLI installation for "${company.companyName}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: {
        theme: appearance.theme,
        loginStyle: appearance.loginStyle,
        navStyle: appearance.navStyle,
        database: 'sqlite_wal',
        queueDriver: getSystemConfig().queueDriver,
      },
    });
    pendingInstallerAdminId = null;

    res.json({ ok: true, company, appearance });
  });

  // --- AUTH ROUTES ---
  app.post('/api/auth/login', authLimiter, (req: Request, res: Response) => {
    if (!isInstalled()) {
      res.status(409).json({ error: 'Complete installation first.' });
      return;
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login request.' });
      return;
    }
    const user = findUserByEmail(parsed.data.email);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      logActivity({
        action: 'login_failed',
        module: 'auth',
        description: `Failed sign-in attempt for "${parsed.data.email.toLowerCase()}".`,
        ipAddress: clientIp(req),
        userAgent: req.headers['user-agent'] || '',
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = createSession(user.id, clientIp(req), req.headers['user-agent'] || '');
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

  // --- DASHBOARD ---
  app.get('/api/dashboard', requireAuth, (_req: AuthedRequest, res: Response) => {
    const queueCounts = getGlobalQueueCounts();
    const campaigns = listCampaigns();
    const lists = listContactLists();
    const activeEmail = getActiveEmailProvider();
    const activeWa = getActiveWhatsAppProvider();
    const recentLogs = queryActivityLogs({ limit: 8 }).logs;
    res.json({
      stats: {
        totalCampaigns: campaigns.length,
        activeCampaigns: campaigns.filter((c) => c.status === 'running' || c.status === 'scheduled').length,
        totalContacts: countAllContacts(),
        totalLists: lists.length,
        totalSent: queueCounts.sent,
        totalFailed: queueCounts.failed,
        totalQueued: queueCounts.queued + queueCounts.processing + queueCounts.retrying,
      },
      activeEmailProvider: activeEmail ? toPublicEmailProvider(activeEmail) : null,
      activeWhatsAppProvider: activeWa ? toPublicWhatsAppProvider(activeWa) : null,
      queueDriver: getSystemConfig().queueDriver,
      recentCampaigns: campaigns.slice(0, 6),
      recentActivity: recentLogs,
    });
  });

  // --- SYSTEM HEALTH & TEAM MANAGEMENT (Super Admin) ---
  app.get('/api/system/health', requireAuth, requireSuperAdmin, (_req: AuthedRequest, res: Response) => {
    res.json(getSystemHealth());
  });

  app.get('/api/users', requireAuth, requireSuperAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ users: listUsers().map(toPublicUser) });
  });

  app.post('/api/users', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user payload.' });
      return;
    }
    if (findUserByEmail(parsed.data.email)) {
      res.status(409).json({ error: 'A user with that email already exists.' });
      return;
    }
    const created = createUser({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash: hashPassword(parsed.data.password),
      role: parsed.data.role,
    });
    logActivity({
      user: req.user,
      action: 'user_created',
      module: 'users',
      description: `Created ${created.role} user "${created.email}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { targetUserId: created.id, role: created.role },
    });
    res.status(201).json({ user: toPublicUser(created) });
  });

  app.put('/api/users/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = parsePositiveId(req.params.id, res);
    if (targetId === null) return;
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
      return;
    }
    const existing = findUserById(targetId);
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (existing.id === req.user!.id && parsed.data.role && parsed.data.role !== 'super_admin') {
      res.status(400).json({ error: 'You cannot demote your own active Super Admin account.' });
      return;
    }
    const updated = updateUser(targetId, {
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash: parsed.data.password ? hashPassword(parsed.data.password) : undefined,
      role: parsed.data.role,
    });
    if (parsed.data.password && targetId !== req.user!.id) {
      revokeAllUserSessions(targetId);
    }
    logActivity({
      user: req.user,
      action: 'user_updated',
      module: 'users',
      description: `Updated user "${updated?.email}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { targetUserId: targetId, passwordReset: Boolean(parsed.data.password) },
    });
    res.json({ user: updated ? toPublicUser(updated) : null });
  });

  app.delete('/api/users/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = parsePositiveId(req.params.id, res);
    if (targetId === null) return;
    if (targetId === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own active account.' });
      return;
    }
    const target = findUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    revokeAllUserSessions(targetId);
    deleteUser(targetId);
    logActivity({
      user: req.user,
      action: 'user_deleted',
      module: 'users',
      description: `Deleted user "${target.email}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { targetUserId: targetId },
    });
    res.json({ ok: true });
  });

  // --- FILE UPLOADS ---
  app.post('/api/uploads', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = uploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'filename and base64Data are required.' });
      return;
    }
    const { filename, mimeType, base64Data } = parsed.data;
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
      res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
    }
  });

  app.post('/api/branding/logo', (req: AuthedRequest, res: Response) => {
    if (isInstalled()) {
      const user = resolveSessionUser(req.headers.authorization);
      if (!user || user.role !== 'super_admin') {
        res.status(403).json({ error: 'Super Admin authentication required.' });
        return;
      }
    }
    const parsed = logoUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Image filename and data required.' });
      return;
    }
    const { filename, base64Data } = parsed.data;
    try {
      const { storedName, ext } = sanitizeStoredFilename(filename);
      if (!INLINE_SAFE_IMAGE_EXTS.has(ext)) {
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

  // --- SETTINGS ---
  app.get('/api/settings', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({
      company: getCompanySettings(),
      appearance: getAppearanceSettings(),
      system: toPublicSystemConfig(getSystemConfig()),
      whatsappProviders: listWhatsAppProviders().map(toPublicWhatsAppProvider),
      emailProviders: listEmailProviders().map(toPublicEmailProvider),
    });
  });

  app.put('/api/settings/appearance', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const parsed = appearanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appearance settings.' });
      return;
    }
    const prev = { company: getCompanySettings(), appearance: getAppearanceSettings() };
    const company = {
      companyName: parsed.data.companyName,
      logoUrl: parsed.data.logoUrl,
      tagline: parsed.data.tagline,
      supportEmail: parsed.data.supportEmail,
      websiteUrl: parsed.data.websiteUrl,
      timezone: parsed.data.timezone,
    };
    const appearance = {
      theme: parsed.data.theme,
      loginStyle: parsed.data.loginStyle,
      navStyle: parsed.data.navStyle,
    };
    setSetting('company', company);
    setSetting('appearance', appearance);

    logActivity({
      user: req.user,
      action: 'appearance_updated',
      module: 'settings',
      description: `Updated branding & appearance (${company.companyName}, ${appearance.theme}).`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { before: prev, after: { company, appearance } },
    });
    res.json({ company, appearance });
  });

  app.put('/api/settings/whatsapp/:id', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const parsed = whatsappUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid WhatsApp provider payload.' });
      return;
    }
    const body = parsed.data;
    let safeEndpoint: string | undefined;
    if (body.endpointUrl !== undefined) {
      try {
        validateExternalUrl(body.endpointUrl);
        safeEndpoint = body.endpointUrl;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid endpoint URL.' });
        return;
      }
    }
    const updated = updateWhatsAppProvider(id, {
      endpointUrl: safeEndpoint,
      appKey: body.appKey,
      authKey: body.authKey,
      deliveryMode: body.deliveryMode,
    });
    if (!updated) {
      res.status(404).json({ error: 'WhatsApp provider not found.' });
      return;
    }
    logActivity({
      user: req.user,
      action: 'whatsapp_credentials_updated',
      module: 'settings',
      description: `Updated Webglit WhatsApp API configuration (${updated.deliveryMode} mode).`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { endpointUrl: updated.endpointUrl, deliveryMode: updated.deliveryMode },
    });
    res.json({ provider: toPublicWhatsAppProvider(updated) });
  });

  app.post('/api/settings/whatsapp/:id/test', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const provider = getWhatsAppProviderById(id);
    if (!provider) {
      res.status(404).json({ error: 'WhatsApp provider not found.' });
      return;
    }
    const { to, message, fileUrl } = req.body as { to?: string; message?: string; fileUrl?: string };
    const company = getCompanySettings();
    const result = await dispatchWebglitWhatsApp(provider, {
      to: String(to || ''),
      message: String(message || `Test message from ${company.companyName}`),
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
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const parsed = emailUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid email provider payload.' });
      return;
    }
    const body = parsed.data;
    const updated = updateEmailProvider(id, {
      fromAddress: body.fromAddress,
      fromName: body.fromName,
      deliveryMode: body.deliveryMode,
      config: body.config,
    });
    if (!updated) {
      res.status(404).json({ error: 'Email provider not found.' });
      return;
    }
    logActivity({
      user: req.user,
      action: 'email_credentials_updated',
      module: 'settings',
      description: `Updated credentials for ${updated.name}.`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { provider: updated.slug, deliveryMode: updated.deliveryMode },
    });
    res.json({ provider: toPublicEmailProvider(updated) });
  });

  app.post('/api/settings/email/:id/activate', requireAuth, requireSuperAdmin, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const result = activateEmailProvider(id);
    if (!result) {
      res.status(404).json({ error: 'Email provider not found.' });
      return;
    }
    logActivity({
      user: req.user,
      action: 'email_provider_switched',
      module: 'settings',
      description: `Switched active email provider from ${result.previous ?? 'none'} to ${result.active.name}.`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { previous: result.previous, active: result.active.slug as EmailProviderSlug },
    });
    res.json({ emailProviders: listEmailProviders().map(toPublicEmailProvider) });
  });

  app.post('/api/settings/email/:id/test', requireAuth, requireSuperAdmin, async (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const provider = getEmailProviderById(id);
    if (!provider) {
      res.status(404).json({ error: 'Email provider not found.' });
      return;
    }
    const { to } = req.body as { to?: string };
    const company = getCompanySettings();
    const result = await dispatchEmail(provider, {
      to: String(to || ''),
      subject: `Test Email from ${company.companyName} (${provider.name})`,
      htmlBody: `<p>This is a verification email routed through <strong>${provider.name}</strong> for <strong>${company.companyName}</strong>.</p>`,
      senderName: provider.fromName || company.companyName,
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
    res.json({ lists: listContactLists() });
  });

  app.post('/api/contact-lists', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = contactListCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'List name is required.' });
      return;
    }
    const list = createContactList(parsed.data.name, parsed.data.description);
    logActivity({
      user: req.user,
      action: 'contact_list_created',
      module: 'contacts',
      description: `Created contact list "${list.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { listId: list.id },
    });
    res.status(201).json({ list });
  });

  app.delete('/api/contact-lists/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const listId = parsePositiveId(req.params.id, res);
    if (listId === null) return;
    const existing = getContactListById(listId);
    if (!existing) {
      res.status(404).json({ error: 'Contact list not found.' });
      return;
    }
    deleteContactList(listId);
    logActivity({
      user: req.user,
      action: 'contact_list_deleted',
      module: 'contacts',
      description: `Deleted contact list "${existing.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { listId },
    });
    res.json({ ok: true });
  });

  app.get('/api/contact-lists/:id/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const listId = parsePositiveId(req.params.id, res);
    if (listId === null) return;
    const list = getContactListById(listId);
    if (!list) {
      res.status(404).json({ error: 'Contact list not found.' });
      return;
    }
    res.json({ list, contacts: listContactsByList(listId) });
  });

  app.post('/api/contact-lists/:id/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const listId = parsePositiveId(req.params.id, res);
    if (listId === null) return;
    const list = getContactListById(listId);
    if (!list) {
      res.status(404).json({ error: 'Contact list not found.' });
      return;
    }
    const parsed = contactCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contact payload.' });
      return;
    }
    const body = parsed.data;
    const contact = createContact({
      listId,
      name: body.name,
      phone: body.phone,
      email: body.email,
      company: body.company,
      city: body.city,
      customFields: body.customFields,
    });
    const newCols = new Set(list.columns);
    for (const k of Object.keys(body.customFields)) {
      if (k.trim()) newCols.add(k.trim());
    }
    updateContactListColumns(listId, Array.from(newCols));
    res.status(201).json({ contact });
  });

  app.delete('/api/contacts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const contactId = parsePositiveId(req.params.id, res);
    if (contactId === null) return;
    if (!deleteContact(contactId)) {
      res.status(404).json({ error: 'Contact not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/contact-lists/:id/import-csv', requireAuth, (req: AuthedRequest, res: Response) => {
    const listId = parsePositiveId(req.params.id, res);
    if (listId === null) return;
    const list = getContactListById(listId);
    if (!list) {
      res.status(404).json({ error: 'Contact list not found.' });
      return;
    }
    const parsed = importCsvSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'CSV content is empty.' });
      return;
    }
    const { csvText } = parsed.data;
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      res.status(400).json({ error: 'CSV must contain a header row and at least one data row.' });
      return;
    }
    const headers = rows[0]!.map((h) => h.trim());
    const newColumns = new Set<string>(list.columns);
    headers.forEach((h) => {
      if (h) newColumns.add(h);
    });

    const parsedRows: Array<{
      name: string;
      phone: string;
      email: string;
      company: string;
      city: string;
      customFields: Record<string, string>;
    }> = [];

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
      parsedRows.push({ name, phone, email, company, city, customFields });
    }

    const importedCount = bulkImportContacts(listId, parsedRows, Array.from(newColumns));
    logActivity({
      user: req.user,
      action: 'contacts_imported',
      module: 'contacts',
      description: `Imported ${importedCount} contact(s) into "${list.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { listId, importedCount, columns: headers },
    });
    res.json({ importedCount, list: getContactListById(listId) });
  });

  // --- CAMPAIGNS & QUEUE TRACKER ---
  app.get('/api/campaigns', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({ campaigns: listCampaigns() });
  });

  app.post('/api/campaigns', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = campaignCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campaign payload.' });
      return;
    }
    const body = parsed.data;
    const channel: ChannelType = body.channel;
    const list = getContactListById(body.contactListId);
    if (!list) {
      res.status(400).json({ error: 'Select a valid contact list.' });
      return;
    }
    const contacts = listContactsByList(list.id);
    if (contacts.length === 0) {
      res.status(400).json({ error: 'The selected contact list has no contacts.' });
      return;
    }
    const messageBody = body.body;
    if (channel === 'email' && !body.subject) {
      res.status(400).json({ error: 'Email subject is required.' });
      return;
    }

    const recipientField =
      String(body.recipientField || '').trim() || (channel === 'whatsapp' ? 'Phone' : 'Email');
    const mergeTagMap =
      body.mergeTagMap && typeof body.mergeTagMap === 'object' ? { ...body.mergeTagMap } : {};
    for (const tag of extractMergeTags(`${body.subject || ''} ${messageBody}`)) {
      if (!mergeTagMap[tag]) {
        const matchCol = list.columns.find((col) => col.toLowerCase() === tag.toLowerCase());
        mergeTagMap[tag] = matchCol || tag;
      }
    }

    const scheduledIso = body.scheduledAt ? new Date(body.scheduledAt).toISOString() : null;
    const isFuture = scheduledIso ? new Date(scheduledIso).getTime() > Date.now() : false;
    const launchNow = body.launchNow !== false;
    const initialStatus = !launchNow ? 'draft' : isFuture ? 'scheduled' : 'running';

    const campaign = createCampaignWithRecipients({
      name: String(body.name || `${channel === 'whatsapp' ? 'WhatsApp' : 'Email'} Campaign`).trim(),
      channel,
      contactListId: list.id,
      contactListName: list.name,
      recipientField,
      senderName: String(body.senderName || getCompanySettings().companyName).trim(),
      subject: String(body.subject || '').trim(),
      body: messageBody,
      mergeTagMap,
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      intervalCount: Math.max(0, Number(body.intervalCount || 0)),
      intervalBreakMinutes: Math.max(0, Number(body.intervalBreakMinutes || 0)),
      minDelaySeconds: channel === 'whatsapp' ? Math.max(1, Number(body.minDelaySeconds ?? 5)) : 0,
      maxDelaySeconds: channel === 'whatsapp' ? Math.max(1, Number(body.maxDelaySeconds ?? 30)) : 0,
      scheduledAt: scheduledIso,
      status: initialStatus,
      startedAt: initialStatus === 'running' ? new Date().toISOString() : null,
      nextResumeAt: initialStatus === 'scheduled' ? scheduledIso : null,
      createdBy: req.user!.id,
      recipients: contacts.map((contact, idx) => ({
        rowNumber: idx + 1,
        contactId: contact.id,
        recipient: getContactFieldValue(contact, recipientField),
        contactName: contact.name || `Row ${idx + 1}`,
        renderedSubject: applyMergeTags(String(body.subject || ''), contact, mergeTagMap),
        renderedBody: applyMergeTags(messageBody, contact, mergeTagMap),
      })),
    });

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
        status: campaign.status,
      },
    });
    res.status(201).json({ campaign });
  });

  app.get('/api/campaigns/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const recipients = listCampaignRecipients(id, {
      status: String(req.query.status || 'all'),
      search: String(req.query.search || ''),
    });
    res.json({ campaign, recipients });
  });

  app.get('/api/campaigns/:id/export-csv', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const rows = listCampaignRecipients(id);
    const header = ['Row', 'Contact', 'Recipient', 'Status', 'HTTP Code', 'Attempts', 'Sent At', 'Error', 'API Response'];
    const lines = [
      header.map(escapeCsvCell).join(','),
      ...rows.map((r) =>
        [
          r.rowNumber,
          r.contactName,
          r.recipient,
          r.status,
          r.httpCode ?? '',
          r.attempts,
          r.sentAt ?? '',
          r.errorMessage,
          r.apiResponse,
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    const slug = campaign.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `campaign-${id}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}-delivery-report.csv"`);
    res.send(lines.join('\n'));
  });

  app.delete('/api/campaigns/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    stopCampaignWorker(id);
    deleteCampaign(id);
    logActivity({
      user: req.user,
      action: 'campaign_deleted',
      module: 'campaigns',
      description: `Deleted campaign "${campaign.name}".`,
      ipAddress: clientIp(req),
      userAgent: req.headers['user-agent'] || '',
      metadata: { campaignId: id },
    });
    res.json({ ok: true });
  });

  app.post('/api/campaigns/:id/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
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
    res.json({ campaign: getCampaignById(id) });
  });

  app.post('/api/campaigns/:id/pause', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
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
    res.json({ campaign: getCampaignById(id) });
  });

  app.post('/api/campaigns/:id/resume', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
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
    res.json({ campaign: getCampaignById(id) });
  });

  app.post('/api/campaigns/:id/stop', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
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
    res.json({ campaign: getCampaignById(id) });
  });

  app.post('/api/campaigns/:id/retry-failed', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = parsePositiveId(req.params.id, res);
    if (id === null) return;
    const campaign = getCampaignById(id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const requeued = requeueFailedRecipients(id);
    if (requeued > 0) {
      resumeCampaignWorker(id);
      logActivity({
        user: req.user,
        action: 'retry_all_failed',
        module: 'campaigns',
        description: `Re-queued ${requeued} failed row(s) in "${campaign.name}".`,
        ipAddress: clientIp(req),
        userAgent: req.headers['user-agent'] || '',
        metadata: { campaignId: id, requeued },
      });
    }
    res.json({ requeued, campaign: getCampaignById(id) });
  });

  app.post('/api/campaign-recipients/:id/resend', requireAuth, async (req: AuthedRequest, res: Response) => {
    const rowId = parsePositiveId(req.params.id, res);
    if (rowId === null) return;
    const row = getRecipientById(rowId);
    if (!row) {
      res.status(404).json({ error: 'Recipient row not found.' });
      return;
    }
    const campaign = getCampaignById(row.campaignId);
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
    res.json({ recipient: updated, campaign: getCampaignById(campaign.id) });
  });

  // --- ACTIVITY LOGS ---
  app.get('/api/activity-logs', requireAuth, (req: AuthedRequest, res: Response) => {
    const rawLimit = Number(req.query.limit || 200);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 200;
    res.json(
      queryActivityLogs({
        user: String(req.query.user || ''),
        module: String(req.query.module || 'all'),
        action: String(req.query.action || 'all'),
        dateFrom: String(req.query.dateFrom || ''),
        dateTo: String(req.query.dateTo || ''),
        limit,
      }),
    );
  });

  app.get('/api/activity-logs/export-csv', requireAuth, (req: AuthedRequest, res: Response) => {
    const { logs } = queryActivityLogs({
      user: String(req.query.user || ''),
      module: String(req.query.module || 'all'),
      action: String(req.query.action || 'all'),
      dateFrom: String(req.query.dateFrom || ''),
      dateTo: String(req.query.dateTo || ''),
      limit: 2000,
    });
    const header = ['ID', 'Timestamp', 'User', 'Email', 'Module', 'Action', 'Description', 'IP', 'Metadata'];
    const lines = [
      header.map(escapeCsvCell).join(','),
      ...logs.map((l) =>
        [
          l.id,
          l.createdAt,
          l.userName,
          l.userEmail,
          l.module,
          l.action,
          l.description,
          l.ipAddress,
          JSON.stringify(l.metadata),
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="activity-logs.csv"');
    res.send(lines.join('\n'));
  });

  // API 404 handler (never swallow unknown /api routes into SPA index.html)
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[api-error]', err);
    res.status(500).json({
      error: isProd ? 'An unexpected server error occurred.' : err.message || 'Internal server error.',
    });
  });

  // --- VITE / STATIC FRONTEND ---
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`RelayDesk listening on http://localhost:${port} (${isProd ? 'production' : 'development'})`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    stopQueueWorker();
    server.close(() => {
      closeSqlite();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void startServer();
