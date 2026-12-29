# RelayDesk — Bulk WhatsApp & Email Campaign Platform

Production-ready, self-hosted bulk WhatsApp (Webglit multipart API) and Email (8 pre-seeded providers with single-active routing, including official Amazon SES v2 SDK) marketing campaign platform built with **Node.js 22 / Express / TypeScript / SQLite (WAL) / React**.

Includes:
- **Zero-CLI 6-step web installer** (`/install`) locked on completion (`data/installed`)
- **Interactive Swagger / OpenAPI 3.0.3 API documentation** at **`/api/docs`** (raw spec at `/api/docs.json`)
- **ACID SQLite (WAL) persistence** with schema migrations, indexed atomic queue leasing, crash recovery, and exponential backoff retries
- **AES-256-GCM encryption at rest** for provider secrets, `scrypt` password hashing, and SHA-256 hashed persistent Bearer sessions
- **Security hardening**: Helmet headers, express-rate-limit, strict Zod validation on API routes, safe upload serving (`nosniff` + extension allowlist + path confinement), CSV formula-injection neutralization, and SSRF protection
- **Dynamic theming & branding**, merge-tag campaign composers with live Row 1 previews & inline CID images, Team/Users RBAC management, System & Security health panel, and immutable activity audit logs
- **Downloadable Laravel 11+ (PHP 8.2+) blueprint ZIP** under the **Laravel Code** tab

---

## Quick Start (Local Development)

### Requirements
- **Node.js** 22+

```bash
git clone <your-repo-url>
cd <project-folder>
npm install
npm run dev
```
Open `http://localhost:3000` (and interactive API docs at `http://localhost:3000/api/docs`).

---

## Production Deployment

### Environment Variables
Copy `.env.example` to `.env` (or pass environment variables directly in your orchestrator/host):

```env
NODE_ENV=production
PORT=3000
TRUST_PROXY=1
DATA_DIR=/var/lib/relaydesk/data
ENCRYPTION_KEY=<generate-a-strong-32+-byte-random-secret>
```

Generate a strong `ENCRYPTION_KEY`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> Setting `ENCRYPTION_KEY` is strongly recommended for live deployments so encrypted provider secrets stay decryptable across hosts and container rebuilds. Check its status anytime under **Settings → System & Security**.

### Option A: Docker (Recommended)
```bash
docker build -t relaydesk .

docker run -d \
  --name relaydesk \
  -p 3000:3000 \
  -e ENCRYPTION_KEY="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")" \
  -e TRUST_PROXY=1 \
  -v relaydesk_data:/app/data \
  -v relaydesk_uploads:/app/uploads \
  --restart unless-stopped \
  relaydesk
```
Health check: `GET http://localhost:3000/api/health` (wired into Docker `HEALTHCHECK`).

### Option B: Bare-Metal / VPS (Node.js 22 + systemd / PM2 + Nginx)
```bash
npm install
npm run build
NODE_ENV=production PORT=3000 ENCRYPTION_KEY="<your-key>" npm start
```
Example Nginx reverse proxy block:
```nginx
server {
    listen 443 ssl http2;
    server_name campaigns.yourdomain.com;

    client_max_body_size 16M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### Backups (SQLite WAL)
Because SQLite runs in WAL mode, create consistent online backups with the SQLite `.backup` command (or `VACUUM INTO`):
```bash
sqlite3 /app/data/relaydesk.sqlite ".backup '/backups/relaydesk-$(date +%F).sqlite'"
```
Also back up the `uploads/` directory if you keep campaign attachments or logos.

---

## First-Run Setup (6-Step Web Installer)
On first boot, the app guides you through `/install` until completion locks `data/installed`:
1. **System Prerequisites** — Verifies Node runtime, SQLite WAL engine, crypto, security headers, Zod validation, and writable `data/` + `uploads/` folders.
2. **Database Connection** — Select **SQLite (WAL Mode — Production Ready)** or store MySQL parameters for the Laravel blueprint export.
3. **Redis Configuration (Optional)** — Test Redis or click **Skip Redis (Use Database Queue/Cache)**.
4. **SMTP Credentials** — Verify and save SMTP settings, or defer to Sandbox mode.
5. **Create Super Admin Account** — Full Name, Email, and Password (min 8 chars).
6. **Company Info & Appearance** — Company Name, Logo, Tagline, Support Email, Website, Timezone, Color Theme (4 options), Login Style (4 options), and Navigation Style (3 options).

To reset during local development, stop the server, delete `data/installed` and `data/relaydesk.sqlite*`, and restart.

---

## Interactive API Documentation (Swagger)
- **Swagger UI:** `/api/docs`
- **OpenAPI 3.0.3 JSON:** `/api/docs.json`

To test protected endpoints in Swagger UI:
1. Expand `POST /api/auth/login` and send your email/password.
2. Copy the returned `token`.
3. Click **Authorize** at the top of `/api/docs`, paste the token, and click **Authorize**.
4. Swagger UI persists your Bearer token in the browser tab and attaches it to all subsequent requests.

### Key API Groups
- **System:** `GET /api/health`, `GET /api/bootstrap`, `GET /api/system/health` (Super Admin)
- **Installer:** `GET /api/install/prerequisites`, `POST /api/install/{database,redis,smtp,admin,finish}`
- **Auth:** `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Users (Super Admin):** `GET/POST /api/users`, `PUT/DELETE /api/users/:id`
- **Settings & Providers:** `GET /api/settings`, `PUT /api/settings/appearance`, WhatsApp & 8 Email provider CRUD / test / single-active switch
- **Contacts:** `GET/POST /api/contact-lists`, `DELETE /api/contact-lists/:id`, contacts CRUD, `POST /api/contact-lists/:id/import-csv`
- **Campaigns:** `GET/POST /api/campaigns`, `GET/DELETE /api/campaigns/:id`, `GET /api/campaigns/:id/export-csv`, `start`, `pause`, `resume`, `stop`, `retry-failed`, `POST /api/campaign-recipients/:id/resend`
- **Activity Logs:** `GET /api/activity-logs` (supports `limit`, filters), `GET /api/activity-logs/export-csv`
- **Uploads & Blueprint:** `POST /api/uploads`, `POST /api/branding/logo`, `GET /uploads/:filename`, `GET /api/laravel/{files,zip}`

---

## Email & WhatsApp Providers
- **WhatsApp (Webglit API):** Multipart `form-data` dispatch (`appkey`, `authkey`, `to`, `message`, optional `file`), random anti-ban delay (`5–30s`), and batch interval breaks persisted in SQLite.
- **Email (8 Pre-Seeded, Strictly One Active):** SMTP (Nodemailer), Microsoft Outlook / Office 365 (Graph API), Mailgun, Amazon SES (official `@aws-sdk/client-sesv2`), Postmark, Brevo, Resend, and SendGrid — with real disk attachment forwarding and inline `cid:` images.

---

## Project Structure
```text
├── server.ts                       # Hardened Express server, Swagger /api/docs, Vite/dist serving
├── server/
│   ├── crypto.ts                   # AES-256-GCM encryption, scrypt hashing, SHA-256 token hashing
│   ├── db.ts                       # SQLite WAL engine, schema migrations, idempotent seeding
│   ├── store.ts                    # Parameterized SQLite repository & CSV injection sanitizer
│   ├── dispatchers.ts              # Webglit multipart, 8 email providers (SES v2 SDK), CID & SSRF guards
│   ├── queueWorker.ts              # Atomic BEGIN IMMEDIATE leasing, backoff retries, crash recovery
│   ├── openapi.ts                  # Complete OpenAPI 3.0.3 specification
│   └── laravelBlueprint.ts         # Laravel 11+ file generator & ZIP exporter
├── src/
│   ├── shared/types.ts             # Shared TypeScript interfaces
│   ├── lib/                        # API client (in-memory Bearer token), themes, merge-tag helpers
│   └── components/                 # Installer, Login, AppShell, Dashboard, Campaigns, Contacts, Settings, Logs
├── Dockerfile                      # Multi-stage Node 22 production container image
├── .dockerignore
├── data/                           # SQLite database & install lockfile (persistent volume)
└── uploads/                        # Uploaded attachments & branding logo (persistent volume)
```

---

## Security Notes
- Provider secrets are encrypted at rest with **AES-256-GCM** using `ENCRYPTION_KEY` and masked on API reads.
- Passwords are salted and hashed with **scrypt** (`timingSafeEqual`); session tokens are stored **SHA-256 hashed** in SQLite.
- All database access uses parameterized prepared statements; dynamic `:id` route parameters are validated as positive integers and request bodies are validated with **Zod**.
- Security headers (**Helmet**), tiered **rate limiting**, safe upload serving (`X-Content-Type-Options: nosniff`, `Content-Disposition: attachment` for non-images, strict directory confinement), CSV formula-injection neutralization, and outbound URL **SSRF checks** are enforced server-side.
- Email HTML previews are sanitized and rendered inside `<iframe sandbox="">`.
- Administrative mutations (settings, providers, team accounts, system diagnostics) require `super_admin` access and are recorded in the immutable activity log.
