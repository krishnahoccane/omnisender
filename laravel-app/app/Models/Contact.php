<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Contact extends Model
{
    protected $fillable = [
        'contact_list_id',
        'name',
        'phone',
        'email',
        'company',
        'city',
        'custom_fields',
    ];

    protected function casts(): array
    {
        return ['custom_fields' => 'array'];
    }

    public function list(): BelongsTo
    {
        return $this->belongsTo(ContactList::class, 'contact_list_id');
    }
}
