<?php

use App\Http\Controllers\ActivityLogController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\CampaignController;
use App\Http\Controllers\ContactController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\InstallController;
use App\Http\Controllers\SettingsController;
use App\Http\Controllers\UploadController;
use Illuminate\Support\Facades\Route;

// Public safe media serving (path-confined, nosniff, attachment disposition for docs)
Route::get('/uploads/{filename}', [UploadController::class, 'show'])
    ->where('filename', '[A-Za-z0-9._-]+')
    ->name('uploads.show');

// --- 6-Step Zero-CLI Web Installer (locked once storage/installed exists) ---
Route::prefix('install')->middleware('not_installed')->group(function () {
    Route::get('/', [InstallController::class, 'index'])->name('install.index');
    Route::post('/database/test', [InstallController::class, 'testDatabase'])->name('install.database.test');
    Route::post('/database', [InstallController::class, 'saveDatabase'])->name('install.database.save');
    Route::post('/redis/test', [InstallController::class, 'testRedis'])->name('install.redis.test');
    Route::post('/redis', [InstallController::class, 'saveRedis'])->name('install.redis.save');
    Route::post('/smtp/test', [InstallController::class, 'testSmtp'])->name('install.smtp.test');
    Route::post('/smtp', [InstallController::class, 'saveSmtp'])->name('install.smtp.save');
    Route::post('/admin', [InstallController::class, 'saveAdmin'])->name('install.admin.save');
    Route::post('/finish', [InstallController::class, 'finish'])->name('install.finish');
});

// Optional unattended URL cron webhook (secret token auth, no CLI/SSH required)
Route::match(['GET', 'POST'], '/cron/process', [CampaignController::class, 'cronProcess'])->name('cron.process');

// --- Application routes (require completed installation) ---
Route::middleware('installed')->group(function () {
    Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:15,1')->name('login.submit');

    Route::middleware('auth')->group(function () {
        Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

        Route::get('/', [DashboardController::class, 'index'])->name('dashboard');

        // Contacts & Lists
        Route::get('/contacts', [ContactController::class, 'index'])->name('contacts.index');
        Route::post('/contact-lists', [ContactController::class, 'storeList'])->name('contacts.lists.store');
        Route::delete('/contact-lists/{list}', [ContactController::class, 'destroyList'])->name('contacts.lists.destroy');
        Route::post('/contact-lists/{list}/contacts', [ContactController::class, 'storeContact'])->name('contacts.store');
        Route::post('/contact-lists/{list}/import-csv', [ContactController::class, 'importCsv'])->name('contacts.import');
        Route::delete('/contacts/{contact}', [ContactController::class, 'destroyContact'])->name('contacts.destroy');

        // Campaigns & Queue Tracker (works both with CLI queue:work and zero-CLI browser/URL-cron batches)
        Route::get('/campaigns', [CampaignController::class, 'index'])->name('campaigns.index');
        Route::get('/campaigns/create', [CampaignController::class, 'create'])->name('campaigns.create');
        Route::post('/campaigns', [CampaignController::class, 'store'])->name('campaigns.store');
        Route::get('/campaigns/{campaign}', [CampaignController::class, 'show'])->name('campaigns.show');
        Route::post('/campaigns/{campaign}/tick', [CampaignController::class, 'tick'])->name('campaigns.tick');
        Route::delete('/campaigns/{campaign}', [CampaignController::class, 'destroy'])->name('campaigns.destroy');
        Route::get('/campaigns/{campaign}/export-csv', [CampaignController::class, 'exportCsv'])->name('campaigns.export');
        Route::post('/campaigns/{campaign}/start', [CampaignController::class, 'start'])->name('campaigns.start');
        Route::post('/campaigns/{campaign}/pause', [CampaignController::class, 'pause'])->name('campaigns.pause');
        Route::post('/campaigns/{campaign}/resume', [CampaignController::class, 'resume'])->name('campaigns.resume');
        Route::post('/campaigns/{campaign}/stop', [CampaignController::class, 'stop'])->name('campaigns.stop');
        Route::post('/campaigns/{campaign}/retry-failed', [CampaignController::class, 'retryFailed'])->name('campaigns.retry');
        Route::post('/campaign-recipients/{recipient}/resend', [CampaignController::class, 'resendRow'])->name('campaigns.resend');

        // Activity Logs
        Route::get('/activity-logs', [ActivityLogController::class, 'index'])->name('activity.index');
        Route::get('/activity-logs/export-csv', [ActivityLogController::class, 'exportCsv'])->name('activity.export');

        // File uploads
        Route::post('/uploads', [UploadController::class, 'store'])->name('uploads.store');

        // Settings & Providers (Super Admin writes)
        Route::get('/settings', [SettingsController::class, 'index'])->name('settings.index');
        Route::middleware('super_admin')->group(function () {
            Route::put('/settings/appearance', [SettingsController::class, 'updateAppearance'])->name('settings.appearance');
            Route::put('/settings/whatsapp/{provider}', [SettingsController::class, 'updateWhatsApp'])->name('settings.whatsapp.update');
            Route::post('/settings/whatsapp/{provider}/test', [SettingsController::class, 'testWhatsApp'])->name('settings.whatsapp.test');
            Route::put('/settings/email/{provider}', [SettingsController::class, 'updateEmail'])->name('settings.email.update');
            Route::post('/settings/email/{provider}/activate', [SettingsController::class, 'activateEmail'])->name('settings.email.activate');
            Route::post('/settings/email/{provider}/test', [SettingsController::class, 'testEmail'])->name('settings.email.test');
            Route::post('/settings/users', [SettingsController::class, 'storeUser'])->name('settings.users.store');
            Route::delete('/settings/users/{user}', [SettingsController::class, 'destroyUser'])->name('settings.users.destroy');
            Route::post('/settings/cron/rotate', [SettingsController::class, 'rotateCronToken'])->name('settings.cron.rotate');
        });
    });
});
