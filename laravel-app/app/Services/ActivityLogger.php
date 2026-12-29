<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Http\Request;

class ActivityLogger
{
    public static function log(
        string $action,
        string $module,
        string $description,
        ?User $user = null,
        ?Request $request = null,
        array $metadata = []
    ): void {
        try {
            $actor = $user ?? auth()->user();
            ActivityLog::create([
                'user_id' => $actor?->id,
                'user_name' => $actor?->name ?? 'System',
                'user_email' => $actor?->email ?? '',
                'action' => $action,
                'module' => $module,
                'description' => $description,
                'ip_address' => $request?->ip() ?? '',
                'user_agent' => substr((string) ($request?->userAgent() ?? ''), 0, 500),
                'metadata_json' => $metadata,
                'created_at' => now(),
            ]);
        } catch (\Throwable) {
            // Do not break user actions if audit logging fails transiently.
        }
    }
}
