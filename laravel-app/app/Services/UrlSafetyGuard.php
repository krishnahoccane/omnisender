<?php

namespace App\Services;

class UrlSafetyGuard
{
    public static function validateExternalHttpUrl(string $url): void
    {
        $parts = parse_url($url);
        if (! $parts || ! in_array(strtolower($parts['scheme'] ?? ''), ['http', 'https'], true)) {
            throw new \InvalidArgumentException('URL must use http:// or https:// scheme.');
        }
        $host = strtolower($parts['host'] ?? '');
        if ($host === '' || in_array($host, ['localhost', '127.0.0.1', '::1', '0.0.0.0'], true) || str_ends_with($host, '.local')) {
            throw new \InvalidArgumentException('Loopback and local URLs are not allowed.');
        }
        if (filter_var($host, FILTER_VALIDATE_IP)) {
            if (filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                throw new \InvalidArgumentException('Private or reserved IP addresses are not allowed.');
            }
            return;
        }
        $ips = [];
        $records = @dns_get_record($host, DNS_A | DNS_AAAA);
        if (is_array($records)) {
            foreach ($records as $rec) {
                if (! empty($rec['ip'])) {
                    $ips[] = $rec['ip'];
                }
                if (! empty($rec['ipv6'])) {
                    $ips[] = $rec['ipv6'];
                }
            }
        }
        if (empty($ips)) {
            $ips = @gethostbynamel($host) ?: [];
        }
        foreach ($ips as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                throw new \InvalidArgumentException('Host resolves to a private or reserved network address.');
            }
        }
    }
}
