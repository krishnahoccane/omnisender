import type { Campaign, CampaignRecipient } from '../src/shared/types.ts';
import { dispatchEmail, dispatchWebglitWhatsApp } from './dispatchers.ts';
import { getDb, logActivity, recomputeCampaignStats, saveDb } from './store.ts';

const campaignTimers = new Map<number, ReturnType<typeof setTimeout>>();
const processingCampaigns = new Set<number>();
const batchCounters = new Map<number, number>();

export function stopCampaignTimer(campaignId: number): void {
  const existing = campaignTimers.get(campaignId);
  if (existing) {
    clearTimeout(existing);
    campaignTimers.delete(campaignId);
  }
}

export function scheduleNextTick(campaignId: number, delayMs: number): void {
  stopCampaignTimer(campaignId);
  const timer = setTimeout(() => {
    void processNextRecipient(campaignId);
  }, Math.max(150, delayMs));
  campaignTimers.set(campaignId, timer);
}

export function startCampaignWorker(campaignId: number): void {
  const db = getDb();
  const campaign = db.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return;

  if (campaign.scheduledAt) {
    const targetMs = new Date(campaign.scheduledAt).getTime();
    if (!Number.isNaN(targetMs) && targetMs > Date.now()) {
      campaign.status = 'scheduled';
      campaign.nextResumeAt = new Date(targetMs).toISOString();
      recomputeCampaignStats(campaignId);
      saveDb();
      scheduleNextTick(campaignId, Math.min(targetMs - Date.now(), 2147483640));
      return;
    }
  }

  campaign.status = 'running';
  if (!campaign.startedAt) {
    campaign.startedAt = new Date().toISOString();
  }
  campaign.nextResumeAt = null;
  batchCounters.set(campaignId, 0);
  recomputeCampaignStats(campaignId);
  saveDb();
  scheduleNextTick(campaignId, 250);
}

export function pauseCampaignWorker(campaignId: number): void {
  stopCampaignTimer(campaignId);
  const db = getDb();
  const campaign = db.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return;
  campaign.status = 'paused';
  campaign.nextResumeAt = null;
  recomputeCampaignStats(campaignId);
  saveDb();
}

export function resumeCampaignWorker(campaignId: number): void {
  const db = getDb();
  const campaign = db.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return;
  campaign.status = 'running';
  campaign.nextResumeAt = null;
  if (!campaign.startedAt) campaign.startedAt = new Date().toISOString();
  batchCounters.set(campaignId, 0);
  recomputeCampaignStats(campaignId);
  saveDb();
  scheduleNextTick(campaignId, 250);
}

export function stopCampaignWorker(campaignId: number): void {
  stopCampaignTimer(campaignId);
  const db = getDb();
  const campaign = db.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return;
  campaign.status = 'stopped';
  campaign.nextResumeAt = null;
  recomputeCampaignStats(campaignId);
  saveDb();
}

export async function dispatchSingleRecipient(
  campaign: Campaign,
  row: CampaignRecipient,
  isManualResend: boolean,
): Promise<CampaignRecipient> {
  const db = getDb();
  row.status = isManualResend ? 'retrying' : 'processing';
  row.attempts += 1;
  row.updatedAt = new Date().toISOString();
  recomputeCampaignStats(campaign.id);
  saveDb();

  let result;
  if (campaign.channel === 'whatsapp') {
    const provider =
      db.whatsappProviders.find((p) => p.isActive) ?? db.whatsappProviders[0];
    if (!provider) {
      result = {
        ok: false,
        httpCode: 500,
        apiResponse: '',
        errorMessage: 'No WhatsApp provider configured.',
        mode: 'sandbox' as const,
      };
    } else {
      const firstFile = row.attachments.find((a) => !a.isInline)?.publicUrl;
      result = await dispatchWebglitWhatsApp(provider, {
        to: row.recipient,
        message: row.renderedBody,
        fileUrl: firstFile,
        attachments: row.attachments,
      });
    }
  } else {
    const provider = db.emailProviders.find((p) => p.isActive);
    if (!provider) {
      result = {
        ok: false,
        httpCode: 500,
        apiResponse: '',
        errorMessage: 'No active email provider configured.',
        mode: 'sandbox' as const,
      };
    } else {
      result = await dispatchEmail(provider, {
        to: row.recipient,
        subject: row.renderedSubject,
        htmlBody: row.renderedBody,
        senderName: campaign.senderName,
        attachments: row.attachments,
      });
    }
  }

  row.status = result.ok ? 'sent' : 'failed';
  row.httpCode = result.httpCode || null;
  row.apiResponse = result.apiResponse;
  row.errorMessage = result.errorMessage;
  if (result.ok) {
    row.sentAt = new Date().toISOString();
  }
  row.updatedAt = new Date().toISOString();
  recomputeCampaignStats(campaign.id);
  saveDb();

  if (!result.ok) {
    logActivity({
      action: 'send_failed',
      module: 'campaigns',
      description: `Failed to deliver ${campaign.channel} row #${row.rowNumber} (${row.recipient}) in "${campaign.name}".`,
      metadata: {
        campaignId: campaign.id,
        recipientId: row.id,
        httpCode: result.httpCode,
        error: result.errorMessage,
      },
    });
  }

  return row;
}

async function processNextRecipient(campaignId: number): Promise<void> {
  if (processingCampaigns.has(campaignId)) return;
  processingCampaigns.add(campaignId);

  try {
    const db = getDb();
    const campaign = db.campaigns.find((c) => c.id === campaignId);
    if (!campaign) return;
    if (campaign.status !== 'running' && campaign.status !== 'scheduled') return;

    if (campaign.status === 'scheduled') {
      if (campaign.scheduledAt && new Date(campaign.scheduledAt).getTime() > Date.now()) {
        scheduleNextTick(
          campaignId,
          Math.min(new Date(campaign.scheduledAt).getTime() - Date.now(), 2147483640),
        );
        return;
      }
      campaign.status = 'running';
      campaign.startedAt = new Date().toISOString();
      campaign.nextResumeAt = null;
      saveDb();
    }

    const nextRow = db.campaignRecipients
      .filter((r) => r.campaignId === campaignId && (r.status === 'queued' || r.status === 'retrying'))
      .sort((a, b) => a.rowNumber - b.rowNumber)[0];

    if (!nextRow) {
      campaign.status = 'completed';
      campaign.completedAt = new Date().toISOString();
      campaign.nextResumeAt = null;
      recomputeCampaignStats(campaignId);
      saveDb();
      logActivity({
        action: 'campaign_completed',
        module: 'campaigns',
        description: `Campaign "${campaign.name}" completed (${campaign.sentCount} sent, ${campaign.failedCount} failed).`,
        metadata: {
          campaignId: campaign.id,
          sent: campaign.sentCount,
          failed: campaign.failedCount,
        },
      });
      return;
    }

    await dispatchSingleRecipient(campaign, nextRow, nextRow.status === 'retrying');

    // Re-read status in case user clicked Pause/Stop during dispatch
    const refreshed = db.campaigns.find((c) => c.id === campaignId);
    if (!refreshed || refreshed.status !== 'running') return;

    const remaining = db.campaignRecipients.some(
      (r) => r.campaignId === campaignId && (r.status === 'queued' || r.status === 'retrying'),
    );
    if (!remaining) {
      refreshed.status = 'completed';
      refreshed.completedAt = new Date().toISOString();
      refreshed.nextResumeAt = null;
      recomputeCampaignStats(campaignId);
      saveDb();
      return;
    }

    const sentInBatch = (batchCounters.get(campaignId) ?? 0) + 1;
    batchCounters.set(campaignId, sentInBatch);

    // Check interval break
    if (
      refreshed.intervalCount > 0 &&
      refreshed.intervalBreakMinutes > 0 &&
      sentInBatch >= refreshed.intervalCount
    ) {
      batchCounters.set(campaignId, 0);
      const breakMs = refreshed.intervalBreakMinutes * 60 * 1000;
      refreshed.nextResumeAt = new Date(Date.now() + breakMs).toISOString();
      saveDb();
      scheduleNextTick(campaignId, Math.min(breakMs, 2147483640));
      return;
    }

    // Calculate anti-ban gap for WhatsApp (respect sandbox fast speed if in sandbox mode)
    let delayMs = 250;
    if (refreshed.channel === 'whatsapp') {
      const waProvider = db.whatsappProviders.find((p) => p.isActive) ?? db.whatsappProviders[0];
      const minS = Math.max(0, refreshed.minDelaySeconds);
      const maxS = Math.max(minS, refreshed.maxDelaySeconds);
      if (waProvider?.deliveryMode === 'sandbox') {
        // Quick interactive preview timing in sandbox (1.2s–2.2s) while showing configured range
        delayMs = 1200 + Math.floor(Math.random() * 1000);
      } else {
        const randSec = minS + Math.floor(Math.random() * (maxS - minS + 1));
        delayMs = randSec * 1000;
      }
    } else {
      // Email: zero random gap by default
      delayMs = 350;
    }

    refreshed.nextResumeAt = delayMs >= 1000 ? new Date(Date.now() + delayMs).toISOString() : null;
    saveDb();
    scheduleNextTick(campaignId, delayMs);
  } finally {
    processingCampaigns.delete(campaignId);
  }
}

export function resumeRunningCampaignsOnBoot(): void {
  const db = getDb();
  for (const campaign of db.campaigns) {
    if (campaign.status === 'running' || campaign.status === 'scheduled') {
      // Reset any stranded processing rows back to queued
      for (const row of db.campaignRecipients) {
        if (row.campaignId === campaign.id && row.status === 'processing') {
          row.status = 'queued';
        }
      }
      recomputeCampaignStats(campaign.id);
      scheduleNextTick(campaign.id, 1500);
    }
  }
  saveDb();
}
