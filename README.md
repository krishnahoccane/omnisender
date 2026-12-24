# RelayDesk — Bulk WhatsApp & Email Campaign Platform

Self-hosted bulk WhatsApp (Webglit multipart API) and Email (8 pre-seeded providers with single-active routing) marketing campaign platform featuring a **zero-CLI 6-step web installer**, dynamic theming/appearance system, merge-tag campaign composers with live Row 1 previews, queue-based line-by-line tracking, resend/retry controls, and an immutable activity log.

This repository includes:
1. **The live full-stack web application** (React + TypeScript + Tailwind CSS + Express) ready to run immediately.
2. **The exportable Laravel 11+ (PHP 8.2+) source blueprint** accessible inside the app under **Laravel Code** (browse, copy, or download as a complete `.zip` archive).

---

## Quick Start — Live Web App (Node.js)

### Requirements
- **Node.js** 22+ (with `npm`)

### 1. Install dependencies & start
```bash
git clone <your-repo-url>
cd <project-folder>
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

For a production build:
```bash
npm run build
NODE_ENV=production npm start
```

### 2. Complete the 6-Step Web Installer
On first launch, you are automatically redirected to the setup wizard until installation completes and creates the lockfile (`data/installed`):

1. **Step 1 — System Prerequisites Check**  
   Verifies runtime, required modules, writable `data/` and `uploads/` folders, and the auto-generated `APP_KEY`. Click **Continue to Database** once all checks pass.
2. **Step 2 — Database Connection**  
   - For instant setup without an external database, keep **Built-in Persistent Store** selected.
   - Or select **MySQL / MariaDB**, enter your host, port, database name, username, and password, and click **Test Connection**.
   - Click **Save & Migrate** to initialize schema and seed the 8 email providers + default settings.
3. **Step 3 — Redis Configuration (Optional)**  
   Enter Redis credentials and test the connection, **or** click **Skip Redis (Use Database Queue/Cache)** if Redis is not installed.
4. **Step 4 — SMTP Credentials**  
   Configure Mail Host, Port, Encryption (TLS/SSL/None), Username, Password, From Address, and From Name. Use **Send Test Email** to verify, or click **Configure Later (Sandbox)**.
5. **Step 5 — Create Super Admin Account**  
   Enter Full Name, Email Address, Password (min 8 chars), and Confirm Password. *(Company Name is configured in Step 6.)*
6. **Step 6 — Company Information & Appearance**  
   - Enter Company Name, optional Logo upload, Tagline, Support Email, Website URL, and Timezone.
   - Pick a **Color Theme** (`Midnight Dark`, `Royal Indigo`, `Emerald Slate`, or `Classic Light`).
   - Pick a **Login Page Style** (`Split Screen Brand Panel`, `Centered Glassmorphism Card`, `Minimal Clean`, or `Full-Bleed Gradient`).
   - Pick a **Menu / Navigation Style** (`Left Collapsible Sidebar`, `Top Horizontal Navbar`, or `Compact Icon Rail Sidebar`).
   - Click **Finish Installation** to lock the installer and open your styled Sign In page.

### 3. Sign In & Resetting Installation
- Sign in with the Super Admin email and password created in Step 5.
- To re-run the installer from scratch during local testing, stop the server, delete `data/installed` and `data/store.json`, and restart.

---

## Deploying the Laravel 11+ (PHP 8.2+) Blueprint (Zero-CLI)

Once signed into the app, open **Laravel Code** in the sidebar and click **Download Complete ZIP**.

### Server Requirements
- **PHP** 8.2 or higher
- Required PHP extensions: `pdo`, `pdo_mysql`, `mbstring`, `openssl`, `tokenizer`, `xml`, `ctype`, `json`, `curl`, `fileinfo`, `zip`
- **MySQL 8.0+** or **MariaDB 10.6+**
- Optional: **Redis** (skip in Step 3 to use Database queue/cache drivers)

### Step-by-Step Deployment (Shared Hosting / cPanel / VPS)

1. **Upload or pull the code**
   - Extract the downloaded ZIP / merge it into your Laravel 11+ project root with pre-bundled `vendor/` and compiled `public/build/` assets committed so no `composer install` or `npm run build` is required on the server.
2. **Point your domain document root to `public/`**
   - **cPanel / Shared Hosting:** Set the domain or subdomain document root to `/home/<user>/<app-folder>/public`.
   - **Nginx:** Set `root /var/www/<app-folder>/public;` with `try_files $uri $uri/ /index.php?$query_string;`.
   - **Apache:** Ensure `mod_rewrite` is enabled and `public/.htaccess` is present.
3. **Set writable permissions**
   ```bash
   chmod -R 775 storage bootstrap/cache
   chown -R www-data:www-data storage bootstrap/cache   # VPS (skip on cPanel if owned by user)
   ```
4. **Create an empty MySQL database**
   - Create a database and user with full privileges in cPanel → MySQL Databases (or via SQL on a VPS).
5. **Open `https://your-domain.com/install` in your browser**
   - `public/index.php` automatically copies `.env.example` → `.env` if missing and generates a secure `APP_KEY` using PHP `random_bytes(32)`.
   - The `EnsureInstalled` middleware redirects all requests to `/install` until installation finishes and creates `storage/installed`.
   - Walk through Steps 1–6 (Prerequisites → Database + auto-migrate/seed → Redis or Skip → SMTP → Super Admin → Company Info & Appearance).
   - Once finished, `/install` is permanently locked and you are redirected to `/login`.

### Queue Worker & Shared Hosting Cron Setup

Laravel queues power both WhatsApp (random 5–30s anti-ban delay + batch interval breaks) and Email (zero random gap + optional batch interval breaks).

- **Shared Hosting (cPanel Cron Jobs — no Supervisor needed):**  
  Add one cron job running every minute:
  ```cron
  * * * * * php /home/<user>/<app-folder>/artisan schedule:run >> /dev/null 2>&1
  ```
  `routes/console.php` runs `queue:work --stop-when-empty --tries=3 --timeout=90` with `withoutOverlapping()` every minute.

- **VPS (Supervisor — recommended for high volume):**
  ```ini
  [program:relaydesk-worker]
  process_name=%(program_name)s_%(process_num)02d
  command=php /var/www/<app-folder>/artisan queue:work --sleep=3 --tries=3 --timeout=90
  autostart=true
  autorestart=true
  numprocs=2
  user=www-data
  redirect_stderr=true
  stdout_logfile=/var/www/<app-folder>/storage/logs/worker.log
  ```

---

## Configuring Providers After Installation

Open **Settings** in the app:

### Appearance (`Settings → Appearance`)
Change **Company Name**, **Logo**, **Tagline**, **Support Email**, **Website URL**, **Timezone**, **Color Theme**, **Login Page Style**, or **Navigation Style** at any time with live preview and global application.

### WhatsApp — Webglit API (`Settings → API · WhatsApp`)
- **Endpoint URL:** `https://api.webglit.com/api/create-message`
- Enter your **`appkey`** and **`authkey`**, switch delivery mode from **Sandbox Mode** to **Live Webglit API**, and click **Save Webglit Credentials**.
- Use **Send Test Message** (with optional public file URL preserving extension such as `.pdf`, `.jpg`, `.png`, `.docx`) to verify connectivity.
- Multipart `form-data` payload fields sent: `appkey`, `authkey`, `to`, `message`, and optional `file`.

### Email — Multi-Provider with Single Active Rule (`Settings → API · Email`)
All 8 providers are pre-seeded automatically:
1. **SMTP (Custom / Generic)** — `host`, `port`, `encryption`, `username`, `password`
2. **Microsoft Outlook / Office 365 (Microsoft Graph API)** — `tenant_id`, `client_id`, `client_secret`, `sender_email` (supports inline CID images)
3. **Mailgun** — `domain`, `api_key`, `region` (`us` / `eu`)
4. **Amazon SES** — `key`, `secret`, `region`
5. **Postmark** — `server_token`
6. **Brevo (Sendinblue)** — `api_key`
7. **Resend** — `api_key`
8. **SendGrid** — `api_key`

Activating any provider automatically deactivates all others inside a database transaction so strictly **one** email provider is active at a time.

---

## Running Campaigns & Tracking

1. **Contacts:** Import a CSV (file upload or paste) or add contacts manually under **Contacts**. Any extra CSV columns automatically become available as merge tags (e.g., `{{Name}}`, `{City}`, `{{Plan}}`).
2. **Compose:**
   - **WhatsApp Composer:** Auto-detects merge tags, maps columns case-insensitively, uploads files preserving original extensions, supports anti-ban random gaps (`5–30s`), batch interval breaks, optional scheduling, and displays a live Row 1 WhatsApp bubble preview.
   - **Email Composer:** Rich-text HTML editor with inline image insertion (automatically converted to `cid:` attachments for Outlook/Gmail reliability), separate file attachments, auto-detected merge tags, optional interval breaks/scheduling, and a sandboxed Row 1 email preview.
3. **Line-by-Line Tracker:** Open any campaign to inspect every row (`queued`, `processing`, `sent`, `failed`, `retrying`, HTTP code, response/error snippet, attempts, sent timestamp). Use **Pause**, **Resume**, **Stop**, **Retry All Failed**, or per-row **Resend**.
4. **Activity Log:** Filter immutable audit events by user, module, action, or date range and inspect full JSON metadata.

---

## Troubleshooting

| Issue | Resolution |
| --- | --- |
| Redirected back to `/install` | Confirm `storage/installed` (Laravel) or `data/installed` (Node app) exists and is writable. |
| Step 1 fails writable permissions | Run `chmod -R 775 storage bootstrap/cache` (Laravel) or ensure `data/` and `uploads/` are writable (Node app). |
| Campaigns stay `queued` in Laravel | Verify the cron job (`schedule:run`) or Supervisor `queue:work` process is running. |
| Redis connection fails in Step 3 | Click **Skip Redis (Use Database Queue/Cache)** to run reliably without Redis. |
| Inline email images blocked in Outlook | Insert images via the **Inline Image (CID)** toolbar button so they are embedded as `cid:` attachments. |
| Webglit rejects attachment | Confirm the uploaded file preserves a supported extension (`.pdf`, `.jpg`, `.jpeg`, `.png`, `.doc`, `.docx`). |
| Resetting provider keys | Empty/masked (`••••`) secret inputs preserve existing saved keys; type a new value to overwrite. |

---

## Project Structure

```text
├── server.ts                       # Express API server + Vite middleware (dev) / static dist (prod)
├── server/
│   ├── store.ts                    # Persistent JSON store, scrypt password hashing, session manager
│   ├── dispatchers.ts              # Webglit multipart client, 8-provider Email router, CID helper
│   ├── queueWorker.ts              # Background campaign queue (anti-ban gap, breaks, pause/resume/stop)
│   └── laravelBlueprint.ts         # Complete Laravel 11+ file generator & ZIP exporter
├── src/
│   ├── App.tsx                     # Bootstrap routing (/install → Login → AppShell)
│   ├── index.css                   # Tailwind v4 + 4 CSS variable theme palettes
│   ├── shared/types.ts             # Shared TypeScript interfaces
│   ├── lib/                        # API client, theme catalogs, merge-tag preview & sanitizer helpers
│   └── components/
│       ├── InstallerWizard.tsx     # 6-step zero-CLI web installer
│       ├── AppearancePickers.tsx   # Visual cards for themes, login styles, and nav layouts
│       ├── LoginView.tsx           # 4 dynamic login page styles
│       ├── AppShell.tsx            # 3 dynamic menu/navigation styles
│       ├── DashboardView.tsx       # Live KPIs, active providers, recent campaigns & activity
│       ├── ContactsView.tsx        # Contact lists, CSV import, manual entry
│       ├── CampaignsView.tsx       # WhatsApp & Email composers + line-by-line tracker
│       ├── SettingsView.tsx        # Appearance, Webglit WA API, 8 Email providers
│       ├── ActivityLogsView.tsx    # Filterable audit log + JSON viewer modal
│       └── LaravelSourceView.tsx   # Laravel 11+ blueprint browser & ZIP downloader
├── data/                           # Runtime persistent store & install lockfile (gitignored)
└── uploads/                        # Uploaded attachments & company logo (preserved extensions)
```

---

## Security Notes

- Passwords are salted and hashed with `scrypt` and verified with `timingSafeEqual`.
- Session tokens are held strictly in memory and sent via `Authorization: Bearer` headers.
- Provider credentials stay server-side and are masked on API reads.
- Outbound URLs block loopback, link-local, and private network ranges; uploaded filenames are sanitized with extension allowlists and strict directory confinement.
- Email HTML previews are sanitized and rendered inside a sandboxed `<iframe sandbox="">`.
- Configuration and provider changes require `super_admin` access and are logged to the immutable activity trail.
