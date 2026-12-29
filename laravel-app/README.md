# RelayDesk — Pure Laravel 11+ (Blade, Zero JS Framework)

Complete standalone **Laravel 11+ (PHP 8.2+)** bulk WhatsApp & Email marketing campaign platform using **server-rendered Blade + pure CSS** — **no React, no Vue, no Node.js, and no `npm run build` required**.

---

## Deploying to `marketing.elitespaceinteriors.com` (cPanel / Apache / VPS)

### 1. Prepare `vendor/` once (requires Composer)
Because `vendor/` is not committed inside this workspace, run Composer **once** locally or over SSH before serving:
```bash
cd laravel-app
composer install --no-dev --optimize-autoloader
```
*(If your shared host has no SSH/Composer, run this on your laptop with PHP 8.2+ and upload the whole `laravel-app/` folder including `vendor/`.)*

### 2. Upload & point the subdomain root to `public/`
- Upload the contents of `laravel-app/` to your server (e.g. `/home/<user>/marketing-app/`).
- Set the document root of **`marketing.elitespaceinteriors.com`** to **`/home/<user>/marketing-app/public`**.
- Make writable directories:
  ```bash
  chmod -R 775 storage bootstrap/cache
  ```
- Create an empty **MySQL / MariaDB** database and user in cPanel / MySQL.

### 3. Open `https://marketing.elitespaceinteriors.com/install`
- `public/index.php` automatically creates `.env` from `.env.example` and generates a secure `APP_KEY` using `random_bytes(32)` if missing.
- Walk through the 6-step wizard:
  1. System Prerequisites (PHP >= 8.2, extensions, writable folders)
  2. MySQL Database Connection (auto-migrates & seeds 8 email providers + Webglit WhatsApp)
  3. Redis Configuration (or click **Skip Redis** to use Database queue/cache)
  4. SMTP Credentials (or configure later)
  5. Create Super Admin Account
  6. Company Info & Appearance (locks `/install` via `storage/installed`)

### 4. Enable the Queue Worker (Cron Job on Shared Hosting)
Add one cron job running every minute in cPanel → **Cron Jobs**:
```cron
* * * * * php /home/<user>/marketing-app/artisan schedule:run >> /dev/null 2>&1
```
*(On a VPS, you can optionally run Supervisor with `php artisan queue:work --sleep=3 --tries=3 --timeout=90`.)*

---

## Features Included
- **Zero JS Frameworks:** Pure PHP/Blade templates + single static stylesheet (`public/assets/app.css`) with **4 color themes**, **4 login styles**, and **3 navigation layouts**.
- **Webglit WhatsApp API:** Multipart `form-data` dispatch, random anti-ban gaps, batch interval breaks, optional file attachments.
- **8 Pre-Seeded Email Providers (Single Active Rule):** SMTP, Microsoft Graph (Outlook/Office 365), Mailgun (US/EU), Amazon SES v2 (official AWS SDK), Postmark, Brevo, Resend, and SendGrid.
- **Contacts & Campaigns:** CSV upload/paste import, manual entry, auto merge-tag rendering, scheduling, pause/resume/stop, retry failed, per-row resend, and CSV reports (formula-injection safe).
- **Security:** CSRF tokens on every form, encrypted provider secrets (`Crypt::encryptString`), hashed passwords, `EnsureSuperAdmin` RBAC, SSRF checks, path-confined file uploads (`X-Content-Type-Options: nosniff`), and immutable activity logs.

---

## Important Note About Preview Verification
PHP and Composer are not installed inside the AI Studio Node.js preview environment, so this standalone `/laravel-app/` package could not be executed with `php artisan` here. After running `composer install --no-dev --optimize-autoloader` on your PHP 8.2+ machine or host, visit `/install` to verify all checks and complete setup.
