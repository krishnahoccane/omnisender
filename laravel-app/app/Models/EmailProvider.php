<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Crypt;

class EmailProvider extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'description',
        'from_address',
        'from_name',
        'delivery_mode',
        'is_active',
        'config_enc',
    ];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public const SECRET_KEYS = ['password', 'client_secret', 'api_key', 'secret', 'server_token'];

    public function getConfigArray(): array
    {
        if (! $this->config_enc) {
            return [];
        }
        try {
            $decoded = json_decode(Crypt::decryptString($this->config_enc), true);
            return is_array($decoded) ? $decoded : [];
        } catch (\Throwable) {
            return [];
        }
    }

    public function setConfigArray(array $config): void
    {
        $this->config_enc = Crypt::encryptString(json_encode($config));
    }

    public static function mask(?string $val): string
    {
        if (! $val) {
            return '';
        }
        return strlen($val) <= 4 ? '••••' : '••••'.substr($val, -4);
    }
}
