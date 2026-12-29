<?php
declare(strict_types=1);

namespace RelayDesk\Services;

use RelayDesk\Core\Config;
use RelayDesk\Core\HttpClient;
use RelayDesk\Core\Security;

final class EmailDispatcher
{
    public static function decodeConfig(array $provider): array
    {
        $raw = Config::decrypt($provider['config_enc'] ?? null);
        if ($raw === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    public static function send(array $provider, string $to, string $subject, string $htmlBody, array $attachments = []): array
    {
        $cleanTo = trim($to);
        if (!filter_var($cleanTo, FILTER_VALIDATE_EMAIL)) {
            return [
                'ok' => false,
                'http_code' => 422,
                'api_response' => '',
                'error_message' => 'Recipient email address is invalid.',
                'retryable' => false,
            ];
        }

        $slug = (string) ($provider['slug'] ?? 'smtp');
        if (($provider['delivery_mode'] ?? 'sandbox') !== 'live') {
            return [
                'ok' => true,
                'http_code' => 200,
                'api_response' => (string) json_encode(['status' => 'sandbox_accepted', 'provider' => $slug, 'to' => $cleanTo]),
                'error_message' => '',
                'retryable' => false,
            ];
        }

        $cfg = self::decodeConfig($provider);
        $fromAddr = trim((string) ($provider['from_address'] ?? ''));
        $fromName = trim((string) ($provider['from_name'] ?? 'RelayDesk'));
        if ($fromAddr === '' && $slug === 'microsoft_graph') {
            $fromAddr = trim((string) ($cfg['sender_email'] ?? ''));
        }
        if (!filter_var($fromAddr, FILTER_VALIDATE_EMAIL)) {
            return [
                'ok' => false,
                'http_code' => 400,
                'api_response' => '',
                'error_message' => 'Provider From Email address is missing or invalid.',
                'retryable' => false,
            ];
        }

        // Load validated attachment bytes from confined storage/uploads
        $loadedFiles = [];
        foreach ($attachments as $att) {
            $stored = (string) ($att['stored_name'] ?? '');
            $full = Security::resolveUploadPath($stored);
            if ($full === null) {
                continue;
            }
            $bytes = @file_get_contents($full);
            if ($bytes === false) {
                continue;
            }
            $loadedFiles[] = [
                'name' => (string) ($att['original_name'] ?? $stored),
                'mime' => (string) ($att['mime_type'] ?? 'application/octet-stream'),
                'content' => $bytes,
            ];
        }

        try {
            return match ($slug) {
                'smtp' => self::sendSmtp($cfg, $fromAddr, $fromName, $cleanTo, $subject, $htmlBody, $loadedFiles),
                'resend' => self::sendResend($cfg, $fromAddr, $fromName, $cleanTo, $subject, $htmlBody, $loadedFiles),
                'brevo' => self::sendBrevo($cfg, $fromAddr, $fromName, $cleanTo, $subject, $htmlBody, $loadedFiles),
                'sendgrid' => self::sendSendGrid($cfg, $fromAddr, $fromName, $cleanTo, $subject, $htmlBody, $loadedFiles),
                'postmark' => self::sendPostmark($cfg, $fromAddr, $fromName, $cleanTo, $subject, $htmlBody, $loadedFiles),
                'mailgun' => self::sendMailgun($cfg, $fromAddr, $fromName, $cleanTo, $subject, $htmlBody, $loadedFiles),
                'microsoft_graph' => self::sendMicrosoftGraph($cfg, $fromAddr, $cleanTo, $subject, $htmlBody, $loadedFiles),
                'amazon_ses' => self::sendAmazonSesV2($cfg, $fromAddr, $fromName, $cleanTo, $subject, $htmlBody, $loadedFiles),
                default => ['ok' => false, 'http_code' => 400, 'api_response' => '', 'error_message' => "Unsupported provider: {$slug}", 'retryable' => false],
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

    public static function formatResult(array $res, string $label): array
    {
        $status = (int) $res['status'];
        $body = substr((string) $res['body'], 0, 1200);
        $ok = (bool) $res['ok'];
        return [
            'ok' => $ok,
            'http_code' => $status,
            'api_response' => $body,
            'error_message' => $ok ? '' : "{$label} returned HTTP {$status}",
            'retryable' => $status === 429 || $status >= 500,
        ];
    }

    private static function buildMimeMessage(string $fromAddr, string $fromName, string $to, string $subject, string $htmlBody, array $files): string
    {
        $cleanFrom = str_replace(["\r", "\n"], '', $fromAddr);
        $cleanName = str_replace(["\r", "\n", '"'], '', $fromName);
        $cleanTo = str_replace(["\r", "\n"], '', $to);
        $cleanSubj = str_replace(["\r", "\n"], '', $subject);
        $encodedSubj = '=?UTF-8?B?' . base64_encode($cleanSubj) . '?=';
        $encodedFrom = $cleanName !== '' ? '=?UTF-8?B?' . base64_encode($cleanName) . "?= <{$cleanFrom}>" : $cleanFrom;

        $domain = substr(strrchr($cleanFrom, '@') ?: '@localhost', 1);
        $msgId = '<' . bin2hex(random_bytes(12)) . '@' . $domain . '>';
        $boundary = 'b_' . bin2hex(random_bytes(12));
        $altBoundary = 'a_' . bin2hex(random_bytes(12));

        $plain = trim(strip_tags(preg_replace('/<br\s*\/?>/i', "\n", $htmlBody) ?? $htmlBody));

        $headers = [
            'Date: ' . date('r'),
            'Message-ID: ' . $msgId,
            'From: ' . $encodedFrom,
            'To: <' . $cleanTo . '>',
            'Subject: ' . $encodedSubj,
            'MIME-Version: 1.0',
        ];

        $body = '';
        if (empty($files)) {
            $headers[] = 'Content-Type: multipart/alternative; boundary="' . $altBoundary . '"';
            $body .= "--{$altBoundary}\r\n";
            $body .= "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n";
            $body .= chunk_split(base64_encode($plain)) . "\r\n";
            $body .= "--{$altBoundary}\r\n";
            $body .= "Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n";
            $body .= chunk_split(base64_encode($htmlBody)) . "\r\n";
            $body .= "--{$altBoundary}--\r\n";
        } else {
            $headers[] = 'Content-Type: multipart/mixed; boundary="' . $boundary . '"';
            $body .= "--{$boundary}\r\n";
            $body .= 'Content-Type: multipart/alternative; boundary="' . $altBoundary . "\"\r\n\r\n";
            $body .= "--{$altBoundary}\r\n";
            $body .= "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n";
            $body .= chunk_split(base64_encode($plain)) . "\r\n";
            $body .= "--{$altBoundary}\r\n";
            $body .= "Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n";
            $body .= chunk_split(base64_encode($htmlBody)) . "\r\n";
            $body .= "--{$altBoundary}--\r\n";

            foreach ($files as $f) {
                $safeFile = str_replace(["\r", "\n", '"'], '', $f['name']);
                $mime = preg_replace('/[^a-zA-Z0-9.+\/\-]/', '', $f['mime']) ?: 'application/octet-stream';
                $body .= "--{$boundary}\r\n";
                $body .= "Content-Type: {$mime}; name=\"{$safeFile}\"\r\n";
                $body .= "Content-Transfer-Encoding: base64\r\n";
                $body .= "Content-Disposition: attachment; filename=\"{$safeFile}\"\r\n\r\n";
                $body .= chunk_split(base64_encode($f['content'])) . "\r\n";
            }
            $body .= "--{$boundary}--\r\n";
        }

        return implode("\r\n", $headers) . "\r\n\r\n" . $body;
    }

    public static function sendSmtp(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $htmlBody, array $files = []): array
    {
        $host = trim((string) ($cfg['host'] ?? ''));
        $port = (int) ($cfg['port'] ?? 587);
        $enc = strtolower(trim((string) ($cfg['encryption'] ?? 'tls')));
        $user = (string) ($cfg['username'] ?? '');
        $pass = (string) ($cfg['password'] ?? '');

        if ($host === '' || $port < 1 || $port > 65535) {
            return ['ok' => false, 'http_code' => 400, 'api_response' => '', 'error_message' => 'SMTP host and valid port are required.', 'retryable' => false];
        }

        $target = ($enc === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port;
        $ctx = stream_context_create([
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'allow_self_signed' => false],
        ]);
        $sock = @stream_socket_client($target, $errno, $errstr, 12, STREAM_CLIENT_CONNECT, $ctx);
        if (!$sock) {
            throw new \RuntimeException("SMTP connect failed: {$errstr} ({$errno})");
        }
        stream_set_timeout($sock, 15);

        $read = static function () use ($sock): string {
            $out = '';
            while (($line = fgets($sock, 515)) !== false) {
                $out .= $line;
                if (isset($line[3]) && $line[3] === ' ') {
                    break;
                }
            }
            return $out;
        };
        $cmd = static function (string $line, array $expect) use ($sock, $read): string {
            fwrite($sock, $line . "\r\n");
            $resp = $read();
            $code = (int) substr($resp, 0, 3);
            if (!in_array($code, $expect, true)) {
                throw new \RuntimeException('SMTP error: ' . trim($resp));
            }
            return $resp;
        };

        try {
            $greet = $read();
            if ((int) substr($greet, 0, 3) !== 220) {
                throw new \RuntimeException('SMTP greeting error: ' . trim($greet));
            }
            $heloHost = preg_replace('/[^A-Za-z0-9.-]/', '', (string) ($_SERVER['SERVER_NAME'] ?? 'localhost')) ?: 'localhost';
            $cmd("EHLO {$heloHost}", [250]);

            if ($enc === 'tls') {
                $cmd('STARTTLS', [220]);
                if (!stream_socket_enable_crypto($sock, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
                    throw new \RuntimeException('STARTTLS handshake failed.');
                }
                $cmd("EHLO {$heloHost}", [250]);
            }

            if ($user !== '') {
                $cmd('AUTH LOGIN', [334]);
                $cmd(base64_encode($user), [334]);
                $cmd(base64_encode($pass), [235]);
            }

            $cleanFrom = str_replace(["\r", "\n"], '', $fromAddr);
            $cleanTo = str_replace(["\r", "\n"], '', $to);
            $cmd("MAIL FROM:<{$cleanFrom}>", [250]);
            $cmd("RCPT TO:<{$cleanTo}>", [250, 251]);
            $cmd('DATA', [354]);

            $mime = self::buildMimeMessage($fromAddr, $fromName, $to, $subject, $htmlBody, $files);
            // Dot-stuff lines beginning with '.'
            $stuffed = preg_replace('/^\./m', '..', $mime) ?? $mime;
            fwrite($sock, $stuffed . "\r\n.\r\n");
            $dataResp = $read();
            if ((int) substr($dataResp, 0, 3) !== 250) {
                throw new \RuntimeException('SMTP DATA rejected: ' . trim($dataResp));
            }
            @fwrite($sock, "QUIT\r\n");
            fclose($sock);

            return [
                'ok' => true,
                'http_code' => 250,
                'api_response' => trim(substr($dataResp, 0, 500)),
                'error_message' => '',
                'retryable' => false,
            ];
        } catch (\Throwable $e) {
            @fclose($sock);
            throw $e;
        }
    }

    private static function sendResend(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $payload = [
            'from' => $fromName !== '' ? "{$fromName} <{$fromAddr}>" : $fromAddr,
            'to' => [$to],
            'subject' => $subject,
            'html' => $html,
        ];
        if (!empty($files)) {
            $payload['attachments'] = array_map(static fn ($f) => ['filename' => $f['name'], 'content' => base64_encode($f['content'])], $files);
        }
        $res = HttpClient::request('POST', 'https://api.resend.com/emails', [
            'Authorization: Bearer ' . ($cfg['api_key'] ?? ''),
            'Content-Type: application/json',
        ], json_encode($payload));
        return self::formatResult($res, 'Resend');
    }

    private static function sendBrevo(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $payload = [
            'sender' => ['email' => $fromAddr, 'name' => $fromName],
            'to' => [['email' => $to]],
            'subject' => $subject,
            'htmlContent' => $html,
        ];
        if (!empty($files)) {
            $payload['attachment'] = array_map(static fn ($f) => ['name' => $f['name'], 'content' => base64_encode($f['content'])], $files);
        }
        $res = HttpClient::request('POST', 'https://api.brevo.com/v3/smtp/email', [
            'api-key: ' . ($cfg['api_key'] ?? ''),
            'Content-Type: application/json',
        ], json_encode($payload));
        return self::formatResult($res, 'Brevo');
    }

    private static function sendSendGrid(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $payload = [
            'personalizations' => [['to' => [['email' => $to]]]],
            'from' => ['email' => $fromAddr, 'name' => $fromName],
            'subject' => $subject,
            'content' => [['type' => 'text/html', 'value' => $html]],
        ];
        if (!empty($files)) {
            $payload['attachments'] = array_map(static fn ($f) => [
                'filename' => $f['name'],
                'type' => $f['mime'],
                'content' => base64_encode($f['content']),
            ], $files);
        }
        $res = HttpClient::request('POST', 'https://api.sendgrid.com/v3/mail/send', [
            'Authorization: Bearer ' . ($cfg['api_key'] ?? ''),
            'Content-Type: application/json',
        ], json_encode($payload));
        return self::formatResult($res, 'SendGrid');
    }

    private static function sendPostmark(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $payload = [
            'From' => $fromName !== '' ? "{$fromName} <{$fromAddr}>" : $fromAddr,
            'To' => $to,
            'Subject' => $subject,
            'HtmlBody' => $html,
        ];
        if (!empty($files)) {
            $payload['Attachments'] = array_map(static fn ($f) => [
                'Name' => $f['name'],
                'ContentType' => $f['mime'],
                'Content' => base64_encode($f['content']),
            ], $files);
        }
        $res = HttpClient::request('POST', 'https://api.postmarkapp.com/email', [
            'X-Postmark-Server-Token: ' . ($cfg['server_token'] ?? ''),
            'Accept: application/json',
            'Content-Type: application/json',
        ], json_encode($payload));
        return self::formatResult($res, 'Postmark');
    }

    private static function sendMailgun(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $domain = trim((string) ($cfg['domain'] ?? ''));
        $host = strtolower((string) ($cfg['region'] ?? 'us')) === 'eu' ? 'api.eu.mailgun.net' : 'api.mailgun.net';
        $fields = [
            'from' => $fromName !== '' ? "{$fromName} <{$fromAddr}>" : $fromAddr,
            'to' => $to,
            'subject' => $subject,
            'html' => $html,
        ];
        $tmpFiles = [];
        if (!empty($files)) {
            foreach ($files as $idx => $f) {
                $tmp = tempnam(sys_get_temp_dir(), 'mg_');
                if ($tmp !== false) {
                    file_put_contents($tmp, $f['content']);
                    $tmpFiles[] = $tmp;
                    $fields["attachment[{$idx}]"] = new \CURLFile($tmp, $f['mime'], $f['name']);
                }
            }
        }
        try {
            $res = HttpClient::request('POST', "https://{$host}/v3/{$domain}/messages", [
                'Authorization: Basic ' . base64_encode('api:' . ($cfg['api_key'] ?? '')),
            ], $fields);
        } finally {
            foreach ($tmpFiles as $t) {
                @unlink($t);
            }
        }
        return self::formatResult($res, 'Mailgun');
    }

    private static function sendMicrosoftGraph(array $cfg, string $sender, string $to, string $subject, string $html, array $files): array
    {
        $tenant = trim((string) ($cfg['tenant_id'] ?? ''));
        $tokenBody = http_build_query([
            'client_id' => (string) ($cfg['client_id'] ?? ''),
            'client_secret' => (string) ($cfg['client_secret'] ?? ''),
            'scope' => 'https://graph.microsoft.com/.default',
            'grant_type' => 'client_credentials',
        ]);
        $tokenRes = HttpClient::request('POST', "https://login.microsoftonline.com/{$tenant}/oauth2/v2.0/token", [
            'Content-Type: application/x-www-form-urlencoded',
        ], $tokenBody);
        $tokenJson = json_decode($tokenRes['body'], true);
        if (!$tokenRes['ok'] || empty($tokenJson['access_token'])) {
            return self::formatResult($tokenRes, 'Microsoft OAuth');
        }

        $message = [
            'subject' => $subject,
            'body' => ['contentType' => 'HTML', 'content' => $html],
            'toRecipients' => [['emailAddress' => ['address' => $to]]],
        ];
        if (!empty($files)) {
            $message['attachments'] = array_map(static fn ($f) => [
                '@odata.type' => '#microsoft.graph.fileAttachment',
                'name' => $f['name'],
                'contentType' => $f['mime'],
                'contentBytes' => base64_encode($f['content']),
            ], $files);
        }
        $res = HttpClient::request(
            'POST',
            'https://graph.microsoft.com/v1.0/users/' . rawurlencode($sender) . '/sendMail',
            [
                'Authorization: Bearer ' . $tokenJson['access_token'],
                'Content-Type: application/json',
            ],
            json_encode(['message' => $message, 'saveToSentItems' => true])
        );
        return self::formatResult($res, 'Microsoft Graph');
    }

    /**
     * Native PHP AWS Signature Version 4 request for Amazon SES v2 SendEmail (zero Composer SDK required).
     */
    private static function sendAmazonSesV2(array $cfg, string $fromAddr, string $fromName, string $to, string $subject, string $html, array $files): array
    {
        $accessKey = trim((string) ($cfg['key'] ?? ''));
        $secretKey = trim((string) ($cfg['secret'] ?? ''));
        $region = preg_replace('/[^a-z0-9-]/', '', strtolower((string) ($cfg['region'] ?? 'us-east-1'))) ?: 'us-east-1';
        if ($accessKey === '' || $secretKey === '') {
            return ['ok' => false, 'http_code' => 400, 'api_response' => '', 'error_message' => 'AWS Access Key and Secret are required.', 'retryable' => false];
        }

        $host = "email.{$region}.amazonaws.com";
        $uri = '/v2/email/outbound-emails';
        $url = "https://{$host}{$uri}";

        if (!empty($files)) {
            $rawMime = self::buildMimeMessage($fromAddr, $fromName, $to, $subject, $html, $files);
            $payloadArr = ['Content' => ['Raw' => ['Data' => base64_encode($rawMime)]]];
        } else {
            $payloadArr = [
                'FromEmailAddress' => $fromName !== '' ? "{$fromName} <{$fromAddr}>" : $fromAddr,
                'Destination' => ['ToAddresses' => [$to]],
                'Content' => [
                    'Simple' => [
                        'Subject' => ['Data' => $subject, 'Charset' => 'UTF-8'],
                        'Body' => ['Html' => ['Data' => $html, 'Charset' => 'UTF-8']],
                    ],
                ],
            ];
        }
        $payload = (string) json_encode($payloadArr);
        $payloadHash = hash('sha256', $payload);
        $amzDate = gmdate('Ymd\THis\Z');
        $dateStamp = gmdate('Ymd');
        $service = 'ses';

        $canonicalHeaders = "content-type:application/json\nhost:{$host}\nx-amz-date:{$amzDate}\n";
        $signedHeaders = 'content-type;host;x-amz-date';
        $canonicalRequest = "POST\n{$uri}\n\n{$canonicalHeaders}\n{$signedHeaders}\n{$payloadHash}";
        $credentialScope = "{$dateStamp}/{$region}/{$service}/aws4_request";
        $stringToSign = "AWS4-HMAC-SHA256\n{$amzDate}\n{$credentialScope}\n" . hash('sha256', $canonicalRequest);

        $kDate = hash_hmac('sha256', $dateStamp, 'AWS4' . $secretKey, true);
        $kRegion = hash_hmac('sha256', $region, $kDate, true);
        $kService = hash_hmac('sha256', $service, $kRegion, true);
        $kSigning = hash_hmac('sha256', 'aws4_request', $kService, true);
        $signature = hash_hmac('sha256', $stringToSign, $kSigning);

        $authHeader = "AWS4-HMAC-SHA256 Credential={$accessKey}/{$credentialScope}, SignedHeaders={$signedHeaders}, Signature={$signature}";
        $res = HttpClient::request('POST', $url, [
            'Content-Type: application/json',
            "Host: {$host}",
            "X-Amz-Date: {$amzDate}",
            "Authorization: {$authHeader}",
        ], $payload);

        return self::formatResult($res, 'Amazon SES');
    }
}
