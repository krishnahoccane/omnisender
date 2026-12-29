<?php

namespace App\Services;

use App\Models\WhatsAppProvider;
use Illuminate\Support\Facades\Http;

class WhatsAppDispatcher
{
    public function send(WhatsAppProvider $provider, string $to, string $message, array $attachments = [], ?string $fileUrl = null): array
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

        if ($provider->delivery_mode !== 'live') {
            return [
                'ok' => true,
                'http_code' => 200,
                'api_response' => json_encode(['status' => 'sandbox_accepted', 'to' => $cleanTo, 'provider' => 'webglit']),
                'error_message' => '',
                'retryable' => false,
            ];
        }

        $appKey = $provider->getAppKey();
        $authKey = $provider->getAuthKey();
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
            UrlSafetyGuard::validateExternalHttpUrl($provider->endpoint_url);
            $request = Http::timeout(25)->asMultipart();

            $payload = [
                ['name' => 'appkey', 'contents' => $appKey],
                ['name' => 'authkey', 'contents' => $authKey],
                ['name' => 'to', 'contents' => $cleanTo],
                ['name' => 'message', 'contents' => $message],
            ];

            if ($fileUrl) {
                UrlSafetyGuard::validateExternalHttpUrl($fileUrl);
                $payload[] = ['name' => 'file', 'contents' => $fileUrl];
            } elseif (! empty($attachments)) {
                $first = $attachments[0];
                $storedName = basename((string) ($first['stored_name'] ?? ''));
                $uploadsDir = realpath(storage_path('app/uploads'));
                $fullPath = $uploadsDir ? realpath($uploadsDir.DIRECTORY_SEPARATOR.$storedName) : false;
                if ($fullPath && $uploadsDir && str_starts_with($fullPath, $uploadsDir.DIRECTORY_SEPARATOR) && is_file($fullPath)) {
                    $request = $request->attach('file', file_get_contents($fullPath), $first['original_name'] ?? $storedName);
                }
            }

            $response = $request->post($provider->endpoint_url, $payload);
            $status = $response->status();
            $body = substr($response->body(), 0, 1200);
            $ok = $response->successful();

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
