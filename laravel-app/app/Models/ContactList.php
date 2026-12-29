<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ContactList extends Model
{
    protected $fillable = ['name', 'description', 'columns'];

    protected function casts(): array
    {
        return ['columns' => 'array'];
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(Contact::class);
    }
}
