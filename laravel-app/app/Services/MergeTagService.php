<?php

namespace App\Services;

use App\Models\Contact;

class MergeTagService
{
    public static function extractTags(string $text): array
    {
        preg_match_all('/\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/', $text, $matches);
        $tags = [];
        foreach ($matches[1] as $i => $dbl) {
            $token = trim($dbl !== '' ? $dbl : ($matches[2][$i] ?? ''));
            if ($token !== '' && ! in_array($token, $tags, true)) {
                $tags[] = $token;
            }
        }
        return $tags;
    }

    public static function getFieldValue(Contact $contact, string $fieldKey): string
    {
        $low = strtolower(trim($fieldKey));
        return match ($low) {
            'name', 'full name', 'fullname' => (string) $contact->name,
            'phone', 'mobile', 'whatsapp', 'number' => (string) $contact->phone,
            'email', 'email address' => (string) $contact->email,
            'company', 'organization' => (string) $contact->company,
            'city', 'location' => (string) $contact->city,
            default => self::lookupCustom($contact->custom_fields ?? [], $low),
        };
    }

    private static function lookupCustom(array $custom, string $lowKey): string
    {
        foreach ($custom as $k => $v) {
            if (strtolower(trim((string) $k)) === $lowKey) {
                return (string) $v;
            }
        }
        return '';
    }

    public static function render(string $template, Contact $contact, array $mergeTagMap = []): string
    {
        if ($template === '') {
            return '';
        }
        return (string) preg_replace_callback(
            '/\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/',
            function (array $m) use ($contact, $mergeTagMap) {
                $tag = trim(($m[1] ?? '') !== '' ? $m[1] : ($m[2] ?? ''));
                $col = $mergeTagMap[$tag] ?? $tag;
                $val = self::getFieldValue($contact, $col);
                return $val !== '' ? $val : $m[0];
            },
            $template
        );
    }
}
