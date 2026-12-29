<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

$labels = ['1. Checks', '2. Database', '3. Queue Mode', '4. SMTP', '5. Admin', '6. Brand & Theme'];
$themes = [
    'midnight-dark' => ['Midnight Dark', '#0b0f17', '#111827', '#6366f1'],
    'royal-indigo' => ['Royal Indigo', '#0e1021', '#151833', '#8b5cf6'],
    'emerald-slate' => ['Emerald Slate', '#091413', '#0f1f1d', '#10b981'],
    'classic-light' => ['Classic Light', '#f8fafc', '#ffffff', '#4f46e5'],
];
?>
<!doctype html>
<html lang="en" data-theme="midnight-dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>RelayDesk Zero-CLI Installer</title>
  <link rel="stylesheet" href="<?= Security::e(Router::url('/assets/app.css')) ?>">
</head>
<body>
<div class="auth-wrap" style="align-items:flex-start;padding-top:42px">
  <div style="width:100%;max-width:780px">
    <div class="row-between" style="margin-bottom:20px">
      <div class="brand"><span class="brand-mark">R</span><span>RelayDesk Installer</span></div>
      <span class="muted" style="font-size:12px">100% Zero-CLI · Pure PHP</span>
    </div>

    <div class="steps">
      <?php foreach ($labels as $i => $lbl): $n = $i + 1; ?>
        <div class="step-item <?= $n === $step ? 'active' : ($n < $step ? 'done' : '') ?>"><?= Security::e($lbl) ?></div>
      <?php endforeach; ?>
    </div>

    <?php require __DIR__ . '/alerts.php'; ?>

    <div class="panel">
      <?php if ($step === 1): ?>
        <h2 style="margin:0 0 6px">System Prerequisites</h2>
        <p class="muted" style="margin:0 0 18px">Everything runs on standard PHP extensions — no Composer, no Node, no SSH.</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Requirement</th><th>Status</th><th class="text-right">Result</th></tr></thead>
            <tbody>
              <?php foreach ($checks as $c): ?>
                <tr>
                  <td><?= Security::e($c['label']) ?></td>
                  <td class="secondary mono" style="font-size:12px"><?= Security::e($c['detail']) ?></td>
                  <td class="text-right <?= $c['passed'] ? 'ok' : 'err' ?>"><?= $c['passed'] ? 'Pass' : 'Missing' ?></td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
        <div class="row-between" style="margin-top:20px">
          <span class="muted" style="font-size:12px"><?= $allPassed ? 'All checks passed.' : 'Fix missing items on your hosting panel, then refresh.' ?></span>
          <?php if ($allPassed): ?>
            <a class="btn btn-primary" href="<?= Security::e(Router::url('/install?step=2')) ?>">Continue to Database →</a>
          <?php else: ?>
            <a class="btn btn-secondary" href="<?= Security::e(Router::url('/install?step=1')) ?>">Re-check</a>
          <?php endif; ?>
        </div>

      <?php elseif ($step === 2): ?>
        <h2 style="margin:0 0 6px">Database Setup</h2>
        <p class="muted" style="margin:0 0 18px">Choose MySQL (recommended for production) or SQLite (zero database setup).</p>
        <form method="post" action="<?= Security::e(Router::url('/install/database')) ?>" class="stack">
          <?= Security::csrfField() ?>
          <div class="grid grid-2">
            <label class="choice-card"><input type="radio" name="driver" value="mysql" <?= Router::old('driver', $dbConfig['driver'] ?? 'mysql') !== 'sqlite' ? 'checked' : '' ?>><strong>MySQL / MariaDB</strong><div class="muted" style="font-size:12px;margin-top:4px">Use an empty database created in cPanel.</div></label>
            <label class="choice-card"><input type="radio" name="driver" value="sqlite" <?= Router::old('driver', $dbConfig['driver'] ?? 'mysql') === 'sqlite' ? 'checked' : '' ?>><strong>SQLite File</strong><div class="muted" style="font-size:12px;margin-top:4px">Stored automatically in <code>storage/relaydesk.sqlite</code>.</div></label>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>MySQL Host</label><input type="text" name="host" value="<?= Security::e(Router::old('host', (string) ($dbConfig['host'] ?? '127.0.0.1'))) ?>"></div>
            <div class="field"><label>MySQL Port</label><input type="number" name="port" value="<?= Security::e(Router::old('port', (string) ($dbConfig['port'] ?? 3306))) ?>"></div>
            <div class="field"><label>Database Name</label><input type="text" name="database" value="<?= Security::e(Router::old('database', (string) ($dbConfig['database'] ?? ''))) ?>"></div>
            <div class="field"><label>Database Username</label><input type="text" name="username" value="<?= Security::e(Router::old('username', (string) ($dbConfig['username'] ?? ''))) ?>"></div>
          </div>
          <div class="field"><label>Database Password</label><input type="password" name="password" placeholder="Leave blank if SQLite or no password"></div>
          <div class="row-between">
            <a class="btn btn-secondary" href="<?= Security::e(Router::url('/install?step=1')) ?>">← Back</a>
            <div class="row">
              <button type="submit" name="action" value="test" class="btn btn-secondary">Test Connection</button>
              <button type="submit" name="action" value="save" class="btn btn-primary">Create Tables & Continue →</button>
            </div>
          </div>
        </form>

      <?php elseif ($step === 3): ?>
        <h2 style="margin:0 0 6px">Zero-CLI Delivery Mode</h2>
        <p class="muted" style="margin:0 0 18px">No queue worker daemon or SSH command needed. Campaigns send live in small safe batches while you watch the campaign tracker, and you also get a secret webhook URL in Settings for optional unattended sending via cPanel URL cron or cron-job.org.</p>
        <form method="post" action="<?= Security::e(Router::url('/install/queue')) ?>" class="stack">
          <?= Security::csrfField() ?>
          <div class="field" style="max-width:260px">
            <label>Default Recipients Per Batch (1–20)</label>
            <input type="number" name="batch_size" min="1" max="20" value="5">
          </div>
          <div class="row-between">
            <a class="btn btn-secondary" href="<?= Security::e(Router::url('/install?step=2')) ?>">← Back</a>
            <button type="submit" class="btn btn-primary">Continue to SMTP →</button>
          </div>
        </form>

      <?php elseif ($step === 4): ?>
        <h2 style="margin:0 0 6px">Initial SMTP Setup (Optional)</h2>
        <p class="muted" style="margin:0 0 18px">Configure SMTP now, or skip and set up any of the 8 providers (SMTP, Microsoft Graph, Mailgun, Amazon SES, Postmark, Brevo, Resend, SendGrid) inside Settings.</p>
        <form method="post" action="<?= Security::e(Router::url('/install/smtp')) ?>" class="stack">
          <?= Security::csrfField() ?>
          <div class="grid grid-2">
            <div class="field"><label>SMTP Host</label><input type="text" name="host" value="<?= Security::e(Router::old('host')) ?>" placeholder="smtp.example.com"></div>
            <div class="field"><label>Port</label><input type="number" name="port" value="<?= Security::e(Router::old('port', '587')) ?>"></div>
            <div class="field"><label>Encryption</label>
              <select name="encryption">
                <option value="tls">TLS (STARTTLS - 587)</option>
                <option value="ssl">SSL (465)</option>
                <option value="none">None (25)</option>
              </select>
            </div>
            <div class="field"><label>Username</label><input type="text" name="username" value="<?= Security::e(Router::old('username')) ?>"></div>
            <div class="field"><label>Password</label><input type="password" name="password"></div>
            <div class="field"><label>From Email</label><input type="email" name="from_address" value="<?= Security::e(Router::old('from_address')) ?>"></div>
            <div class="field"><label>From Name</label><input type="text" name="from_name" value="<?= Security::e(Router::old('from_name', 'RelayDesk')) ?>"></div>
            <div class="field"><label>Test Recipient Email (optional)</label><input type="email" name="test_email" value="<?= Security::e(Router::old('test_email')) ?>"></div>
          </div>
          <div class="row-between">
            <a class="btn btn-secondary" href="<?= Security::e(Router::url('/install?step=3')) ?>">← Back</a>
            <div class="row">
              <button type="submit" name="skip_smtp" value="1" class="btn btn-secondary">Skip for Now</button>
              <button type="submit" name="action" value="test" class="btn btn-secondary">Send Test Email</button>
              <button type="submit" name="action" value="save" class="btn btn-primary">Save & Continue →</button>
            </div>
          </div>
        </form>

      <?php elseif ($step === 5): ?>
        <h2 style="margin:0 0 6px">Create Super Admin Account</h2>
        <p class="muted" style="margin:0 0 18px">This account manages branding, providers, team members, and campaigns.</p>
        <form method="post" action="<?= Security::e(Router::url('/install/admin')) ?>" class="stack">
          <?= Security::csrfField() ?>
          <div class="grid grid-2">
            <div class="field"><label>Full Name</label><input type="text" name="name" required value="<?= Security::e(Router::old('name')) ?>"></div>
            <div class="field"><label>Admin Email</label><input type="email" name="email" required value="<?= Security::e(Router::old('email')) ?>"></div>
            <div class="field"><label>Password (8+ chars)</label><input type="password" name="password" required minlength="8"></div>
            <div class="field"><label>Confirm Password</label><input type="password" name="password_confirmation" required minlength="8"></div>
          </div>
          <div class="row-between">
            <a class="btn btn-secondary" href="<?= Security::e(Router::url('/install?step=4')) ?>">← Back</a>
            <button type="submit" class="btn btn-primary">Create Admin & Continue →</button>
          </div>
        </form>

      <?php else: ?>
        <h2 style="margin:0 0 6px">Brand, Theme & Lock Installer</h2>
        <p class="muted" style="margin:0 0 18px">Once finished, the installer locks permanently and redirects to Sign In.</p>
        <form method="post" action="<?= Security::e(Router::url('/install/finish')) ?>" enctype="multipart/form-data" class="stack">
          <?= Security::csrfField() ?>
          <div class="grid grid-2">
            <div class="field"><label>Company Name</label><input type="text" name="company_name" required value="RelayDesk"></div>
            <div class="field"><label>Timezone</label><input type="text" name="timezone" required value="UTC"></div>
            <div class="field"><label>Tagline</label><input type="text" name="tagline" value="Bulk WhatsApp & Email Campaign Platform"></div>
            <div class="field"><label>Support Email</label><input type="email" name="support_email" placeholder="support@example.com"></div>
            <div class="field"><label>Website URL</label><input type="url" name="website_url" placeholder="https://marketing.elitespaceinteriors.com"></div>
            <div class="field"><label>Logo (PNG/JPG/WEBP, max 2 MB)</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/gif"></div>
          </div>
          <div>
            <div style="font-size:12px;font-weight:500;color:var(--text-secondary);margin-bottom:8px">Theme Palette</div>
            <div class="grid grid-4">
              <?php foreach ($themes as $val => [$label, $c1, $c2, $c3]): ?>
                <label class="choice-card">
                  <input type="radio" name="theme" value="<?= $val ?>" <?= $val === 'midnight-dark' ? 'checked' : '' ?>><strong><?= Security::e($label) ?></strong>
                  <div class="swatch-row"><span class="swatch" style="background:<?= $c1 ?>"></span><span class="swatch" style="background:<?= $c2 ?>"></span><span class="swatch" style="background:<?= $c3 ?>"></span></div>
                </label>
              <?php endforeach; ?>
            </div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Login Style</label>
              <select name="login_style">
                <option value="split-screen">Split Screen</option>
                <option value="glassmorphism">Glassmorphism</option>
                <option value="minimal-clean">Minimal Clean</option>
                <option value="full-bleed-gradient">Full Bleed Gradient</option>
              </select>
            </div>
            <div class="field"><label>Navigation Layout</label>
              <select name="nav_style">
                <option value="left-collapsible">Left Sidebar</option>
                <option value="top-horizontal">Top Horizontal</option>
                <option value="compact-rail">Compact Rail</option>
              </select>
            </div>
          </div>
          <div class="row-between">
            <a class="btn btn-secondary" href="<?= Security::e(Router::url('/install?step=5')) ?>">← Back</a>
            <button type="submit" class="btn btn-primary">Finish Installation & Lock →</button>
          </div>
        </form>
      <?php endif; ?>
    </div>
  </div>
</div>
</body>
</html>
