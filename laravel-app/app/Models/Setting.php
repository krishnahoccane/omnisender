<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Setting extends Model
{
    protected $primaryKey = 'key';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['key', 'value'];

    protected function casts(): array
    {
        return ['value' => 'array'];
    }

    public static function getValue(string $key, array $default = []): array
    {
        try {
            $record = static::find($key);
            return is_array($record?->value) ? array_merge($default, $record->value) : $default;
        } catch (\Throwable) {
            return $default;
        }
    }

    public static function putValue(string $key, array $value): void
    {
        static::updateOrCreate(['key' => $key], ['value' => $value]);
    }
}
