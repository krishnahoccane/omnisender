<?php
declare(strict_types=1);

namespace RelayDesk\Services;

use CURLFile;
use RelayDesk\Core\Config;
use RelayDesk\Core\HttpClient;
use RelayDesk\Core\Security;

final class WhatsAppDispatcher
{
    public static function send(array $provider, string $to, string $message, array $attachments = [], ?string $fileUrl = null): array
    {
        $cleanTo = trim($to);
        if ($cleanTo === '') {
            return [
                'ok' => false,
                'http_code' => 422,
                'api_response' => '',
                'error_message' => 'Recipient phone number is empty.',
                'retryable' => false,
            ];
        }

        if (($provider['delivery_mode'] ?? 'sandbox') !== 'live') {
            return [
                'ok' => true,
                'http_code' => 200,
                'api_response' => (string) json_encode(['status' => 'sandbox_accepted', 'to' => $cleanTo, 'provider' => 'webglit']),
                'error_message' => '',
                'retryable' => false,
            ];
        }

        $appKey = Config::decrypt($provider['app_key_enc'] ?? null);
        $authKey = Config::decrypt($provider['auth_key_enc'] ?? null);
        if ($appKey === '' || $authKey === '') {
            return [
                'ok' => false,
                'http_code' => 400,
                'api_response' => '',
                'error_message' => 'Webglit appkey and authkey are not configured.',
                'retryable' => false,
            ];
        }

        try {
            $endpoint = Security::validateExternalHttpUrl((string) ($provider['endpoint_url'] ?? 'https://api.webglit.com/api/create-message'));
            $postFields = [
                'appkey' => $appKey,
                'authkey' => $authKey,
                'to' => $cleanTo,
                'message' => $message,
            ];

            if ($fileUrl !== null && trim($fileUrl) !== '') {
                $postFields['file'] = Security::validateExternalHttpUrl($fileUrl);
            } elseif (!empty($attachments)) {
                $first = $attachments[0];
                $stored = (string) ($first['stored_name'] ?? '');
                $fullPath = Security::resolveUploadPath($stored);
                if ($fullPath !== null) {
                    $mime = (string) ($first['mime_type'] ?? 'application/octet-stream');
                    $orig = (string) ($first['original_name'] ?? $stored);
                    $postFields['file'] = new CURLFile($fullPath, $mime, $orig);
                }
            }

            $res = HttpClient::request('POST', $endpoint, [], $postFields, 25);
            $status = (int) $res['status'];
            $body = substr((string) $res['body'], 0, 1200);
            $ok = (bool) $res['ok'];

            return [
                'ok' => $ok,
                'http_code' => $status,
                'api_response' => $body,
                'error_message' => $ok ? '' : "Webglit API returned HTTP {$status}",
                'retryable' => $status === 429 || $status >= 500,
            ];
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
}
