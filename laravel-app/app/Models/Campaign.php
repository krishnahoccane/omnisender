<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Campaign extends Model
{
    protected $fillable = [
        'name',
        'channel',
        'contact_list_id',
        'contact_list_name',
        'recipient_field',
        'sender_name',
        'subject',
        'body',
        'merge_tag_map',
        'attachments_json',
        'interval_count',
        'interval_break_minutes',
        'min_delay_seconds',
        'max_delay_seconds',
        'scheduled_at',
        'status',
        'started_at',
        'next_resume_at',
        'completed_at',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'merge_tag_map' => 'array',
            'attachments_json' => 'array',
            'scheduled_at' => 'datetime',
            'started_at' => 'datetime',
            'next_resume_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    public function recipients(): HasMany
    {
        return $this->hasMany(CampaignRecipient::class);
    }
}
