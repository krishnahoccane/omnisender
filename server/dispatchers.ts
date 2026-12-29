import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import nodemailer from 'nodemailer';
import type { CampaignAttachment } from '../src/shared/types.ts';
import { UPLOADS_DIR } from './db.ts';
import type { StoredEmailProvider, StoredWhatsAppProvider } from './store.ts';

export interface DispatchResult {
  ok: boolean;
  httpCode: number;
  apiResponse: string;
  errorMessage: string;
  mode: 'live' | 'sandbox';
  retryable: boolean;
}

export interface InlineCidPart {
  cid: string;
  mimeType: string;
  base64Content: string;
  filename: string;
}

interface DiskAttachment {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  base64: string;
}

export function isRetryableHttpCode(code: number): boolean {
  return code === 0 || code === 408 || code === 425 || code === 429 || (code >= 500 && code <= 599);
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (ipVersion === 6) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

export function validateExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are permitted.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Loopback, link-local, and private network hosts are blocked.');
  }
  return parsed;
}

function loadDiskAttachments(attachments?: CampaignAttachment[]): DiskAttachment[] {
  if (!attachments || attachments.length === 0) return [];
  const loaded: DiskAttachment[] = [];
  for (const att of attachments) {
    if (att.isInline) continue;
    const safeName = path.basename(att.storedName || '');
    if (!safeName) continue;
    const fullPath = path.resolve(UPLOADS_DIR, safeName);
    if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) continue;
    if (!fs.existsSync(fullPath)) continue;
    const buffer = fs.readFileSync(fullPath);
    loaded.push({
      filename: path.basename(att.originalName || safeName),
      mimeType: att.mimeType || 'application/octet-stream',
      buffer,
      base64: buffer.toString('base64'),
    });
  }
  return loaded;
}

/**
 * Converts base64 inline data:image/* tags in HTML to cid: references for
 * reliable inline image rendering in Microsoft Outlook / Graph API & SMTP.
 */
export function extractInlineCidImages(html: string): {
  html: string;
  cidAttachments: InlineCidPart[];
} {
  const cidAttachments: InlineCidPart[] = [];
  const imgRegex = /(<img\b[^>]*\bsrc=["'])(data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/=]+))(["'][^>]*>)/gi;

  const transformed = html.replace(
    imgRegex,
    (_full, prefix: string, _dataUri: string, ext: string, base64: string, suffix: string) => {
      const normalizedExt = ext.toLowerCase() === 'jpeg' ? 'jpg' : ext.toLowerCase();
      const cid = `inline_${crypto.createHash('sha1').update(base64.slice(0, 64) + cidAttachments.length).digest('hex').slice(0, 12)}`;
      cidAttachments.push({
        cid,
        mimeType: `image/${normalizedExt === 'jpg' ? 'jpeg' : normalizedExt}`,
        base64Content: base64,
        filename: `${cid}.${normalizedExt}`,
      });
      return `${prefix}cid:${cid}${suffix}`;
    },
  );

  return { html: transformed, cidAttachments };
}

export function sanitizeEmailHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src)\s*=\s*["']\s*javascript:[^"']*["']/gi, '$1="#"');
}

export async function dispatchWebglitWhatsApp(
  provider: StoredWhatsAppProvider,
  params: {
    to: string;
    message: string;
    fileUrl?: string;
    attachments?: CampaignAttachment[];
  },
): Promise<DispatchResult> {
  const sanitizedTo = params.to.replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (!sanitizedTo || sanitizedTo.length < 7) {
    return {
      ok: false,
      httpCode: 422,
      apiResponse: '',
      errorMessage: 'Recipient phone number is empty or invalid.',
      mode: provider.deliveryMode,
      retryable: false,
    };
  }

  if (provider.deliveryMode === 'sandbox' || !provider.appKey || !provider.authKey) {
    const fileNote = params.fileUrl
      ? ` with file ${params.fileUrl}`
      : params.attachments && params.attachments.length > 0
        ? ` with ${params.attachments.length} attachment(s)`
        : '';
    return {
      ok: true,
      httpCode: 200,
      apiResponse: JSON.stringify({
        message_status: 'Success',
        mode: 'sandbox',
        endpoint: provider.endpointUrl,
        payload_format: 'multipart/form-data',
        to: sanitizedTo,
        note: `Sandbox dispatch accepted${fileNote}. Configure Webglit keys and switch to Live mode for real sends.`,
      }),
      errorMessage: '',
      mode: 'sandbox',
      retryable: false,
    };
  }

  try {
    const targetUrl = validateExternalUrl(provider.endpointUrl);
    const formData = new FormData();
    formData.append('appkey', provider.appKey);
    formData.append('authkey', provider.authKey);
    formData.append('to', sanitizedTo);
    formData.append('message', params.message);
    if (params.fileUrl) {
      let resolvedFileUrl = params.fileUrl;
      if (resolvedFileUrl.startsWith('/uploads/') && process.env.APP_URL) {
        resolvedFileUrl = `${process.env.APP_URL.replace(/\/+$/, '')}${resolvedFileUrl}`;
      }
      validateExternalUrl(resolvedFileUrl);
      formData.append('file', resolvedFileUrl);
    }

    const res = await fetch(targetUrl.toString(), {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    const ok = res.ok && !text.toLowerCase().includes('"message_status":"error"');
    return {
      ok,
      httpCode: res.status,
      apiResponse: text.slice(0, 1200),
      errorMessage: ok ? '' : `Webglit API returned HTTP ${res.status}`,
      mode: 'live',
      retryable: !ok && isRetryableHttpCode(res.status),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error calling Webglit API';
    return {
      ok: false,
      httpCode: 0,
      apiResponse: '',
      errorMessage: msg,
      mode: 'live',
      retryable: true,
    };
  }
}

export async function dispatchEmail(
  provider: StoredEmailProvider,
  params: {
    to: string;
    subject: string;
    htmlBody: string;
    senderName?: string;
    attachments?: CampaignAttachment[];
  },
): Promise<DispatchResult> {
  const email = params.to.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      httpCode: 422,
      apiResponse: '',
      errorMessage: 'Recipient email address is invalid.',
      mode: provider.deliveryMode,
      retryable: false,
    };
  }

  const sanitizedHtml = sanitizeEmailHtml(params.htmlBody);
  const { html: cidHtml, cidAttachments } = extractInlineCidImages(sanitizedHtml);
  const fileAttachments = loadDiskAttachments(params.attachments);
  const fromName = params.senderName?.trim() || provider.fromName || 'Campaign Desk';
  const fromAddress = provider.fromAddress || provider.config.sender_email || 'noreply@example.com';

  if (provider.deliveryMode === 'sandbox') {
    return {
      ok: true,
      httpCode: 202,
      apiResponse: JSON.stringify({
        status: 'accepted',
        mode: 'sandbox',
        provider: provider.slug,
        from: `${fromName} <${fromAddress}>`,
        to: email,
        inline_cid_images: cidAttachments.length,
        attachments: fileAttachments.length,
      }),
      errorMessage: '',
      mode: 'sandbox',
      retryable: false,
    };
  }

  try {
    if (provider.slug === 'smtp') {
      const port = Number(provider.config.port || 587);
      const encryption = (provider.config.encryption || 'tls').toLowerCase();
      if (!provider.config.host) {
        return {
          ok: false,
          httpCode: 400,
          apiResponse: '',
          errorMessage: 'SMTP host is not configured.',
          mode: 'live',
          retryable: false,
        };
      }
      const transporter = nodemailer.createTransport({
        host: provider.config.host,
        port,
        secure: encryption === 'ssl' || port === 465,
        auth:
          provider.config.username || provider.config.password
            ? { user: provider.config.username, pass: provider.config.password }
            : undefined,
        connectionTimeout: 15000,
        socketTimeout: 20000,
      });

      const info = await transporter.sendMail({
        from: `"${fromName}" <${fromAddress}>`,
        to: email,
        subject: params.subject,
        html: cidHtml,
        attachments: [
          ...cidAttachments.map((img) => ({
            filename: img.filename,
            content: img.base64Content,
            encoding: 'base64' as const,
            cid: img.cid,
          })),
          ...fileAttachments.map((att) => ({
            filename: att.filename,
            content: att.buffer,
            contentType: att.mimeType,
          })),
        ],
      });

      return {
        ok: true,
        httpCode: 250,
        apiResponse: JSON.stringify({ messageId: info.messageId, accepted: info.accepted }),
        errorMessage: '',
        mode: 'live',
        retryable: false,
      };
    }

    if (provider.slug === 'microsoft_graph') {
      const { tenant_id, client_id, client_secret, sender_email } = provider.config;
      if (!tenant_id || !client_id || !client_secret || !sender_email) {
        return {
          ok: false,
          httpCode: 400,
          apiResponse: '',
          errorMessage: 'Microsoft Graph requires tenant_id, client_id, client_secret, and sender_email.',
          mode: 'live',
          retryable: false,
        };
      }
      const tokenRes = await fetch(
        `https://login.microsoftonline.com/${encodeURIComponent(tenant_id)}/oauth2/v2.0/token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id,
            client_secret,
            scope: 'https://graph.microsoft.com/.default',
            grant_type: 'client_credentials',
          }),
          signal: AbortSignal.timeout(15000),
        },
      );
      const tokenJson = (await tokenRes.json()) as { access_token?: string; error_description?: string };
      if (!tokenRes.ok || !tokenJson.access_token) {
        return {
          ok: false,
          httpCode: tokenRes.status,
          apiResponse: JSON.stringify(tokenJson).slice(0, 600),
          errorMessage: tokenJson.error_description || 'Microsoft OAuth2 token exchange failed.',
          mode: 'live',
          retryable: isRetryableHttpCode(tokenRes.status),
        };
      }

      const graphPayload = {
        message: {
          subject: params.subject,
          body: { contentType: 'HTML', content: cidHtml },
          toRecipients: [{ emailAddress: { address: email } }],
          attachments: [
            ...cidAttachments.map((img) => ({
              '@odata.type': '#microsoft.graph.fileAttachment',
              name: img.filename,
              contentType: img.mimeType,
              contentBytes: img.base64Content,
              contentId: img.cid,
              isInline: true,
            })),
            ...fileAttachments.map((att) => ({
              '@odata.type': '#microsoft.graph.fileAttachment',
              name: att.filename,
              contentType: att.mimeType,
              contentBytes: att.base64,
              isInline: false,
            })),
          ],
        },
        saveToSentItems: true,
      };
      const sendRes = await fetch(
        `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender_email)}/sendMail`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenJson.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(graphPayload),
          signal: AbortSignal.timeout(20000),
        },
      );
      const bodyText = await sendRes.text();
      return {
        ok: sendRes.ok,
        httpCode: sendRes.status,
        apiResponse: bodyText || JSON.stringify({ status: sendRes.statusText }),
        errorMessage: sendRes.ok ? '' : `Microsoft Graph sendMail returned HTTP ${sendRes.status}`,
        mode: 'live',
        retryable: !sendRes.ok && isRetryableHttpCode(sendRes.status),
      };
    }

    if (provider.slug === 'amazon_ses') {
      const { key, secret, region } = provider.config;
      if (!key || !secret || !region) {
        return {
          ok: false,
          httpCode: 400,
          apiResponse: '',
          errorMessage: 'Amazon SES requires IAM access key, secret key, and region.',
          mode: 'live',
          retryable: false,
        };
      }
      const sesClient = new SESv2Client({
        region,
        credentials: { accessKeyId: key, secretAccessKey: secret },
      });
      const result = await sesClient.send(
        new SendEmailCommand({
          FromEmailAddress: `${fromName} <${fromAddress}>`,
          Destination: { ToAddresses: [email] },
          Content: {
            Simple: {
              Subject: { Data: params.subject, Charset: 'UTF-8' },
              Body: {
                Html: { Data: cidHtml, Charset: 'UTF-8' },
              },
            },
          },
        }),
      );
      return {
        ok: true,
        httpCode: 200,
        apiResponse: JSON.stringify({ messageId: result.MessageId }),
        errorMessage: '',
        mode: 'live',
        retryable: false,
      };
    }

    if (provider.slug === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${provider.config.api_key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${fromName} <${fromAddress}>`,
          to: [email],
          subject: params.subject,
          html: cidHtml,
          attachments: fileAttachments.map((att) => ({
            filename: att.filename,
            content: att.base64,
          })),
        }),
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      return {
        ok: res.ok,
        httpCode: res.status,
        apiResponse: text.slice(0, 1000),
        errorMessage: res.ok ? '' : `Resend returned HTTP ${res.status}`,
        mode: 'live',
        retryable: !res.ok && isRetryableHttpCode(res.status),
      };
    }

    if (provider.slug === 'sendgrid') {
      const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${provider.config.api_key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email }] }],
          from: { email: fromAddress, name: fromName },
          subject: params.subject,
          content: [{ type: 'text/html', value: cidHtml }],
          attachments:
            fileAttachments.length > 0
              ? fileAttachments.map((att) => ({
                  content: att.base64,
                  filename: att.filename,
                  type: att.mimeType,
                  disposition: 'attachment',
                }))
              : undefined,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      return {
        ok: res.ok,
        httpCode: res.status,
        apiResponse: text || JSON.stringify({ accepted: res.ok }),
        errorMessage: res.ok ? '' : `SendGrid returned HTTP ${res.status}`,
        mode: 'live',
        retryable: !res.ok && isRetryableHttpCode(res.status),
      };
    }

    if (provider.slug === 'postmark') {
      const res = await fetch('https://api.postmarkapp.com/email', {
        method: 'POST',
        headers: {
          'X-Postmark-Server-Token': provider.config.server_token || '',
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          From: `${fromName} <${fromAddress}>`,
          To: email,
          Subject: params.subject,
          HtmlBody: cidHtml,
          Attachments:
            fileAttachments.length > 0
              ? fileAttachments.map((att) => ({
                  Name: att.filename,
                  Content: att.base64,
                  ContentType: att.mimeType,
                }))
              : undefined,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      return {
        ok: res.ok,
        httpCode: res.status,
        apiResponse: text.slice(0, 1000),
        errorMessage: res.ok ? '' : `Postmark returned HTTP ${res.status}`,
        mode: 'live',
        retryable: !res.ok && isRetryableHttpCode(res.status),
      };
    }

    if (provider.slug === 'brevo') {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': provider.config.api_key || '',
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromAddress },
          to: [{ email }],
          subject: params.subject,
          htmlContent: cidHtml,
          attachment:
            fileAttachments.length > 0
              ? fileAttachments.map((att) => ({ name: att.filename, content: att.base64 }))
              : undefined,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      return {
        ok: res.ok,
        httpCode: res.status,
        apiResponse: text.slice(0, 1000),
        errorMessage: res.ok ? '' : `Brevo returned HTTP ${res.status}`,
        mode: 'live',
        retryable: !res.ok && isRetryableHttpCode(res.status),
      };
    }

    // Mailgun
    const base =
      provider.config.region === 'eu'
        ? 'https://api.eu.mailgun.net/v3'
        : 'https://api.mailgun.net/v3';
    const form = new FormData();
    form.append('from', `${fromName} <${fromAddress}>`);
    form.append('to', email);
    form.append('subject', params.subject);
    form.append('html', cidHtml);
    for (const att of fileAttachments) {
      form.append('attachment', new Blob([new Uint8Array(att.buffer)], { type: att.mimeType }), att.filename);
    }
    const auth = Buffer.from(`api:${provider.config.api_key || ''}`).toString('base64');
    const res = await fetch(`${base}/${encodeURIComponent(provider.config.domain || '')}/messages`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}` },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    return {
      ok: res.ok,
      httpCode: res.status,
      apiResponse: text.slice(0, 1000),
      errorMessage: res.ok ? '' : `Mailgun returned HTTP ${res.status}`,
      mode: 'live',
      retryable: !res.ok && isRetryableHttpCode(res.status),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Email provider dispatch error';
    return {
      ok: false,
      httpCode: 0,
      apiResponse: '',
      errorMessage: msg,
      mode: 'live',
      retryable: true,
    };
  }
}
