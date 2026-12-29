<?php
declare(strict_types=1);

namespace RelayDesk\Core;

final class MergeTags
{
    public static function render(string $template, array $vars): string
    {
        $normalized = [];
        foreach ($vars as $k => $v) {
            $normalized[strtolower(trim((string) $k))] = (string) ($v ?? '');
        }
        return (string) preg_replace_callback('/\{\{\s*([a-zA-Z0-9_.\s-]+?)\s*\}\}/', static function (array $m) use ($normalized): string {
            $key = strtolower(trim($m[1]));
            return array_key_exists($key, $normalized) ? $normalized[$key] : $m[0];
        }, $template);
    }

    public static function exportCsv(string $filename, array $headers, array $rows): never
    {
        $safeName = preg_replace('/[^A-Za-z0-9._-]/', '_', $filename) ?: 'export.csv';
        header('Content-Type: text/csv; charset=UTF-8');
        header('Content-Disposition: attachment; filename="' . $safeName . '"');
        header('X-Content-Type-Options: nosniff');

        $out = fopen('php://output', 'w');
        if ($out !== false) {
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, array_map([Security::class, 'csvCell'], $headers));
            foreach ($rows as $row) {
                fputcsv($out, array_map([Security::class, 'csvCell'], $row));
            }
            fclose($out);
        }
        exit;
    }

    public static function parseCsvText(string $csvText): array
    {
        $lines = preg_split('/\r\n|\r|\n/', trim($csvText)) ?: [];
        $parsed = [];
        foreach ($lines as $line) {
            if (trim($line) === '') {
                continue;
            }
            $parsed[] = str_getcsv($line);
        }
        if (count($parsed) < 2) {
            return ['headers' => [], 'rows' => []];
        }
        $headers = array_map(static fn ($h) => trim((string) preg_replace('/^\xEF\xBB\xBF/', '', (string) $h)), $parsed[0]);
        $rows = [];
        for ($i = 1, $n = count($parsed); $i < $n; $i++) {
            $row = $parsed[$i];
            if (count(array_filter($row, static fn ($c) => trim((string) $c) !== '')) === 0) {
                continue;
            }
            $assoc = [];
            foreach ($headers as $idx => $h) {
                if ($h === '') {
                    continue;
                }
                $assoc[$h] = trim((string) ($row[$idx] ?? ''));
            }
            $rows[] = $assoc;
        }
        return ['headers' => array_values(array_filter($headers, static fn ($h) => $h !== '')), 'rows' => $rows];
    }
}
