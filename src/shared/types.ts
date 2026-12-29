export type ThemeId = 'midnight-dark' | 'royal-indigo' | 'emerald-slate' | 'classic-light';

export type LoginStyleId =
  | 'split-screen'
  | 'glassmorphism'
  | 'minimal-clean'
  | 'full-bleed-gradient';

export type NavStyleId =
  | 'left-collapsible'
  | 'top-horizontal'
  | 'compact-rail';

export type UserRole = 'super_admin' | 'staff';

export type ChannelType = 'whatsapp' | 'email';

export type CampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped';

export type RecipientStatus =
  | 'queued'
  | 'processing'
  | 'sent'
  | 'failed'
  | 'retrying';

export type EmailProviderSlug =
  | 'smtp'
  | 'microsoft_graph'
  | 'mailgun'
  | 'amazon_ses'
  | 'postmark'
  | 'brevo'
  | 'resend'
  | 'sendgrid';

export type QueueDriver = 'database' | 'redis';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface CompanySettings {
  companyName: string;
  logoUrl: string;
  tagline: string;
  supportEmail: string;
  websiteUrl: string;
  timezone: string;
}

export interface AppearanceSettings {
  theme: ThemeId;
  loginStyle: LoginStyleId;
  navStyle: NavStyleId;
}

export interface SystemConfigPublic {
  dbDriver: 'sqlite' | 'mysql';
  dbHost: string;
  dbPort: string;
  dbName: string;
  dbUsername: string;
  queueDriver: QueueDriver;
  cacheDriver: QueueDriver;
  redisHost: string;
  redisPort: string;
  redisDb: string;
  appKeyConfigured: boolean;
  encryptionKeyConfigured: boolean;
  envBootstrapped: boolean;
}

export interface SystemHealthInfo {
  status: 'ok' | 'degraded';
  databaseEngine: string;
  schemaVersion: number;
  uptimeSeconds: number;
  nodeVersion: string;
  encryptionKeyConfigured: boolean;
  activeSessions: number;
  queueStats: {
    queued: number;
    retrying: number;
    processing: number;
    failed: number;
    sent: number;
  };
  memoryMb: {
    rss: number;
    heapUsed: number;
  };
}

export interface WhatsAppProviderPublic {
  id: number;
  name: string;
  endpointUrl: string;
  appKeyMasked: string;
  authKeyMasked: string;
  hasAppKey: boolean;
  hasAuthKey: boolean;
  isActive: boolean;
  deliveryMode: 'live' | 'sandbox';
  updatedAt: string;
}

export interface EmailProviderPublic {
  id: number;
  slug: EmailProviderSlug;
  name: string;
  description: string;
  isActive: boolean;
  deliveryMode: 'live' | 'sandbox';
  fromAddress: string;
  fromName: string;
  config: Record<string, string>;
  secretFlags: Record<string, boolean>;
  updatedAt: string;
}

export interface ContactList {
  id: number;
  name: string;
  description: string;
  columns: string[];
  contactCount: number;
  createdAt: string;
}

export interface Contact {
  id: number;
  listId: number;
  name: string;
  phone: string;
  email: string;
  company: string;
  city: string;
  customFields: Record<string, string>;
  createdAt: string;
}

export interface CampaignAttachment {
  id: string;
  originalName: string;
  storedName: string;
  publicUrl: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  isInline?: boolean;
  cid?: string;
}

export interface Campaign {
  id: number;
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
  totalCount: number;
  queuedCount: number;
  processingCount: number;
  sentCount: number;
  failedCount: number;
  retryingCount: number;
  startedAt: string | null;
  nextResumeAt: string | null;
  completedAt: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignRecipient {
  id: number;
  campaignId: number;
  rowNumber: number;
  contactId: number | null;
  recipient: string;
  contactName: string;
  renderedSubject: string;
  renderedBody: string;
  attachments: CampaignAttachment[];
  status: RecipientStatus;
  httpCode: number | null;
  apiResponse: string;
  errorMessage: string;
  attempts: number;
  maxAttempts: number;
  availableAt: string | null;
  sentAt: string | null;
  updatedAt: string;
}

export interface ActivityLog {
  id: number;
  userId: number | null;
  userName: string;
  userEmail: string;
  action: string;
  module: string;
  description: string;
  ipAddress: string;
  userAgent: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PublicBootstrapState {
  installed: boolean;
  envAutoCreated: boolean;
  appKeyGenerated: boolean;
  company: CompanySettings;
  appearance: AppearanceSettings;
}

export interface LaravelSourceFile {
  path: string;
  category: string;
  language: string;
  description: string;
  content: string;
}
