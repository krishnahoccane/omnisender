import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityLog,
  AppearanceSettings,
  Campaign,
  CampaignRecipient,
  CompanySettings,
  Contact,
  ContactList,
  EmailProviderPublic,
  EmailProviderSlug,
  QueueDriver,
  UserProfile,
  UserRole,
  WhatsAppProviderPublic,
} from '../src/shared/types.ts';

export interface StoredUser {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
}

export interface StoredWhatsAppProvider {
  id: number;
  name: string;
  endpointUrl: string;
  appKey: string;
  authKey: string;
  isActive: boolean;
  deliveryMode: 'live' | 'sandbox';
  updatedAt: string;
}

export interface StoredEmailProvider {
  id: number;
  slug: EmailProviderSlug;
  name: string;
  description: string;
  isActive: boolean;
  deliveryMode: 'live' | 'sandbox';
  fromAddress: string;
  fromName: string;
  config: Record<string, string>;
  updatedAt: string;
}

export interface StoredSystemConfig {
  dbDriver: 'mysql' | 'builtin';
  dbHost: string;
  dbPort: string;
  dbName: string;
  dbUsername: string;
  dbPassword: string;
  queueDriver: QueueDriver;
  cacheDriver: QueueDriver;
  redisHost: string;
  redisPort: string;
  redisPassword: string;
  redisDb: string;
  appKey: string;
  envBootstrapped: boolean;
}

export interface AppDatabase {
  installed: boolean;
  company: CompanySettings;
  appearance: AppearanceSettings;
  system: StoredSystemConfig;
  users: StoredUser[];
  whatsappProviders: StoredWhatsAppProvider[];
  emailProviders: StoredEmailProvider[];
  contactLists: ContactList[];
  contacts: Contact[];
  campaigns: Campaign[];
  campaignRecipients: CampaignRecipient[];
  activityLogs: ActivityLog[];
  counters: {
    user: number;
    contactList: number;
    contact: number;
    campaign: number;
    recipient: number;
    activityLog: number;
  };
}

export const SECRET_FIELDS_BY_PROVIDER: Record<EmailProviderSlug, string[]> = {
  smtp: ['password'],
  microsoft_graph: ['client_secret'],
  mailgun: ['api_key'],
  amazon_ses: ['secret'],
  postmark: ['server_token'],
  brevo: ['api_key'],
  resend: ['api_key'],
  sendgrid: ['api_key'],
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const LOCK_PATH = path.join(DATA_DIR, 'installed');

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const keyBuf = Buffer.from(hexKey, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '••••';
  return `••••${value.slice(-4)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function createDefaultEmailProviders(): StoredEmailProvider[] {
  const ts = nowIso();
  return [
    {
      id: 1,
      slug: 'smtp',
      name: 'SMTP (Custom / Generic)',
      description: 'Connect any standard SMTP server with TLS, SSL, or plain auth.',
      isActive: true,
      deliveryMode: 'sandbox',
      fromAddress: 'campaigns@example.com',
      fromName: 'Campaign Desk',
      config: {
        host: '',
        port: '587',
        encryption: 'tls',
        username: '',
        password: '',
      },
      updatedAt: ts,
    },
    {
      id: 2,
      slug: 'microsoft_graph',
      name: 'Microsoft Outlook / Office 365',
      description: 'Microsoft Graph API with OAuth2 client credentials and inline CID images.',
      isActive: false,
      deliveryMode: 'sandbox',
      fromAddress: '',
      fromName: '',
      config: {
        tenant_id: '',
        client_id: '',
        client_secret: '',
        sender_email: '',
      },
      updatedAt: ts,
    },
    {
      id: 3,
      slug: 'mailgun',
      name: 'Mailgun',
      description: 'High-volume transactional and marketing API with US / EU regions.',
      isActive: false,
      deliveryMode: 'sandbox',
      fromAddress: '',
      fromName: '',
      config: {
        domain: '',
        api_key: '',
        region: 'us',
      },
      updatedAt: ts,
    },
    {
      id: 4,
      slug: 'amazon_ses',
      name: 'Amazon SES',
      description: 'AWS Simple Email Service v2 using IAM access keys and region.',
      isActive: false,
      deliveryMode: 'sandbox',
      fromAddress: '',
      fromName: '',
      config: {
        key: '',
        secret: '',
        region: 'us-east-1',
      },
      updatedAt: ts,
    },
    {
      id: 5,
      slug: 'postmark',
      name: 'Postmark',
      description: 'Fast deliverability-focused email API via Server Token.',
      isActive: false,
      deliveryMode: 'sandbox',
      fromAddress: '',
      fromName: '',
      config: {
        server_token: '',
      },
      updatedAt: ts,
    },
    {
      id: 6,
      slug: 'brevo',
      name: 'Brevo (Sendinblue)',
      description: 'Send transactional and bulk campaigns through Brevo SMTP API v3.',
      isActive: false,
      deliveryMode: 'sandbox',
      fromAddress: '',
      fromName: '',
      config: {
        api_key: '',
      },
      updatedAt: ts,
    },
    {
      id: 7,
      slug: 'resend',
      name: 'Resend',
      description: 'Modern developer-first email delivery API.',
      isActive: false,
      deliveryMode: 'sandbox',
      fromAddress: '',
      fromName: '',
      config: {
        api_key: '',
      },
      updatedAt: ts,
    },
    {
      id: 8,
      slug: 'sendgrid',
      name: 'SendGrid',
      description: 'Twilio SendGrid v3 Mail Send API for bulk email campaigns.',
      isActive: false,
      deliveryMode: 'sandbox',
      fromAddress: '',
      fromName: '',
      config: {
        api_key: '',
      },
      updatedAt: ts,
    },
  ];
}

function createInitialContacts(): { list: ContactList; contacts: Contact[] } {
  const ts = nowIso();
  const sampleRows = [
    { name: 'Aarav Mehta', phone: '+919820112201', email: 'aarav.mehta@northstar.example', company: 'Northstar Logistics', city: 'Mumbai', plan: 'Enterprise' },
    { name: 'Hannah Lindqvist', phone: '+46701234502', email: 'hannah@nordicgrid.example', company: 'Nordic Grid AB', city: 'Stockholm', plan: 'Growth' },
    { name: 'David Okafor', phone: '+447700900303', email: 'david.o@bridgeway.example', company: 'Bridgeway Freight', city: 'London', plan: 'Enterprise' },
    { name: 'Sofia Morales', phone: '+34612345604', email: 'sofia@solarismed.example', company: 'Solaris Health', city: 'Madrid', plan: 'Starter' },
    { name: 'Kenji Takahashi', phone: '+819012345605', email: 'kenji@kuroda.example', company: 'Kuroda Robotics', city: 'Tokyo', plan: 'Growth' },
    { name: 'Priya Nair', phone: '+919845001106', email: 'priya.nair@vervepay.example', company: 'VervePay Systems', city: 'Bengaluru', plan: 'Enterprise' },
    { name: 'Lucas Weber', phone: '+4915112345607', email: 'l.weber@alpencloud.example', company: 'AlpenCloud GmbH', city: 'Munich', plan: 'Growth' },
    { name: 'Amira Hassan', phone: '+971501234508', email: 'amira@crescenttrade.example', company: 'Crescent Trade', city: 'Dubai', plan: 'Enterprise' },
    { name: 'Rachel Kim', phone: '+14155550109', email: 'rachel.kim@harborline.example', company: 'Harborline Labs', city: 'San Francisco', plan: 'Starter' },
    { name: 'Mateo Silva', phone: '+5511998765410', email: 'mateo@atlantabi.example', company: 'Atlanta BI', city: 'Sao Paulo', plan: 'Growth' },
  ];

  const contacts: Contact[] = sampleRows.map((row, idx) => ({
    id: idx + 1,
    listId: 1,
    name: row.name,
    phone: row.phone,
    email: row.email,
    company: row.company,
    city: row.city,
    customFields: { Plan: row.plan, RenewalMonth: idx % 2 === 0 ? 'January' : 'February' },
    createdAt: ts,
  }));

  const list: ContactList = {
    id: 1,
    name: 'Q1 Customer Outreach',
    description: 'Pre-loaded sample segment for testing merge tags, previews, and queue tracking.',
    columns: ['Name', 'Phone', 'Email', 'Company', 'City', 'Plan', 'RenewalMonth'],
    contactCount: contacts.length,
    createdAt: ts,
  };

  return { list, contacts };
}

function createInitialDb(): AppDatabase {
  const ts = nowIso();
  const { list, contacts } = createInitialContacts();
  const generatedKey = `base64:${crypto.randomBytes(32).toString('base64')}`;

  return {
    installed: false,
    company: {
      companyName: 'RelayDesk',
      logoUrl: '',
      tagline: 'Bulk WhatsApp & Email Campaign Operations',
      supportEmail: 'support@relaydesk.local',
      websiteUrl: '',
      timezone: 'UTC',
    },
    appearance: {
      theme: 'midnight-dark',
      loginStyle: 'split-screen',
      navStyle: 'left-collapsible',
    },
    system: {
      dbDriver: 'builtin',
      dbHost: '127.0.0.1',
      dbPort: '3306',
      dbName: 'relaydesk',
      dbUsername: 'root',
      dbPassword: '',
      queueDriver: 'database',
      cacheDriver: 'database',
      redisHost: '127.0.0.1',
      redisPort: '6379',
      redisPassword: '',
      redisDb: '0',
      appKey: generatedKey,
      envBootstrapped: true,
    },
    users: [],
    whatsappProviders: [
      {
        id: 1,
        name: 'Webglit WhatsApp API',
        endpointUrl: 'https://api.webglit.com/api/create-message',
        appKey: '',
        authKey: '',
        isActive: true,
        deliveryMode: 'sandbox',
        updatedAt: ts,
      },
    ],
    emailProviders: createDefaultEmailProviders(),
    contactLists: [list],
    contacts,
    campaigns: [],
    campaignRecipients: [],
    activityLogs: [],
    counters: {
      user: 1,
      contactList: 2,
      contact: contacts.length + 1,
      campaign: 1,
      recipient: 1,
      activityLog: 1,
    },
  };
}

let cachedDb: AppDatabase | null = null;
export let envWasAutoCreatedOnBoot = false;
export let appKeyWasGeneratedOnBoot = false;

export function getDb(): AppDatabase {
  ensureDirs();
  if (cachedDb) return cachedDb;
  if (fs.existsSync(STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as AppDatabase;
      cachedDb = parsed;
      if (fs.existsSync(LOCK_PATH)) {
        cachedDb.installed = true;
      }
      return cachedDb;
    } catch {
      // Fallback to fresh store if corrupted
    }
  }
  envWasAutoCreatedOnBoot = true;
  appKeyWasGeneratedOnBoot = true;
  cachedDb = createInitialDb();
  saveDb();
  return cachedDb;
}

export function saveDb(): void {
  ensureDirs();
  if (!cachedDb) return;
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(cachedDb, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function writeInstallLock(): void {
  ensureDirs();
  fs.writeFileSync(LOCK_PATH, JSON.stringify({ lockedAt: nowIso() }, null, 2), 'utf8');
}

export function toPublicUser(user: StoredUser): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function toPublicWhatsAppProvider(p: StoredWhatsAppProvider): WhatsAppProviderPublic {
  return {
    id: p.id,
    name: p.name,
    endpointUrl: p.endpointUrl,
    appKeyMasked: maskSecret(p.appKey),
    authKeyMasked: maskSecret(p.authKey),
    hasAppKey: Boolean(p.appKey),
    hasAuthKey: Boolean(p.authKey),
    isActive: p.isActive,
    deliveryMode: p.deliveryMode,
    updatedAt: p.updatedAt,
  };
}

export function toPublicEmailProvider(p: StoredEmailProvider): EmailProviderPublic {
  const secretFields = SECRET_FIELDS_BY_PROVIDER[p.slug] ?? [];
  const safeConfig: Record<string, string> = {};
  const secretFlags: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(p.config)) {
    if (secretFields.includes(key)) {
      secretFlags[key] = Boolean(val);
      safeConfig[key] = val ? maskSecret(val) : '';
    } else {
      safeConfig[key] = val;
    }
  }
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description,
    isActive: p.isActive,
    deliveryMode: p.deliveryMode,
    fromAddress: p.fromAddress,
    fromName: p.fromName,
    config: safeConfig,
    secretFlags,
    updatedAt: p.updatedAt,
  };
}

export function logActivity(params: {
  user?: StoredUser | null;
  action: string;
  module: string;
  description: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}): ActivityLog {
  const db = getDb();
  const entry: ActivityLog = {
    id: db.counters.activityLog++,
    userId: params.user?.id ?? null,
    userName: params.user?.name ?? 'System',
    userEmail: params.user?.email ?? 'system@local',
    action: params.action,
    module: params.module,
    description: params.description,
    ipAddress: params.ipAddress ?? '127.0.0.1',
    userAgent: params.userAgent ?? 'RelayDesk Runtime',
    metadata: params.metadata ?? {},
    createdAt: nowIso(),
  };
  db.activityLogs.unshift(entry);
  if (db.activityLogs.length > 2000) {
    db.activityLogs = db.activityLogs.slice(0, 2000);
  }
  saveDb();
  return entry;
}

export function recomputeCampaignStats(campaignId: number): Campaign | null {
  const db = getDb();
  const campaign = db.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return null;
  const rows = db.campaignRecipients.filter((r) => r.campaignId === campaignId);
  campaign.totalCount = rows.length;
  campaign.queuedCount = rows.filter((r) => r.status === 'queued').length;
  campaign.processingCount = rows.filter((r) => r.status === 'processing').length;
  campaign.sentCount = rows.filter((r) => r.status === 'sent').length;
  campaign.failedCount = rows.filter((r) => r.status === 'failed').length;
  campaign.retryingCount = rows.filter((r) => r.status === 'retrying').length;
  campaign.updatedAt = nowIso();
  return campaign;
}

export function refreshContactListCounts(): void {
  const db = getDb();
  for (const list of db.contactLists) {
    list.contactCount = db.contacts.filter((c) => c.listId === list.id).length;
  }
}

// In-memory session store (verified via Authorization: Bearer)
interface SessionRecord {
  userId: number;
  expiresAt: number;
}
const sessions = new Map<string, SessionRecord>();

export function createSession(userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    userId,
    expiresAt: Date.now() + 1000 * 60 * 60 * 24,
  });
  return token;
}

export function resolveSessionUser(authHeader: string | undefined): StoredUser | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const record = sessions.get(token);
  if (!record) return null;
  if (record.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  const db = getDb();
  return db.users.find((u) => u.id === record.userId) ?? null;
}

export function destroySession(authHeader: string | undefined): void {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return;
  const token = authHeader.slice(7).trim();
  sessions.delete(token);
}
