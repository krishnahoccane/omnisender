<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;

class UploadController extends Controller
{
    private const INLINE_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

    public function store(Request $request)
    {
        $request->validate([
            'file' => 'required|file|mimes:jpg,jpeg,png,gif,webp,pdf,doc,docx,txt,csv,xlsx|max:8192',
        ]);
        $file = $request->file('file');
        $allowedExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'doc', 'docx', 'txt', 'csv', 'xlsx'];
        $ext = strtolower($file->getClientOriginalExtension());
        if (! in_array($ext, $allowedExts, true)) {
            return response()->json(['error' => 'File extension is not allowed.'], 422);
        }
        $stored = 'file-'.bin2hex(random_bytes(6)).'.'.$ext;
        $dir = storage_path('app/uploads');
        if (! is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $file->move($dir, $stored);

        return response()->json([
            'stored_name' => $stored,
            'original_name' => basename($file->getClientOriginalName()),
            'public_url' => '/uploads/'.$stored,
        ]);
    }

    public function show(string $filename)
    {
        $safe = basename($filename);
        $baseDir = realpath(storage_path('app/uploads'));
        $fullPath = $baseDir ? realpath($baseDir.DIRECTORY_SEPARATOR.$safe) : false;

        if (! $fullPath || ! $baseDir || ! str_starts_with($fullPath, $baseDir.DIRECTORY_SEPARATOR) || ! is_file($fullPath)) {
            abort(404);
        }

        $ext = strtolower(pathinfo($safe, PATHINFO_EXTENSION));
        $headers = ['X-Content-Type-Options' => 'nosniff'];
        if (! in_array($ext, self::INLINE_IMAGE_EXTS, true)) {
            $headers['Content-Disposition'] = 'attachment; filename="'.$safe.'"';
        }

        return response()->file($fullPath, $headers);
    }
}
