import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { EmailProviderSlug } from '../src/shared/types.ts';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'relaydesk.sqlite');
export const LOCK_PATH = path.join(DATA_DIR, 'installed');

let dbInstance: Database.Database | null = null;
export let dbAutoBootstrapped = false;

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DEFAULT_EMAIL_PROVIDERS: Array<{
  slug: EmailProviderSlug;
  name: string;
  description: string;
  isActive: number;
  fromAddress: string;
  fromName: string;
  config: Record<string, string>;
}> = [
  {
    slug: 'smtp',
    name: 'SMTP (Custom / Generic)',
    description: 'Connect any standard SMTP server with TLS, SSL, or plain auth.',
    isActive: 1,
    fromAddress: 'campaigns@example.com',
    fromName: 'Campaign Desk',
    config: { host: '', port: '587', encryption: 'tls', username: '', password: '' },
  },
  {
    slug: 'microsoft_graph',
    name: 'Microsoft Outlook / Office 365',
    description: 'Microsoft Graph API with OAuth2 client credentials and inline CID images.',
    isActive: 0,
    fromAddress: '',
    fromName: '',
    config: { tenant_id: '', client_id: '', client_secret: '', sender_email: '' },
  },
  {
    slug: 'mailgun',
    name: 'Mailgun',
    description: 'High-volume transactional and marketing API with US / EU regions.',
    isActive: 0,
    fromAddress: '',
    fromName: '',
    config: { domain: '', api_key: '', region: 'us' },
  },
  {
    slug: 'amazon_ses',
    name: 'Amazon SES',
    description: 'AWS Simple Email Service v2 via official AWS SDK SigV4 signing.',
    isActive: 0,
    fromAddress: '',
    fromName: '',
    config: { key: '', secret: '', region: 'us-east-1' },
  },
  {
    slug: 'postmark',
    name: 'Postmark',
    description: 'Fast deliverability-focused email API via Server Token.',
    isActive: 0,
    fromAddress: '',
    fromName: '',
    config: { server_token: '' },
  },
  {
    slug: 'brevo',
    name: 'Brevo (Sendinblue)',
    description: 'Send transactional and bulk campaigns through Brevo SMTP API v3.',
    isActive: 0,
    fromAddress: '',
    fromName: '',
    config: { api_key: '' },
  },
  {
    slug: 'resend',
    name: 'Resend',
    description: 'Modern developer-first email delivery API.',
    isActive: 0,
    fromAddress: '',
    fromName: '',
    config: { api_key: '' },
  },
  {
    slug: 'sendgrid',
    name: 'SendGrid',
    description: 'Twilio SendGrid v3 Mail Send API for bulk email campaigns.',
    isActive: 0,
    fromAddress: '',
    fromName: '',
    config: { api_key: '' },
  },
];

interface Migration {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_production_schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('super_admin', 'staff')) DEFAULT 'staff',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          ip_address TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS whatsapp_providers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          endpoint_url TEXT NOT NULL,
          app_key_enc TEXT NOT NULL DEFAULT '',
          auth_key_enc TEXT NOT NULL DEFAULT '',
          is_active INTEGER NOT NULL DEFAULT 1,
          delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('live', 'sandbox')) DEFAULT 'sandbox',
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS email_providers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          is_active INTEGER NOT NULL DEFAULT 0,
          delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('live', 'sandbox')) DEFAULT 'sandbox',
          from_address TEXT NOT NULL DEFAULT '',
          from_name TEXT NOT NULL DEFAULT '',
          config_json TEXT NOT NULL DEFAULT '{}',
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS contact_lists (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          columns_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS contacts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          list_id INTEGER NOT NULL,
          name TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          company TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT '',
          custom_fields_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL,
          FOREIGN KEY (list_id) REFERENCES contact_lists(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_contacts_list ON contacts(list_id);

        CREATE TABLE IF NOT EXISTS campaigns (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'email')),
          contact_list_id INTEGER NOT NULL,
          contact_list_name TEXT NOT NULL,
          recipient_field TEXT NOT NULL,
          sender_name TEXT NOT NULL DEFAULT '',
          subject TEXT NOT NULL DEFAULT '',
          body TEXT NOT NULL,
          merge_tag_map_json TEXT NOT NULL DEFAULT '{}',
          attachments_json TEXT NOT NULL DEFAULT '[]',
          interval_count INTEGER NOT NULL DEFAULT 0,
          interval_break_minutes INTEGER NOT NULL DEFAULT 0,
          min_delay_seconds INTEGER NOT NULL DEFAULT 5,
          max_delay_seconds INTEGER NOT NULL DEFAULT 30,
          scheduled_at TEXT,
          status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'running', 'paused', 'completed', 'stopped')) DEFAULT 'draft',
          started_at TEXT,
          next_resume_at TEXT,
          completed_at TEXT,
          created_by INTEGER,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);

        CREATE TABLE IF NOT EXISTS campaign_recipients (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          campaign_id INTEGER NOT NULL,
          row_number INTEGER NOT NULL,
          contact_id INTEGER,
          recipient TEXT NOT NULL,
          contact_name TEXT NOT NULL DEFAULT '',
          rendered_subject TEXT NOT NULL DEFAULT '',
          rendered_body TEXT NOT NULL DEFAULT '',
          attachments_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL CHECK (status IN ('queued', 'processing', 'sent', 'failed', 'retrying')) DEFAULT 'queued',
          http_code INTEGER,
          api_response TEXT NOT NULL DEFAULT '',
          error_message TEXT NOT NULL DEFAULT '',
          attempts INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 3,
          available_at TEXT,
          locked_at TEXT,
          locked_by TEXT,
          sent_at TEXT,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
          FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_recipients_campaign_status ON campaign_recipients(campaign_id, status);
        CREATE INDEX IF NOT EXISTS idx_recipients_queue_poll ON campaign_recipients(status, available_at);

        CREATE TABLE IF NOT EXISTS activity_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER,
          user_name TEXT NOT NULL DEFAULT 'System',
          user_email TEXT NOT NULL DEFAULT 'system@local',
          action TEXT NOT NULL,
          module TEXT NOT NULL,
          description TEXT NOT NULL,
          ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
          user_agent TEXT NOT NULL DEFAULT '',
          metadata_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_logs_created ON activity_logs(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_logs_module ON activity_logs(module);
        CREATE INDEX IF NOT EXISTS idx_logs_action ON activity_logs(action);
      `);
    },
  },
];

function seedInitialData(db: Database.Database): void {
  const ts = new Date().toISOString();

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)',
  );

  insertSetting.run(
    'installed',
    JSON.stringify(fs.existsSync(LOCK_PATH)),
    ts,
  );
  insertSetting.run(
    'company',
    JSON.stringify({
      companyName: 'RelayDesk',
      logoUrl: '',
      tagline: 'Bulk WhatsApp & Email Campaign Operations',
      supportEmail: 'support@relaydesk.local',
      websiteUrl: '',
      timezone: 'UTC',
    }),
    ts,
  );
  insertSetting.run(
    'appearance',
    JSON.stringify({
      theme: 'midnight-dark',
      loginStyle: 'split-screen',
      navStyle: 'left-collapsible',
    }),
    ts,
  );
  insertSetting.run(
    'system',
    JSON.stringify({
      dbDriver: 'sqlite',
      dbHost: '127.0.0.1',
      dbPort: '3306',
      dbName: 'relaydesk',
      dbUsername: 'root',
      dbPasswordEnc: '',
      queueDriver: 'database',
      cacheDriver: 'database',
      redisHost: '127.0.0.1',
      redisPort: '6379',
      redisPasswordEnc: '',
      redisDb: '0',
      appKeyGenerated: true,
      appKeyFingerprint: crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex').slice(0, 16),
      envBootstrapped: true,
    }),
    ts,
  );

  const waCount = (db.prepare('SELECT COUNT(*) as c FROM whatsapp_providers').get() as { c: number }).c;
  if (waCount === 0) {
    db.prepare(
      `INSERT INTO whatsapp_providers (name, endpoint_url, app_key_enc, auth_key_enc, is_active, delivery_mode, updated_at)
       VALUES (?, ?, '', '', 1, 'sandbox', ?)`,
    ).run('Webglit WhatsApp API', 'https://api.webglit.com/api/create-message', ts);
  }

  const insertEp = db.prepare(
    `INSERT OR IGNORE INTO email_providers (slug, name, description, is_active, delivery_mode, from_address, from_name, config_json, updated_at)
     VALUES (?, ?, ?, ?, 'sandbox', ?, ?, ?, ?)`,
  );
  for (const p of DEFAULT_EMAIL_PROVIDERS) {
    insertEp.run(
      p.slug,
      p.name,
      p.description,
      p.isActive,
      p.fromAddress,
      p.fromName,
      JSON.stringify(p.config),
      ts,
    );
  }

  const listCount = (db.prepare('SELECT COUNT(*) as c FROM contact_lists').get() as { c: number }).c;
  if (listCount === 0) {
    const info = db
      .prepare('INSERT INTO contact_lists (name, description, columns_json, created_at) VALUES (?, ?, ?, ?)')
      .run(
        'Q1 Customer Outreach',
        'Pre-loaded sample segment for testing merge tags, live previews, and queue tracking.',
        JSON.stringify(['Name', 'Phone', 'Email', 'Company', 'City', 'Plan', 'RenewalMonth']),
        ts,
      );
    const listId = Number(info.lastInsertRowid);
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
    const insertContact = db.prepare(
      `INSERT INTO contacts (list_id, name, phone, email, company, city, custom_fields_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    sampleRows.forEach((r, idx) => {
      insertContact.run(
        listId,
        r.name,
        r.phone,
        r.email,
        r.company,
        r.city,
        JSON.stringify({ Plan: r.plan, RenewalMonth: idx % 2 === 0 ? 'January' : 'February' }),
        ts,
      );
    });
  }
}

export function getSqlite(): Database.Database {
  if (dbInstance) return dbInstance;
  ensureDirectories();
  const existed = fs.existsSync(DB_PATH);
  if (!existed) dbAutoBootstrapped = true;

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedVersions = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
      (r) => r.version,
    ),
  );

  for (const mig of MIGRATIONS) {
    if (!appliedVersions.has(mig.version)) {
      const tx = db.transaction(() => {
        mig.up(db);
        db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
          mig.version,
          mig.name,
          new Date().toISOString(),
        );
      });
      tx();
    }
  }

  const seedTx = db.transaction(() => seedInitialData(db));
  seedTx();

  dbInstance = db;
  return db;
}

export function getSchemaVersion(): number {
  const db = getSqlite();
  const row = db.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as { v: number | null };
  return row?.v ?? 0;
}

export function closeSqlite(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
