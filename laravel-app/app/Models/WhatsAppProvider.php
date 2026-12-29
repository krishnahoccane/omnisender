<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;

class WhatsAppProvider extends Model
{
    protected $table = 'whatsapp_providers';

    protected $fillable = [
        'name',
        'endpoint_url',
        'app_key_enc',
        'auth_key_enc',
        'delivery_mode',
        'is_active',
    ];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public function getAppKey(): string
    {
        return $this->decryptSafe($this->app_key_enc);
    }

    public function getAuthKey(): string
    {
        return $this->decryptSafe($this->auth_key_enc);
    }

    private function decryptSafe(?string $val): string
    {
        if (! $val) {
            return '';
        }
        try {
            return Crypt::decryptString($val);
        } catch (\Throwable) {
            return '';
        }
    }
}
