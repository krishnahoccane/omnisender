import crypto from 'node:crypto';
import fs from 'node:fs';
import type {
  ActivityLog,
  AppearanceSettings,
  Campaign,
  CampaignAttachment,
  CampaignRecipient,
  CampaignStatus,
  ChannelType,
  CompanySettings,
  Contact,
  ContactList,
  EmailProviderPublic,
  EmailProviderSlug,
  QueueDriver,
  RecipientStatus,
  SystemConfigPublic,
  SystemHealthInfo,
  UserProfile,
  UserRole,
  WhatsAppProviderPublic,
} from '../src/shared/types.ts';
import {
  decryptSecret,
  encryptSecret,
  hashSessionToken,
  isEncryptionKeyConfigured,
  maskSecret,
} from './crypto.ts';
import { LOCK_PATH, dbAutoBootstrapped, getSchemaVersion, getSqlite } from './db.ts';

export { hashPassword, verifyPassword } from './crypto.ts';
export { UPLOADS_DIR } from './db.ts';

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
  dbDriver: 'sqlite' | 'mysql';
  dbHost: string;
  dbPort: string;
  dbName: string;
  dbUsername: string;
  dbPasswordEnc: string;
  queueDriver: QueueDriver;
  cacheDriver: QueueDriver;
  redisHost: string;
  redisPort: string;
  redisPasswordEnc: string;
  redisDb: string;
  appKeyGenerated: boolean;
  envBootstrapped: boolean;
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

export function isEnvAutoBootstrapped(): boolean {
  return dbAutoBootstrapped;
}

// --- Settings ---
export function getSetting<T>(key: string, fallback: T): T {
  const db = getSqlite();
  const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key) as
    | { value_json: string }
    | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: unknown): void {
  const db = getSqlite();
  const ts = new Date().toISOString();
  db.prepare(
    `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(value), ts);
}

export function isInstalled(): boolean {
  return fs.existsSync(LOCK_PATH) || getSetting<boolean>('installed', false);
}

export function markInstalled(): void {
  setSetting('installed', true);
  fs.writeFileSync(LOCK_PATH, JSON.stringify({ lockedAt: new Date().toISOString() }, null, 2), 'utf8');
}

export function getCompanySettings(): CompanySettings {
  return getSetting<CompanySettings>('company', {
    companyName: 'RelayDesk',
    logoUrl: '',
    tagline: 'Bulk WhatsApp & Email Campaign Operations',
    supportEmail: 'support@relaydesk.local',
    websiteUrl: '',
    timezone: 'UTC',
  });
}

export function getAppearanceSettings(): AppearanceSettings {
  return getSetting<AppearanceSettings>('appearance', {
    theme: 'midnight-dark',
    loginStyle: 'split-screen',
    navStyle: 'left-collapsible',
  });
}

export function getSystemConfig(): StoredSystemConfig {
  return getSetting<StoredSystemConfig>('system', {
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
    envBootstrapped: true,
  });
}

export function toPublicSystemConfig(s: StoredSystemConfig): SystemConfigPublic {
  return {
    dbDriver: s.dbDriver,
    dbHost: s.dbHost,
    dbPort: s.dbPort,
    dbName: s.dbName,
    dbUsername: s.dbUsername,
    queueDriver: s.queueDriver,
    cacheDriver: s.cacheDriver,
    redisHost: s.redisHost,
    redisPort: s.redisPort,
    redisDb: s.redisDb,
    appKeyConfigured: Boolean(s.appKeyGenerated),
    encryptionKeyConfigured: isEncryptionKeyConfigured(),
    envBootstrapped: s.envBootstrapped,
  };
}

// --- Users & Persistent Hashed Sessions ---
interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

function mapUser(r: UserRow): StoredUser {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    passwordHash: r.password_hash,
    role: r.role,
    createdAt: r.created_at,
  };
}

export function toPublicUser(u: StoredUser): UserProfile {
  return { id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt };
}

export function countUsers(): number {
  const row = getSqlite().prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  return row.c;
}

export function listUsers(): StoredUser[] {
  const rows = getSqlite().prepare('SELECT * FROM users ORDER BY id ASC').all() as UserRow[];
  return rows.map(mapUser);
}

export function findUserById(id: number): StoredUser | null {
  const row = getSqlite().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  return row ? mapUser(row) : null;
}

export function findUserByEmail(email: string): StoredUser | null {
  const row = getSqlite()
    .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as UserRow | undefined;
  return row ? mapUser(row) : null;
}

export function createUser(params: {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}): StoredUser {
  const ts = new Date().toISOString();
  const info = getSqlite()
    .prepare('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(params.name.trim(), params.email.trim().toLowerCase(), params.passwordHash, params.role, ts);
  return findUserById(Number(info.lastInsertRowid))!;
}

export function updateUser(
  id: number,
  patch: { name?: string; email?: string; passwordHash?: string; role?: UserRole },
): StoredUser | null {
  const existing = findUserById(id);
  if (!existing) return null;
  getSqlite()
    .prepare('UPDATE users SET name = ?, email = ?, password_hash = ?, role = ? WHERE id = ?')
    .run(
      patch.name?.trim() ?? existing.name,
      patch.email?.trim().toLowerCase() ?? existing.email,
      patch.passwordHash ?? existing.passwordHash,
      patch.role ?? existing.role,
      id,
    );
  return findUserById(id);
}

export function deleteUser(id: number): boolean {
  const res = getSqlite().prepare('DELETE FROM users WHERE id = ?').run(id);
  return res.changes > 0;
}

export function pruneExpiredSessions(): void {
  getSqlite().prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
}

export function createSession(userId: number, ipAddress = '', userAgent = ''): string {
  pruneExpiredSessions();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24).toISOString();
  getSqlite()
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, ip_address, user_agent, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(tokenHash, userId, ipAddress, userAgent.slice(0, 300), expiresAt, now.toISOString());
  return rawToken;
}

export function resolveSessionUser(authHeader: string | undefined): StoredUser | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = hashSessionToken(rawToken);
  const row = getSqlite()
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(tokenHash, new Date().toISOString()) as UserRow | undefined;
  return row ? mapUser(row) : null;
}

export function destroySession(authHeader: string | undefined): void {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return;
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) return;
  getSqlite().prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(rawToken));
}

export function revokeAllUserSessions(userId: number): number {
  const res = getSqlite().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  return res.changes;
}

export function countActiveSessions(): number {
  pruneExpiredSessions();
  const row = getSqlite().prepare('SELECT COUNT(*) as c FROM sessions').get() as { c: number };
  return row.c;
}

// --- WhatsApp Providers (encrypted secrets at rest) ---
interface WaRow {
  id: number;
  name: string;
  endpoint_url: string;
  app_key_enc: string;
  auth_key_enc: string;
  is_active: number;
  delivery_mode: 'live' | 'sandbox';
  updated_at: string;
}

function mapWa(r: WaRow): StoredWhatsAppProvider {
  return {
    id: r.id,
    name: r.name,
    endpointUrl: r.endpoint_url,
    appKey: decryptSecret(r.app_key_enc),
    authKey: decryptSecret(r.auth_key_enc),
    isActive: r.is_active === 1,
    deliveryMode: r.delivery_mode,
    updatedAt: r.updated_at,
  };
}

export function listWhatsAppProviders(): StoredWhatsAppProvider[] {
  const rows = getSqlite().prepare('SELECT * FROM whatsapp_providers ORDER BY id ASC').all() as WaRow[];
  return rows.map(mapWa);
}

export function getWhatsAppProviderById(id: number): StoredWhatsAppProvider | null {
  const row = getSqlite().prepare('SELECT * FROM whatsapp_providers WHERE id = ?').get(id) as
    | WaRow
    | undefined;
  return row ? mapWa(row) : null;
}

export function getActiveWhatsAppProvider(): StoredWhatsAppProvider | null {
  const row = getSqlite()
    .prepare('SELECT * FROM whatsapp_providers WHERE is_active = 1 ORDER BY id ASC LIMIT 1')
    .get() as WaRow | undefined;
  return row ? mapWa(row) : listWhatsAppProviders()[0] ?? null;
}

export function updateWhatsAppProvider(
  id: number,
  patch: { endpointUrl?: string; appKey?: string; authKey?: string; deliveryMode?: 'live' | 'sandbox' },
): StoredWhatsAppProvider | null {
  const existing = getSqlite().prepare('SELECT * FROM whatsapp_providers WHERE id = ?').get(id) as
    | WaRow
    | undefined;
  if (!existing) return null;
  const appKeyEnc =
    patch.appKey && !patch.appKey.startsWith('••••')
      ? encryptSecret(patch.appKey.trim())
      : existing.app_key_enc;
  const authKeyEnc =
    patch.authKey && !patch.authKey.startsWith('••••')
      ? encryptSecret(patch.authKey.trim())
      : existing.auth_key_enc;
  const ts = new Date().toISOString();
  getSqlite()
    .prepare(
      `UPDATE whatsapp_providers
       SET endpoint_url = ?, app_key_enc = ?, auth_key_enc = ?, delivery_mode = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      patch.endpointUrl ?? existing.endpoint_url,
      appKeyEnc,
      authKeyEnc,
      patch.deliveryMode ?? existing.delivery_mode,
      ts,
      id,
    );
  return getWhatsAppProviderById(id);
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

// --- Email Providers (8 pre-seeded, encrypted secrets, single-active transaction) ---
interface EpRow {
  id: number;
  slug: EmailProviderSlug;
  name: string;
  description: string;
  is_active: number;
  delivery_mode: 'live' | 'sandbox';
  from_address: string;
  from_name: string;
  config_json: string;
  updated_at: string;
}

function mapEp(r: EpRow): StoredEmailProvider {
  const rawConfig = JSON.parse(r.config_json || '{}') as Record<string, string>;
  const secretFields = SECRET_FIELDS_BY_PROVIDER[r.slug] ?? [];
  const config: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawConfig)) {
    config[k] = secretFields.includes(k) ? decryptSecret(v) : v;
  }
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    isActive: r.is_active === 1,
    deliveryMode: r.delivery_mode,
    fromAddress: r.from_address,
    fromName: r.from_name,
    config,
    updatedAt: r.updated_at,
  };
}

export function listEmailProviders(): StoredEmailProvider[] {
  const rows = getSqlite().prepare('SELECT * FROM email_providers ORDER BY id ASC').all() as EpRow[];
  return rows.map(mapEp);
}

export function getEmailProviderById(id: number): StoredEmailProvider | null {
  const row = getSqlite().prepare('SELECT * FROM email_providers WHERE id = ?').get(id) as
    | EpRow
    | undefined;
  return row ? mapEp(row) : null;
}

export function getEmailProviderBySlug(slug: EmailProviderSlug): StoredEmailProvider | null {
  const row = getSqlite().prepare('SELECT * FROM email_providers WHERE slug = ?').get(slug) as
    | EpRow
    | undefined;
  return row ? mapEp(row) : null;
}

export function getActiveEmailProvider(): StoredEmailProvider | null {
  const row = getSqlite()
    .prepare('SELECT * FROM email_providers WHERE is_active = 1 LIMIT 1')
    .get() as EpRow | undefined;
  return row ? mapEp(row) : null;
}

export function updateEmailProvider(
  id: number,
  patch: {
    fromAddress?: string;
    fromName?: string;
    deliveryMode?: 'live' | 'sandbox';
    config?: Record<string, string>;
  },
): StoredEmailProvider | null {
  const existingRow = getSqlite().prepare('SELECT * FROM email_providers WHERE id = ?').get(id) as
    | EpRow
    | undefined;
  if (!existingRow) return null;
  const storedRaw = JSON.parse(existingRow.config_json || '{}') as Record<string, string>;
  const secretFields = SECRET_FIELDS_BY_PROVIDER[existingRow.slug] ?? [];
  const nextRaw: Record<string, string> = { ...storedRaw };

  if (patch.config) {
    for (const [k, v] of Object.entries(patch.config)) {
      if (typeof v !== 'string') continue;
      if (secretFields.includes(k)) {
        if (v.trim() !== '' && !v.startsWith('••••')) {
          nextRaw[k] = encryptSecret(v.trim());
        }
      } else {
        nextRaw[k] = v.trim();
      }
    }
  }

  const ts = new Date().toISOString();
  getSqlite()
    .prepare(
      `UPDATE email_providers
       SET from_address = ?, from_name = ?, delivery_mode = ?, config_json = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      patch.fromAddress?.trim() ?? existingRow.from_address,
      patch.fromName?.trim() ?? existingRow.from_name,
      patch.deliveryMode ?? existingRow.delivery_mode,
      JSON.stringify(nextRaw),
      ts,
      id,
    );
  return getEmailProviderById(id);
}

export function activateEmailProvider(id: number): { previous: EmailProviderSlug | null; active: StoredEmailProvider } | null {
  const db = getSqlite();
  const prevRow = db.prepare('SELECT slug FROM email_providers WHERE is_active = 1 LIMIT 1').get() as
    | { slug: EmailProviderSlug }
    | undefined;
  const target = db.prepare('SELECT id FROM email_providers WHERE id = ?').get(id) as { id: number } | undefined;
  if (!target) return null;

  const ts = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('UPDATE email_providers SET is_active = 0, updated_at = ?').run(ts);
    db.prepare('UPDATE email_providers SET is_active = 1, updated_at = ? WHERE id = ?').run(ts, id);
  });
  tx();

  return { previous: prevRow?.slug ?? null, active: getEmailProviderById(id)! };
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

// --- Contact Lists & Contacts ---
export function listContactLists(): ContactList[] {
  const rows = getSqlite()
    .prepare(
      `SELECT l.id, l.name, l.description, l.columns_json, l.created_at,
              COUNT(c.id) AS contact_count
       FROM contact_lists l
       LEFT JOIN contacts c ON c.list_id = l.id
       GROUP BY l.id
       ORDER BY l.id ASC`,
    )
    .all() as Array<{
    id: number;
    name: string;
    description: string;
    columns_json: string;
    created_at: string;
    contact_count: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    columns: JSON.parse(r.columns_json || '[]') as string[],
    contactCount: r.contact_count,
    createdAt: r.created_at,
  }));
}

export function getContactListById(id: number): ContactList | null {
  const list = listContactLists().find((l) => l.id === id);
  return list ?? null;
}

export function createContactList(name: string, description: string): ContactList {
  const ts = new Date().toISOString();
  const info = getSqlite()
    .prepare('INSERT INTO contact_lists (name, description, columns_json, created_at) VALUES (?, ?, ?, ?)')
    .run(name.trim(), description.trim(), JSON.stringify(['Name', 'Phone', 'Email', 'Company', 'City']), ts);
  return getContactListById(Number(info.lastInsertRowid))!;
}

export function deleteContactList(id: number): boolean {
  const res = getSqlite().prepare('DELETE FROM contact_lists WHERE id = ?').run(id);
  return res.changes > 0;
}

export function updateContactListColumns(id: number, columns: string[]): void {
  getSqlite()
    .prepare('UPDATE contact_lists SET columns_json = ? WHERE id = ?')
    .run(JSON.stringify(columns), id);
}

interface ContactRow {
  id: number;
  list_id: number;
  name: string;
  phone: string;
  email: string;
  company: string;
  city: string;
  custom_fields_json: string;
  created_at: string;
}

function mapContact(r: ContactRow): Contact {
  return {
    id: r.id,
    listId: r.list_id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    company: r.company,
    city: r.city,
    customFields: JSON.parse(r.custom_fields_json || '{}') as Record<string, string>,
    createdAt: r.created_at,
  };
}

export function listContactsByList(listId: number): Contact[] {
  const rows = getSqlite()
    .prepare('SELECT * FROM contacts WHERE list_id = ? ORDER BY id ASC')
    .all(listId) as ContactRow[];
  return rows.map(mapContact);
}

export function countAllContacts(): number {
  const row = getSqlite().prepare('SELECT COUNT(*) as c FROM contacts').get() as { c: number };
  return row.c;
}

export function createContact(params: {
  listId: number;
  name: string;
  phone: string;
  email: string;
  company: string;
  city: string;
  customFields: Record<string, string>;
}): Contact {
  const db = getSqlite();
  const ts = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO contacts (list_id, name, phone, email, company, city, custom_fields_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      params.listId,
      params.name.trim(),
      params.phone.trim(),
      params.email.trim(),
      params.company.trim(),
      params.city.trim(),
      JSON.stringify(params.customFields),
      ts,
    );
  const row = db.prepare('SELECT * FROM contacts WHERE id = ?').get(Number(info.lastInsertRowid)) as ContactRow;
  return mapContact(row);
}

export function bulkImportContacts(
  listId: number,
  rows: Array<{
    name: string;
    phone: string;
    email: string;
    company: string;
    city: string;
    customFields: Record<string, string>;
  }>,
  mergedColumns: string[],
): number {
  const db = getSqlite();
  const ts = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO contacts (list_id, name, phone, email, company, city, custom_fields_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const tx = db.transaction(() => {
    for (const r of rows) {
      insert.run(listId, r.name, r.phone, r.email, r.company, r.city, JSON.stringify(r.customFields), ts);
    }
    db.prepare('UPDATE contact_lists SET columns_json = ? WHERE id = ?').run(
      JSON.stringify(mergedColumns),
      listId,
    );
  });
  tx();
  return rows.length;
}

export function deleteContact(id: number): boolean {
  const res = getSqlite().prepare('DELETE FROM contacts WHERE id = ?').run(id);
  return res.changes > 0;
}

// --- Campaigns & Line-by-Line Recipients ---
interface CampaignRow {
  id: number;
  name: string;
  channel: ChannelType;
  contact_list_id: number;
  contact_list_name: string;
  recipient_field: string;
  sender_name: string;
  subject: string;
  body: string;
  merge_tag_map_json: string;
  attachments_json: string;
  interval_count: number;
  interval_break_minutes: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
  scheduled_at: string | null;
  status: CampaignStatus;
  started_at: string | null;
  next_resume_at: string | null;
  completed_at: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

interface RecipientRow {
  id: number;
  campaign_id: number;
  row_number: number;
  contact_id: number | null;
  recipient: string;
  contact_name: string;
  rendered_subject: string;
  rendered_body: string;
  attachments_json: string;
  status: RecipientStatus;
  http_code: number | null;
  api_response: string;
  error_message: string;
  attempts: number;
  max_attempts: number;
  available_at: string | null;
  locked_at: string | null;
  locked_by: string | null;
  sent_at: string | null;
  updated_at: string;
}

function getCampaignCounts(campaignId: number): {
  total: number;
  queued: number;
  processing: number;
  sent: number;
  failed: number;
  retrying: number;
} {
  const rows = getSqlite()
    .prepare(
      'SELECT status, COUNT(*) as c FROM campaign_recipients WHERE campaign_id = ? GROUP BY status',
    )
    .all(campaignId) as Array<{ status: RecipientStatus; c: number }>;
  const map = new Map(rows.map((r) => [r.status, r.c]));
  const queued = map.get('queued') ?? 0;
  const processing = map.get('processing') ?? 0;
  const sent = map.get('sent') ?? 0;
  const failed = map.get('failed') ?? 0;
  const retrying = map.get('retrying') ?? 0;
  return { total: queued + processing + sent + failed + retrying, queued, processing, sent, failed, retrying };
}

function mapCampaign(r: CampaignRow): Campaign {
  const counts = getCampaignCounts(r.id);
  return {
    id: r.id,
    name: r.name,
    channel: r.channel,
    contactListId: r.contact_list_id,
    contactListName: r.contact_list_name,
    recipientField: r.recipient_field,
    senderName: r.sender_name,
    subject: r.subject,
    body: r.body,
    mergeTagMap: JSON.parse(r.merge_tag_map_json || '{}') as Record<string, string>,
    attachments: JSON.parse(r.attachments_json || '[]') as CampaignAttachment[],
    intervalCount: r.interval_count,
    intervalBreakMinutes: r.interval_break_minutes,
    minDelaySeconds: r.min_delay_seconds,
    maxDelaySeconds: r.max_delay_seconds,
    scheduledAt: r.scheduled_at,
    status: r.status,
    totalCount: counts.total,
    queuedCount: counts.queued,
    processingCount: counts.processing,
    sentCount: counts.sent,
    failedCount: counts.failed,
    retryingCount: counts.retrying,
    startedAt: r.started_at,
    nextResumeAt: r.next_resume_at,
    completedAt: r.completed_at,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapRecipient(r: RecipientRow): CampaignRecipient {
  return {
    id: r.id,
    campaignId: r.campaign_id,
    rowNumber: r.row_number,
    contactId: r.contact_id,
    recipient: r.recipient,
    contactName: r.contact_name,
    renderedSubject: r.rendered_subject,
    renderedBody: r.rendered_body,
    attachments: JSON.parse(r.attachments_json || '[]') as CampaignAttachment[],
    status: r.status,
    httpCode: r.http_code,
    apiResponse: r.api_response,
    errorMessage: r.error_message,
    attempts: r.attempts,
    maxAttempts: r.max_attempts,
    availableAt: r.available_at,
    sentAt: r.sent_at,
    updatedAt: r.updated_at,
  };
}

export function listCampaigns(): Campaign[] {
  const rows = getSqlite()
    .prepare('SELECT * FROM campaigns ORDER BY created_at DESC, id DESC')
    .all() as CampaignRow[];
  return rows.map(mapCampaign);
}

export function getCampaignById(id: number): Campaign | null {
  const row = getSqlite().prepare('SELECT * FROM campaigns WHERE id = ?').get(id) as
    | CampaignRow
    | undefined;
  return row ? mapCampaign(row) : null;
}

export function createCampaignWithRecipients(params: {
  name: string;
  channel: ChannelType;
  contactListId: number;
  contactListName: string;
  recipientField: string;
  senderName: string;
  subject: string;
  body: string;
  mergeTagMap: Record<string, string>;
  attachments: CampaignAttachment[];
  intervalCount: number;
  intervalBreakMinutes: number;
  minDelaySeconds: number;
  maxDelaySeconds: number;
  scheduledAt: string | null;
  status: CampaignStatus;
  startedAt: string | null;
  nextResumeAt: string | null;
  createdBy: number;
  recipients: Array<{
    rowNumber: number;
    contactId: number | null;
    recipient: string;
    contactName: string;
    renderedSubject: string;
    renderedBody: string;
  }>;
}): Campaign {
  const db = getSqlite();
  const ts = new Date().toISOString();
  const attachmentsJson = JSON.stringify(params.attachments);

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO campaigns (
          name, channel, contact_list_id, contact_list_name, recipient_field,
          sender_name, subject, body, merge_tag_map_json, attachments_json,
          interval_count, interval_break_minutes, min_delay_seconds, max_delay_seconds,
          scheduled_at, status, started_at, next_resume_at, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        params.name,
        params.channel,
        params.contactListId,
        params.contactListName,
        params.recipientField,
        params.senderName,
        params.subject,
        params.body,
        JSON.stringify(params.mergeTagMap),
        attachmentsJson,
        params.intervalCount,
        params.intervalBreakMinutes,
        params.minDelaySeconds,
        params.maxDelaySeconds,
        params.scheduledAt,
        params.status,
        params.startedAt,
        params.nextResumeAt,
        params.createdBy,
        ts,
        ts,
      );
    const campaignId = Number(info.lastInsertRowid);
    const insertRec = db.prepare(
      `INSERT INTO campaign_recipients (
        campaign_id, row_number, contact_id, recipient, contact_name,
        rendered_subject, rendered_body, attachments_json, status,
        attempts, max_attempts, available_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, 3, ?, ?)`,
    );
    const initialAvail = params.scheduledAt ?? ts;
    for (const r of params.recipients) {
      insertRec.run(
        campaignId,
        r.rowNumber,
        r.contactId,
        r.recipient,
        r.contactName,
        r.renderedSubject,
        r.renderedBody,
        attachmentsJson,
        initialAvail,
        ts,
      );
    }
    return campaignId;
  });

  const newId = tx();
  return getCampaignById(newId)!;
}

export function updateCampaignState(
  id: number,
  patch: {
    status?: CampaignStatus;
    startedAt?: string | null;
    nextResumeAt?: string | null;
    completedAt?: string | null;
  },
): Campaign | null {
  const existing = getSqlite().prepare('SELECT * FROM campaigns WHERE id = ?').get(id) as
    | CampaignRow
    | undefined;
  if (!existing) return null;
  const ts = new Date().toISOString();
  getSqlite()
    .prepare(
      `UPDATE campaigns
       SET status = ?, started_at = ?, next_resume_at = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      patch.status ?? existing.status,
      patch.startedAt !== undefined ? patch.startedAt : existing.started_at,
      patch.nextResumeAt !== undefined ? patch.nextResumeAt : existing.next_resume_at,
      patch.completedAt !== undefined ? patch.completedAt : existing.completed_at,
      ts,
      id,
    );
  return getCampaignById(id);
}

export function deleteCampaign(id: number): boolean {
  const res = getSqlite().prepare('DELETE FROM campaigns WHERE id = ?').run(id);
  return res.changes > 0;
}

export function listCampaignRecipients(
  campaignId: number,
  filters?: { status?: string; search?: string },
): CampaignRecipient[] {
  const clauses = ['campaign_id = ?'];
  const args: unknown[] = [campaignId];
  if (filters?.status && filters.status !== 'all') {
    clauses.push('status = ?');
    args.push(filters.status);
  }
  if (filters?.search && filters.search.trim()) {
    const like = `%${filters.search.trim()}%`;
    clauses.push('(recipient LIKE ? OR contact_name LIKE ? OR error_message LIKE ?)');
    args.push(like, like, like);
  }
  const rows = getSqlite()
    .prepare(`SELECT * FROM campaign_recipients WHERE ${clauses.join(' AND ')} ORDER BY row_number ASC`)
    .all(...args) as RecipientRow[];
  return rows.map(mapRecipient);
}

export function getRecipientById(id: number): CampaignRecipient | null {
  const row = getSqlite().prepare('SELECT * FROM campaign_recipients WHERE id = ?').get(id) as
    | RecipientRow
    | undefined;
  return row ? mapRecipient(row) : null;
}

export function updateRecipientRecord(
  id: number,
  patch: {
    status: RecipientStatus;
    httpCode?: number | null;
    apiResponse?: string;
    errorMessage?: string;
    attempts?: number;
    availableAt?: string | null;
    lockedAt?: string | null;
    lockedBy?: string | null;
    sentAt?: string | null;
  },
): CampaignRecipient | null {
  const existing = getSqlite().prepare('SELECT * FROM campaign_recipients WHERE id = ?').get(id) as
    | RecipientRow
    | undefined;
  if (!existing) return null;
  const ts = new Date().toISOString();
  getSqlite()
    .prepare(
      `UPDATE campaign_recipients
       SET status = ?, http_code = ?, api_response = ?, error_message = ?,
           attempts = ?, available_at = ?, locked_at = ?, locked_by = ?, sent_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      patch.status,
      patch.httpCode !== undefined ? patch.httpCode : existing.http_code,
      patch.apiResponse !== undefined ? patch.apiResponse : existing.api_response,
      patch.errorMessage !== undefined ? patch.errorMessage : existing.error_message,
      patch.attempts !== undefined ? patch.attempts : existing.attempts,
      patch.availableAt !== undefined ? patch.availableAt : existing.available_at,
      patch.lockedAt !== undefined ? patch.lockedAt : existing.locked_at,
      patch.lockedBy !== undefined ? patch.lockedBy : existing.locked_by,
      patch.sentAt !== undefined ? patch.sentAt : existing.sent_at,
      ts,
      id,
    );
  return getRecipientById(id);
}

export function requeueFailedRecipients(campaignId: number): number {
  const ts = new Date().toISOString();
  const res = getSqlite()
    .prepare(
      `UPDATE campaign_recipients
       SET status = 'retrying', error_message = '', attempts = 0, available_at = ?,
           locked_at = NULL, locked_by = NULL, updated_at = ?
       WHERE campaign_id = ? AND status = 'failed'`,
    )
    .run(ts, ts, campaignId);
  return res.changes;
}

export function getGlobalQueueCounts(): {
  queued: number;
  retrying: number;
  processing: number;
  failed: number;
  sent: number;
} {
  const rows = getSqlite()
    .prepare('SELECT status, COUNT(*) as c FROM campaign_recipients GROUP BY status')
    .all() as Array<{ status: RecipientStatus; c: number }>;
  const map = new Map(rows.map((r) => [r.status, r.c]));
  return {
    queued: map.get('queued') ?? 0,
    retrying: map.get('retrying') ?? 0,
    processing: map.get('processing') ?? 0,
    failed: map.get('failed') ?? 0,
    sent: map.get('sent') ?? 0,
  };
}

// --- Activity Logs (Immutable Append-Only) ---
export function logActivity(params: {
  user?: StoredUser | null;
  action: string;
  module: string;
  description: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}): ActivityLog {
  const ts = new Date().toISOString();
  const info = getSqlite()
    .prepare(
      `INSERT INTO activity_logs (
        user_id, user_name, user_email, action, module, description,
        ip_address, user_agent, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      params.user?.id ?? null,
      params.user?.name ?? 'System',
      params.user?.email ?? 'system@local',
      params.action,
      params.module,
      params.description,
      params.ipAddress ?? '127.0.0.1',
      (params.userAgent ?? '').slice(0, 300),
      JSON.stringify(params.metadata ?? {}),
      ts,
    );
  return {
    id: Number(info.lastInsertRowid),
    userId: params.user?.id ?? null,
    userName: params.user?.name ?? 'System',
    userEmail: params.user?.email ?? 'system@local',
    action: params.action,
    module: params.module,
    description: params.description,
    ipAddress: params.ipAddress ?? '127.0.0.1',
    userAgent: params.userAgent ?? '',
    metadata: params.metadata ?? {},
    createdAt: ts,
  };
}

export function queryActivityLogs(filters: {
  user?: string;
  module?: string;
  action?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}): { logs: ActivityLog[]; modules: string[]; actions: string[] } {
  const db = getSqlite();
  const clauses: string[] = [];
  const args: unknown[] = [];
  if (filters.user?.trim()) {
    const like = `%${filters.user.trim()}%`;
    clauses.push('(user_name LIKE ? OR user_email LIKE ?)');
    args.push(like, like);
  }
  if (filters.module && filters.module !== 'all') {
    clauses.push('module = ?');
    args.push(filters.module);
  }
  if (filters.action && filters.action !== 'all') {
    clauses.push('action = ?');
    args.push(filters.action);
  }
  if (filters.dateFrom) {
    clauses.push('created_at >= ?');
    args.push(`${filters.dateFrom}T00:00:00.000Z`);
  }
  if (filters.dateTo) {
    clauses.push('created_at <= ?');
    args.push(`${filters.dateTo}T23:59:59.999Z`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters.limit ?? 300, 1), 2000);
  const rows = db
    .prepare(`SELECT * FROM activity_logs ${where} ORDER BY id DESC LIMIT ?`)
    .all(...args, limit) as Array<{
    id: number;
    user_id: number | null;
    user_name: string;
    user_email: string;
    action: string;
    module: string;
    description: string;
    ip_address: string;
    user_agent: string;
    metadata_json: string;
    created_at: string;
  }>;

  const modules = (
    db.prepare('SELECT DISTINCT module FROM activity_logs ORDER BY module ASC').all() as Array<{
      module: string;
    }>
  ).map((r) => r.module);
  const actions = (
    db.prepare('SELECT DISTINCT action FROM activity_logs ORDER BY action ASC').all() as Array<{
      action: string;
    }>
  ).map((r) => r.action);

  return {
    logs: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email,
      action: r.action,
      module: r.module,
      description: r.description,
      ipAddress: r.ip_address,
      userAgent: r.user_agent,
      metadata: JSON.parse(r.metadata_json || '{}') as Record<string, unknown>,
      createdAt: r.created_at,
    })),
    modules,
    actions,
  };
}

// --- Health Telemetry ---
export function getSystemHealth(): SystemHealthInfo {
  const db = getSqlite();
  db.prepare('SELECT 1').get();
  const mem = process.memoryUsage();
  return {
    status: 'ok',
    databaseEngine: 'SQLite (WAL Mode)',
    schemaVersion: getSchemaVersion(),
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    encryptionKeyConfigured: isEncryptionKeyConfigured(),
    activeSessions: countActiveSessions(),
    queueStats: getGlobalQueueCounts(),
    memoryMb: {
      rss: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      heapUsed: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
    },
  };
}

// Safe CSV serializer defending against spreadsheet formula injection
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
