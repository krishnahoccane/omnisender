import crypto from 'node:crypto';
import type { Campaign, CampaignRecipient } from '../src/shared/types.ts';
import { getSqlite } from './db.ts';
import { dispatchEmail, dispatchWebglitWhatsApp } from './dispatchers.ts';
import {
  getActiveEmailProvider,
  getActiveWhatsAppProvider,
  getCampaignById,
  getRecipientById,
  logActivity,
  updateCampaignState,
  updateRecipientRecord,
} from './store.ts';

const WORKER_ID = `worker-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
const POLL_INTERVAL_MS = 1000;
const campaignBatchCounters = new Map<number, number>();
const campaignNextSlotMs = new Map<number, number>();

let workerTimer: ReturnType<typeof setInterval> | null = null;
let tickActive = false;

export function recoverStuckProcessingRows(): number {
  const ts = new Date().toISOString();
  const res = getSqlite()
    .prepare(
      `UPDATE campaign_recipients
       SET status = 'queued', locked_at = NULL, locked_by = NULL, updated_at = ?
       WHERE status = 'processing'`,
    )
    .run(ts);
  return res.changes;
}

function promoteDueScheduledCampaigns(): void {
  const nowIso = new Date().toISOString();
  const db = getSqlite();
  const due = db
    .prepare(
      `SELECT id, name FROM campaigns
       WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?`,
    )
    .all(nowIso) as Array<{ id: number; name: string }>;

  for (const row of due) {
    updateCampaignState(row.id, {
      status: 'running',
      startedAt: nowIso,
      nextResumeAt: null,
    });
    logActivity({
      action: 'campaign_started',
      module: 'campaigns',
      description: `Scheduled campaign "${row.name}" started automatically.`,
      metadata: { campaignId: row.id },
    });
  }
}

function finalizeCompletedCampaigns(): void {
  const db = getSqlite();
  const running = db
    .prepare(`SELECT id, name FROM campaigns WHERE status = 'running'`)
    .all() as Array<{ id: number; name: string }>;

  for (const row of running) {
    const remaining = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM campaign_recipients
           WHERE campaign_id = ? AND status IN ('queued', 'retrying', 'processing')`,
        )
        .get(row.id) as { c: number }
    ).c;

    if (remaining === 0) {
      const completedAt = new Date().toISOString();
      updateCampaignState(row.id, {
        status: 'completed',
        nextResumeAt: null,
        completedAt,
      });
      campaignBatchCounters.delete(row.id);
      campaignNextSlotMs.delete(row.id);
      const summary = getCampaignById(row.id);
      logActivity({
        action: 'campaign_completed',
        module: 'campaigns',
        description: `Campaign "${row.name}" completed (${summary?.sentCount ?? 0} sent, ${summary?.failedCount ?? 0} failed).`,
        metadata: {
          campaignId: row.id,
          sent: summary?.sentCount ?? 0,
          failed: summary?.failedCount ?? 0,
        },
      });
    }
  }
}

function claimNextDueRecipient(): { recipientId: number; campaignId: number } | null {
  const db = getSqlite();
  const nowIso = new Date().toISOString();

  const claimTx = db.transaction(() => {
    const candidates = db
      .prepare(
        `SELECT r.id, r.campaign_id
         FROM campaign_recipients r
         JOIN campaigns c ON c.id = r.campaign_id
         WHERE c.status = 'running'
           AND r.status IN ('queued', 'retrying')
           AND (r.available_at IS NULL OR r.available_at <= ?)
         ORDER BY r.campaign_id ASC, r.row_number ASC
         LIMIT 20`,
      )
      .all(nowIso) as Array<{ id: number; campaign_id: number }>;

    const nowMs = Date.now();
    for (const cand of candidates) {
      const nextSlot = campaignNextSlotMs.get(cand.campaign_id) ?? 0;
      if (nextSlot > nowMs) continue;

      const updated = db
        .prepare(
          `UPDATE campaign_recipients
           SET status = 'processing', locked_at = ?, locked_by = ?, attempts = attempts + 1, updated_at = ?
           WHERE id = ? AND status IN ('queued', 'retrying')`,
        )
        .run(nowIso, WORKER_ID, nowIso, cand.id);

      if (updated.changes === 1) {
        return { recipientId: cand.id, campaignId: cand.campaign_id };
      }
    }
    return null;
  });

  return claimTx.immediate();
}

export async function dispatchSingleRecipient(
  campaign: Campaign,
  row: CampaignRecipient,
  isManualResend: boolean,
): Promise<CampaignRecipient> {
  const nextAttempts = isManualResend ? row.attempts + 1 : row.attempts;
  if (isManualResend) {
    updateRecipientRecord(row.id, {
      status: 'processing',
      attempts: nextAttempts,
      lockedAt: new Date().toISOString(),
      lockedBy: WORKER_ID,
    });
  }

  const latestRow = getRecipientById(row.id) ?? row;
  let result;

  if (campaign.channel === 'whatsapp') {
    const provider = getActiveWhatsAppProvider();
    if (!provider) {
      result = {
        ok: false,
        httpCode: 500,
        apiResponse: '',
        errorMessage: 'No active WhatsApp provider configured.',
        mode: 'sandbox' as const,
        retryable: false,
      };
    } else {
      const firstFile = latestRow.attachments.find((a) => !a.isInline)?.publicUrl;
      result = await dispatchWebglitWhatsApp(provider, {
        to: latestRow.recipient,
        message: latestRow.renderedBody,
        fileUrl: firstFile,
        attachments: latestRow.attachments,
      });
    }
  } else {
    const provider = getActiveEmailProvider();
    if (!provider) {
      result = {
        ok: false,
        httpCode: 500,
        apiResponse: '',
        errorMessage: 'No active email provider configured.',
        mode: 'sandbox' as const,
        retryable: false,
      };
    } else {
      result = await dispatchEmail(provider, {
        to: latestRow.recipient,
        subject: latestRow.renderedSubject,
        htmlBody: latestRow.renderedBody,
        senderName: campaign.senderName,
        attachments: latestRow.attachments,
      });
    }
  }

  const nowIso = new Date().toISOString();
  if (result.ok) {
    return updateRecipientRecord(row.id, {
      status: 'sent',
      httpCode: result.httpCode || null,
      apiResponse: result.apiResponse,
      errorMessage: '',
      lockedAt: null,
      lockedBy: null,
      sentAt: nowIso,
    })!;
  }

  // Automatic exponential backoff retry for transient failures on queued runs
  const canAutoRetry =
    !isManualResend && result.retryable && latestRow.attempts < latestRow.maxAttempts;

  if (canAutoRetry) {
    const backoffSeconds = latestRow.attempts === 1 ? 15 : 45;
    const retryAt = new Date(Date.now() + backoffSeconds * 1000).toISOString();
    const updated = updateRecipientRecord(row.id, {
      status: 'retrying',
      httpCode: result.httpCode || null,
      apiResponse: result.apiResponse,
      errorMessage: `${result.errorMessage} (retry scheduled in ${backoffSeconds}s)`,
      availableAt: retryAt,
      lockedAt: null,
      lockedBy: null,
    })!;
    logActivity({
      action: 'send_retry_scheduled',
      module: 'campaigns',
      description: `Scheduled retry #${latestRow.attempts + 1} for row #${row.rowNumber} (${row.recipient}) in "${campaign.name}".`,
      metadata: { campaignId: campaign.id, recipientId: row.id, retryAt, httpCode: result.httpCode },
    });
    return updated;
  }

  const failed = updateRecipientRecord(row.id, {
    status: 'failed',
    httpCode: result.httpCode || null,
    apiResponse: result.apiResponse,
    errorMessage: result.errorMessage,
    lockedAt: null,
    lockedBy: null,
  })!;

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

  return failed;
}

function scheduleNextCampaignDelay(campaign: Campaign): void {
  const sentInBatch = (campaignBatchCounters.get(campaign.id) ?? 0) + 1;
  campaignBatchCounters.set(campaign.id, sentInBatch);

  if (
    campaign.intervalCount > 0 &&
    campaign.intervalBreakMinutes > 0 &&
    sentInBatch >= campaign.intervalCount
  ) {
    campaignBatchCounters.set(campaign.id, 0);
    const breakMs = campaign.intervalBreakMinutes * 60 * 1000;
    const nextMs = Date.now() + breakMs;
    campaignNextSlotMs.set(campaign.id, nextMs);
    updateCampaignState(campaign.id, { nextResumeAt: new Date(nextMs).toISOString() });
    return;
  }

  let delayMs = 250;
  if (campaign.channel === 'whatsapp') {
    const waProvider = getActiveWhatsAppProvider();
    if (waProvider?.deliveryMode === 'sandbox') {
      delayMs = 900 + Math.floor(Math.random() * 800);
    } else {
      const minS = Math.max(1, campaign.minDelaySeconds);
      const maxS = Math.max(minS, campaign.maxDelaySeconds);
      delayMs = (minS + Math.floor(Math.random() * (maxS - minS + 1))) * 1000;
    }
  }

  const nextMs = Date.now() + delayMs;
  campaignNextSlotMs.set(campaign.id, nextMs);
  updateCampaignState(campaign.id, {
    nextResumeAt: delayMs >= 1500 ? new Date(nextMs).toISOString() : null,
  });
}

async function runWorkerTick(): Promise<void> {
  if (tickActive) return;
  tickActive = true;
  try {
    promoteDueScheduledCampaigns();
    const claim = claimNextDueRecipient();
    if (claim) {
      const campaign = getCampaignById(claim.campaignId);
      const row = getRecipientById(claim.recipientId);
      if (campaign && row && campaign.status === 'running') {
        await dispatchSingleRecipient(campaign, row, false);
        const refreshed = getCampaignById(claim.campaignId);
        if (refreshed && refreshed.status === 'running') {
          scheduleNextCampaignDelay(refreshed);
        }
      }
    }
    finalizeCompletedCampaigns();
  } catch (err) {
    console.error('[queue-worker] tick error:', err);
  } finally {
    tickActive = false;
  }
}

export function startQueueWorker(): void {
  recoverStuckProcessingRows();
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void runWorkerTick();
  }, POLL_INTERVAL_MS);
}

export function stopQueueWorker(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
  recoverStuckProcessingRows();
}

export function startCampaignWorker(campaignId: number): void {
  const campaign = getCampaignById(campaignId);
  if (!campaign) return;
  const nowIso = new Date().toISOString();
  if (campaign.scheduledAt && new Date(campaign.scheduledAt).getTime() > Date.now()) {
    updateCampaignState(campaignId, {
      status: 'scheduled',
      nextResumeAt: new Date(campaign.scheduledAt).toISOString(),
    });
    return;
  }
  campaignBatchCounters.set(campaignId, 0);
  campaignNextSlotMs.delete(campaignId);
  updateCampaignState(campaignId, {
    status: 'running',
    startedAt: campaign.startedAt ?? nowIso,
    nextResumeAt: null,
    completedAt: null,
  });
}

export function pauseCampaignWorker(campaignId: number): void {
  campaignNextSlotMs.delete(campaignId);
  updateCampaignState(campaignId, { status: 'paused', nextResumeAt: null });
}

export function resumeCampaignWorker(campaignId: number): void {
  const campaign = getCampaignById(campaignId);
  if (!campaign) return;
  campaignBatchCounters.set(campaignId, 0);
  campaignNextSlotMs.delete(campaignId);
  updateCampaignState(campaignId, {
    status: 'running',
    startedAt: campaign.startedAt ?? new Date().toISOString(),
    nextResumeAt: null,
    completedAt: null,
  });
}

export function stopCampaignWorker(campaignId: number): void {
  campaignBatchCounters.delete(campaignId);
  campaignNextSlotMs.delete(campaignId);
  updateCampaignState(campaignId, { status: 'stopped', nextResumeAt: null });
}
