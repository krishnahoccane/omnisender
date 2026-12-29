<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('email', 200)->unique();
            $table->string('password');
            $table->enum('role', ['super_admin', 'staff'])->default('staff');
            $table->rememberToken();
            $table->timestamps();
        });

        Schema::create('sessions', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->foreignId('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });

        Schema::create('cache', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->mediumText('value');
            $table->integer('expiration');
        });

        Schema::create('jobs', function (Blueprint $table) {
            $table->id();
            $table->string('queue')->index();
            $table->longText('payload');
            $table->unsignedTinyInteger('attempts');
            $table->unsignedInteger('reserved_at')->nullable();
            $table->unsignedInteger('available_at');
            $table->unsignedInteger('created_at');
        });

        Schema::create('failed_jobs', function (Blueprint $table) {
            $table->id();
            $table->string('uuid')->unique();
            $table->text('connection');
            $table->text('queue');
            $table->longText('payload');
            $table->longText('exception');
            $table->timestamp('failed_at')->useCurrent();
        });

        Schema::create('settings', function (Blueprint $table) {
            $table->string('key', 100)->primary();
            $table->json('value');
            $table->timestamps();
        });

        Schema::create('whatsapp_providers', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('endpoint_url', 500)->default('https://api.webglit.com/api/create-message');
            $table->text('app_key_enc')->nullable();
            $table->text('auth_key_enc')->nullable();
            $table->enum('delivery_mode', ['sandbox', 'live'])->default('sandbox');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('email_providers', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 60)->unique();
            $table->string('name', 120);
            $table->string('description', 300)->default('');
            $table->string('from_address', 200)->default('');
            $table->string('from_name', 120)->default('');
            $table->enum('delivery_mode', ['sandbox', 'live'])->default('sandbox');
            $table->boolean('is_active')->default(false)->index();
            $table->text('config_enc')->nullable();
            $table->timestamps();
        });

        Schema::create('contact_lists', function (Blueprint $table) {
            $table->id();
            $table->string('name', 160);
            $table->string('description', 500)->default('');
            $table->json('columns')->nullable();
            $table->timestamps();
        });

        Schema::create('contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_list_id')->constrained('contact_lists')->cascadeOnDelete();
            $table->string('name', 160)->default('');
            $table->string('phone', 60)->default('');
            $table->string('email', 200)->default('');
            $table->string('company', 160)->default('');
            $table->string('city', 120)->default('');
            $table->json('custom_fields')->nullable();
            $table->timestamps();
        });

        Schema::create('campaigns', function (Blueprint $table) {
            $table->id();
            $table->string('name', 200);
            $table->enum('channel', ['whatsapp', 'email']);
            $table->foreignId('contact_list_id')->nullable()->constrained('contact_lists')->nullOnDelete();
            $table->string('contact_list_name', 160)->default('');
            $table->string('recipient_field', 80)->default('Phone');
            $table->string('sender_name', 120)->default('');
            $table->string('subject', 300)->default('');
            $table->longText('body');
            $table->json('merge_tag_map')->nullable();
            $table->json('attachments_json')->nullable();
            $table->unsignedInteger('interval_count')->default(0);
            $table->unsignedInteger('interval_break_minutes')->default(0);
            $table->unsignedInteger('min_delay_seconds')->default(5);
            $table->unsignedInteger('max_delay_seconds')->default(30);
            $table->timestamp('scheduled_at')->nullable();
            $table->enum('status', ['draft', 'scheduled', 'running', 'paused', 'completed', 'stopped'])->default('draft')->index();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('next_resume_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('campaign_recipients', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained('campaigns')->cascadeOnDelete();
            $table->unsignedInteger('row_number');
            $table->foreignId('contact_id')->nullable()->constrained('contacts')->nullOnDelete();
            $table->string('recipient', 250)->default('');
            $table->string('contact_name', 160)->default('');
            $table->string('rendered_subject', 300)->default('');
            $table->longText('rendered_body');
            $table->json('attachments_json')->nullable();
            $table->enum('status', ['queued', 'processing', 'sent', 'failed', 'retrying'])->default('queued')->index();
            $table->unsignedSmallInteger('http_code')->nullable();
            $table->text('api_response')->nullable();
            $table->text('error_message')->nullable();
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();

            $table->index(['campaign_id', 'status']);
        });

        Schema::create('activity_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('user_name', 120)->default('System');
            $table->string('user_email', 200)->default('');
            $table->string('action', 80)->index();
            $table->string('module', 60)->index();
            $table->text('description');
            $table->string('ip_address', 45)->default('');
            $table->text('user_agent')->nullable();
            $table->json('metadata_json')->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('activity_logs');
        Schema::dropIfExists('campaign_recipients');
        Schema::dropIfExists('campaigns');
        Schema::dropIfExists('contacts');
        Schema::dropIfExists('contact_lists');
        Schema::dropIfExists('email_providers');
        Schema::dropIfExists('whatsapp_providers');
        Schema::dropIfExists('settings');
        Schema::dropIfExists('failed_jobs');
        Schema::dropIfExists('jobs');
        Schema::dropIfExists('cache');
        Schema::dropIfExists('sessions');
        Schema::dropIfExists('users');
    }
};
