# RelayDesk — 100% Zero-CLI Pure PHP Edition

Upload, open in a browser, done. **Zero Composer, zero `vendor/`, zero `npm`, zero `php artisan`, zero SSH/CLI, zero React/Vue/Alpine.**

## Requirements
Standard shared hosting (cPanel, DirectAdmin, Plesk, Hostinger, etc.) with:
- PHP **8.1+**
- Standard extensions: `pdo`, `pdo_mysql` (or `pdo_sqlite`), `openssl`, `curl`, `mbstring`, `json`, `fileinfo`

## Deploy to `marketing.elitespaceinteriors.com` (Strictly No CLI)
1. **Upload** the contents of `/php-app/` into the domain folder for `marketing.elitespaceinteriors.com` using cPanel File Manager or FTP.
   - Works whether your document root points to `/php-app/` **or** `/php-app/public/`.
2. **Permissions** (via cPanel File Manager right-click → Permissions): set `storage/` and `storage/uploads/` to `775` (or `755` depending on your host).
3. **Open `https://marketing.elitespaceinteriors.com/`** in your browser.
   - You are automatically routed to `/install`.
   - Step 1 checks PHP extensions & writable folders.
   - Step 2 connects **MySQL** (or choose **SQLite** for zero DB setup), creates all tables, and seeds default providers automatically.
   - Step 3 sets batch size for zero-CLI sending.
   - Step 4 configures optional SMTP (with live test email).
   - Step 5 creates your Super Admin account.
   - Step 6 sets company name, logo, theme palette, login style, navigation layout, and permanently locks the installer.

## Unattended Background Sending (Still Zero CLI)
- While the campaign tracker page is open, messages automatically dispatch in small safe batches with live progress updates.
- To keep sending after closing the browser, open **Settings → System & Zero-CLI Cron**, copy your secret **Cron Webhook URL**, and add it to a free web scheduler (such as cron-job.org) hitting that URL every minute.

## Included Providers (Zero Third-Party SDKs)
- **WhatsApp:** Webglit multipart API (`appkey`, `authkey`, `to`, `message`, optional file upload or URL) + Sandbox mode.
- **Email (8 pre-seeded, single-active routing):**
  1. SMTP (native PHP socket client with TLS/STARTTLS/SSL)
  2. Microsoft Outlook / Office 365 (Graph OAuth2)
  3. Mailgun (US / EU)
  4. Amazon SES v2 (native PHP AWS Signature v4 — no AWS SDK required)
  5. Postmark
  6. Brevo (Sendinblue)
  7. Resend
  8. SendGrid

## Notes on Environment
Because this AI Studio container does not include PHP, `/php-app/` was not executed inside PHP here. Verify PHP 8.1+ requirements on Step 1 of `/install` right after uploading.
