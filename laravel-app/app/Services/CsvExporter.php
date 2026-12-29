<?php

namespace App\Services;

class CsvExporter
{
    public static function escapeCell(mixed $value): string
    {
        $str = (string) ($value ?? '');
        // Neutralize Excel/Sheets formula injection prefixes
        if ($str !== '' && in_array($str[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            $str = "'".$str;
        }
        if (str_contains($str, '"') || str_contains($str, ',') || str_contains($str, "\n") || str_contains($str, "\r")) {
            return '"'.str_replace('"', '""', $str).'"';
        }
        return $str;
    }

    public static function toCsv(array $headers, array $rows): string
    {
        $lines = [implode(',', array_map([self::class, 'escapeCell'], $headers))];
        foreach ($rows as $row) {
            $lines[] = implode(',', array_map([self::class, 'escapeCell'], $row));
        }
        return implode("\n", $lines);
    }
}
