<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use RelayDesk\Core\Security;

final class UploadController
{
    public static function show(string $filename): void
    {
        $path = Security::resolveUploadPath($filename);
        if ($path === null) {
            http_response_code(404);
            exit('File not found.');
        }

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $inlineImages = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        $mime = $finfo ? (string) finfo_file($finfo, $path) : 'application/octet-stream';
        if ($finfo) {
            finfo_close($finfo);
        }

        header('X-Content-Type-Options: nosniff');
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($path));
        header('Cache-Control: private, max-age=86400');
        if (!in_array($ext, $inlineImages, true)) {
            header('Content-Disposition: attachment; filename="' . basename($path) . '"');
        }
        readfile($path);
        exit;
    }
}
