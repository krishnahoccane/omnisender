<?php

namespace App\Services;

use App\Models\EmailProvider;
use Aws\SesV2\SesV2Client;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;

class EmailDispatcher
{
    public function send(EmailProvider $provider, string $to, string $subject, string $htmlBody, string $senderName = '', array $attachments = []): array
    {
        $cleanTo = trim($to);
        if (! filter_var($cleanTo, FILTER_VALIDATE_EMAIL)) {
            return [
                'ok' => false,
                'http_code' => 422,
                'api_response' => '',
                'error_message' => "Invalid recipient email address: {$cleanTo}",
                'retryable' => false,
            ];
        }

        if ($provider->delivery_mode !== 'live') {
            return [
                'ok' => true,
                'http_code' => 200,
                'api_response' => json_encode(['status' => 'sandbox_accepted', 'provider' => $provider->slug, 'to' => $cleanTo]),
                'error_message' => '',
                'retryable' => false,
            ];
        }

        $cfg = $provider->getConfigArray();
        $fromAddress = trim($provider->from_address ?: ($cfg['sender_email'] ?? $cfg['username'] ?? ''));
        $fromName = trim($senderName ?: $provider->from_name ?: 'RelayDesk');
        $resolvedFiles = $this->resolveAttachments($attachments);

        try {
            return match ($provider->slug) {
                'smtp' => $this->sendSmtp($cfg, $fromAddress, $fromName, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                'microsoft_graph' => $this->sendMicrosoftGraph($cfg, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                'mailgun' => $this->sendMailgun($cfg, $fromAddress, $fromName, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                'amazon_ses' => $this->sendAmazonSes($cfg, $fromAddress, $fromName, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                'postmark' => $this->sendPostmark($cfg, $fromAddress, $fromName, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                'brevo' => $this->sendBrevo($cfg, $fromAddress, $fromName, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                'resend' => $this->sendResend($cfg, $fromAddress, $fromName, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                'sendgrid' => $this->sendSendGrid($cfg, $fromAddress, $fromName, $cleanTo, $subject, $htmlBody, $resolvedFiles),
                default => ['ok' => false, 'http_code' => 400, 'api_response' => '', 'error_message' => "Unsupported provider: {$provider->slug}", 'retryable' => false],
            };
        } catch (\Throwable $e) {
            return [
                'ok' => false,
                'http_code' => 0,
                'api_response' => '',
                'error_message' => substr($e->getMessage(), 0, 500),
                'retryable' => true,
            ];
        }
    }

    private function resolveAttachments(array $attachments): array
    {
        $uploadsDir = realpath(storage_path('app/uploads'));
        if (! $uploadsDir) {
            return [];
        }
        $files = [];
        foreach ($attachments as $att) {
            $stored = basename((string) ($att['stored_name'] ?? ''));
            if ($stored === '') {
                continue;
            }
            $full = realpath($uploadsDir.DIRECTORY_SEPARATOR.$stored);
            if ($full && str_starts_with($full, $uploadsDir.DIRECTORY_SEPARATOR) && is_file($full)) {
                $files[] = [
                    'path' => $full,
                    'name' => $att['original_name'] ?? $stored,
                    'mime' => $att['mime_type'] ?? 'application/octet-stream',
                    'content' => file_get_contents($full),
                ];
            }
        }
        return $files;
    }

    private function formatHttpResult(\Illuminate\Http\Client\Response $res): array
    {
        $status = $res->status();
        $ok = $res->successful();
        return [
            'ok' => $ok,
            'http_code' => $status,
            'api_response' => substr($res->body(), 0, 1200),
            'error_message' => $ok ? '' : "Provider returned HTTP {$status}",
            'retryable' => $status === 429 || $status >= 500,
        ];
    }

    private function sendSmtp(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $enc = strtolower((string) ($cfg['encryption'] ?? 'tls'));
        $port = (int) ($cfg['port'] ?? 587);
        $scheme = $enc === 'ssl' ? 'smtps' : 'smtp';

        Config::set('mail.mailers.dynamic_smtp', [
            'transport' => 'smtp',
            'scheme' => $scheme,
            'host' => $cfg['host'] ?? '',
            'port' => $port,
            'username' => ($cfg['username'] ?? '') !== '' ? $cfg['username'] : null,
            'password' => ($cfg['password'] ?? '') !== '' ? $cfg['password'] : null,
            'timeout' => 20,
        ]);
        Mail::purge('dynamic_smtp');

        Mail::mailer('dynamic_smtp')->html($html, function ($message) use ($fromAddr, $fromName, $to, $subject, $files) {
            $message->from($fromAddr, $fromName)->to($to)->subject($subject);
            foreach ($files as $f) {
                $message->attach($f['path'], ['as' => $f['name'], 'mime' => $f['mime']]);
            }
        });

        return ['ok' => true, 'http_code' => 250, 'api_response' => 'SMTP message accepted.', 'error_message' => '', 'retryable' => false];
    }

    private function sendMicrosoftGraph(array $cfg, string $to, string $subject, string $html, array $files): array
    {
        $tenantId = trim((string) ($cfg['tenant_id'] ?? ''));
        $senderEmail = trim((string) ($cfg['sender_email'] ?? ''));
        if ($tenantId === '' || $senderEmail === '') {
            return ['ok' => false, 'http_code' => 400, 'api_response' => '', 'error_message' => 'Microsoft Graph tenant_id and sender_email are required.', 'retryable' => false];
        }
        $tokenRes = Http::asForm()->timeout(15)->post("https://login.microsoftonline.com/{$tenantId}/oauth2/v2.0/token", [
            'client_id' => $cfg['client_id'] ?? '',
            'client_secret' => $cfg['client_secret'] ?? '',
            'scope' => 'https://graph.microsoft.com/.default',
            'grant_type' => 'client_credentials',
        ]);
        if (! $tokenRes->successful()) {
            return $this->formatHttpResult($tokenRes);
        }
        $accessToken = (string) ($tokenRes->json('access_token') ?? '');
        if ($accessToken === '') {
            return ['ok' => false, 'http_code' => 502, 'api_response' => '', 'error_message' => 'Microsoft Graph returned an empty access token.', 'retryable' => true];
        }
        $sender = rawurlencode($senderEmail);

        $atts = array_map(fn ($f) => [
            '@odata.type' => '#microsoft.graph.fileAttachment',
            'name' => $f['name'],
            'contentType' => $f['mime'],
            'contentBytes' => base64_encode($f['content']),
        ], $files);

        $message = [
            'subject' => $subject,
            'body' => ['contentType' => 'HTML', 'content' => $html],
            'toRecipients' => [['emailAddress' => ['address' => $to]]],
        ];
        if (! empty($atts)) {
            $message['attachments'] = $atts;
        }

        $res = Http::withToken($accessToken)->timeout(25)->post("https://graph.microsoft.com/v1.0/users/{$sender}/sendMail", [
            'message' => $message,
            'saveToSentItems' => true,
        ]);

        return $this->formatHttpResult($res);
    }

    private function sendMailgun(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $base = ($cfg['region'] ?? 'us') === 'eu' ? 'https://api.eu.mailgun.net' : 'https://api.mailgun.net';
        $domain = trim((string) ($cfg['domain'] ?? ''));
        $req = Http::withBasicAuth('api', $cfg['api_key'] ?? '')->timeout(25)->asMultipart();
        foreach ($files as $f) {
            $req = $req->attach('attachment', $f['content'], $f['name']);
        }
        $res = $req->post("{$base}/v3/{$domain}/messages", [
            ['name' => 'from', 'contents' => "{$fromName} <{$fromAddr}>"],
            ['name' => 'to', 'contents' => $to],
            ['name' => 'subject', 'contents' => $subject],
            ['name' => 'html', 'contents' => $html],
        ]);
        return $this->formatHttpResult($res);
    }

    private function sendAmazonSes(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $client = new SesV2Client([
            'version' => 'latest',
            'region' => $cfg['region'] ?? 'us-east-1',
            'credentials' => [
                'key' => $cfg['key'] ?? '',
                'secret' => $cfg['secret'] ?? '',
            ],
        ]);

        if (empty($files)) {
            $result = $client->sendEmail([
                'FromEmailAddress' => "{$fromName} <{$fromAddr}>",
                'Destination' => ['ToAddresses' => [$to]],
                'Content' => [
                    'Simple' => [
                        'Subject' => ['Data' => $subject, 'Charset' => 'UTF-8'],
                        'Body' => ['Html' => ['Data' => $html, 'Charset' => 'UTF-8']],
                    ],
                ],
            ]);
        } else {
            $cleanFrom = str_replace(["\r", "\n"], '', $fromAddr);
            $cleanName = str_replace(["\r", "\n", '"'], '', $fromName);
            $cleanTo = str_replace(["\r", "\n"], '', $to);
            $cleanSubj = '=?UTF-8?B?'.base64_encode(str_replace(["\r", "\n"], '', $subject)).'?=';
            $encodedFrom = $cleanName !== '' ? '=?UTF-8?B?'.base64_encode($cleanName)."?= <{$cleanFrom}>" : $cleanFrom;

            $boundary = '=_RelayDesk_'.bin2hex(random_bytes(8));
            $raw = "From: {$encodedFrom}\r\nTo: <{$cleanTo}>\r\nSubject: {$cleanSubj}\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"{$boundary}\"\r\n\r\n";
            $raw .= "--{$boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n";
            $raw .= chunk_split(base64_encode($html))."\r\n";
            foreach ($files as $f) {
                $safeName = str_replace(["\r", "\n", '"'], '', (string) $f['name']);
                $safeMime = preg_replace('/[^a-zA-Z0-9.+\/\-]/', '', (string) $f['mime']) ?: 'application/octet-stream';
                $raw .= "--{$boundary}\r\nContent-Type: {$safeMime}; name=\"{$safeName}\"\r\nContent-Disposition: attachment; filename=\"{$safeName}\"\r\nContent-Transfer-Encoding: base64\r\n\r\n";
                $raw .= chunk_split(base64_encode($f['content']));
            }
            $raw .= "--{$boundary}--\r\n";
            $result = $client->sendEmail([
                'Content' => ['Raw' => ['Data' => $raw]],
            ]);
        }

        return [
            'ok' => true,
            'http_code' => 200,
            'api_response' => json_encode(['messageId' => $result->get('MessageId')]),
            'error_message' => '',
            'retryable' => false,
        ];
    }

    private function sendPostmark(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $res = Http::withHeaders([
            'X-Postmark-Server-Token' => $cfg['server_token'] ?? '',
            'Accept' => 'application/json',
        ])->timeout(25)->post('https://api.postmarkapp.com/email', [
            'From' => "{$fromName} <{$fromAddr}>",
            'To' => $to,
            'Subject' => $subject,
            'HtmlBody' => $html,
            'Attachments' => array_map(fn ($f) => [
                'Name' => $f['name'],
                'Content' => base64_encode($f['content']),
                'ContentType' => $f['mime'],
            ], $files),
        ]);
        return $this->formatHttpResult($res);
    }

    private function sendBrevo(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $payload = [
            'sender' => ['name' => $fromName, 'email' => $fromAddr],
            'to' => [['email' => $to]],
            'subject' => $subject,
            'htmlContent' => $html,
        ];
        if (! empty($files)) {
            $payload['attachment'] = array_map(fn ($f) => [
                'name' => $f['name'],
                'content' => base64_encode($f['content']),
            ], $files);
        }
        $res = Http::withHeaders(['api-key' => $cfg['api_key'] ?? ''])->timeout(25)->post('https://api.brevo.com/v3/smtp/email', $payload);
        return $this->formatHttpResult($res);
    }

    private function sendResend(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $payload = [
            'from' => "{$fromName} <{$fromAddr}>",
            'to' => [$to],
            'subject' => $subject,
            'html' => $html,
        ];
        if (! empty($files)) {
            $payload['attachments'] = array_map(fn ($f) => [
                'filename' => $f['name'],
                'content' => base64_encode($f['content']),
            ], $files);
        }
        $res = Http::withToken($cfg['api_key'] ?? '')->timeout(25)->post('https://api.resend.com/emails', $payload);
        return $this->formatHttpResult($res);
    }

    private function sendSendGrid(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $payload = [
            'personalizations' => [['to' => [['email' => $to]]]],
            'from' => ['email' => $fromAddr, 'name' => $fromName],
            'subject' => $subject,
            'content' => [['type' => 'text/html', 'value' => $html]],
        ];
        if (! empty($files)) {
            $payload['attachments'] = array_map(fn ($f) => [
                'content' => base64_encode($f['content']),
                'filename' => $f['name'],
                'type' => $f['mime'],
                'disposition' => 'attachment',
            ], $files);
        }
        $res = Http::withToken($cfg['api_key'] ?? '')->timeout(25)->post('https://api.sendgrid.com/v3/mail/send', $payload);
        return $this->formatHttpResult($res);
    }
}
