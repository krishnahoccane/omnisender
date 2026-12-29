<?php
declare(strict_types=1);
use RelayDesk\Core\Config;
use RelayDesk\Core\Database;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

$isSuper = ($currentUser['role'] ?? '') === 'super_admin';
$tabs = [
    'appearance' => 'Appearance & Brand',
    'whatsapp' => 'WhatsApp (Webglit)',
    'email' => 'Email Providers (8)',
    'team' => 'Team',
    'system' => 'System & Zero-CLI Cron',
];
if (!isset($tabs[$tab])) {
    $tab = 'appearance';
}
$themes = [
    'midnight-dark' => ['Midnight Dark', '#0b0f17', '#111827', '#6366f1'],
    'royal-indigo' => ['Royal Indigo', '#0e1021', '#151833', '#8b5cf6'],
    'emerald-slate' => ['Emerald Slate', '#091413', '#0f1f1d', '#10b981'],
    'classic-light' => ['Classic Light', '#f8fafc', '#ffffff', '#4f46e5'],
];
?>
<div class="page-head">
  <div>
    <h1>Settings</h1>
    <p>Configure branding, themes, Webglit WhatsApp, 8 email providers, team roles, and unattended URL cron.</p>
  </div>
</div>

<div class="tabs">
  <?php foreach ($tabs as $key => $label): ?>
    <a class="<?= $tab === $key ? 'active' : '' ?>" href="<?= Security::e(Router::url('/settings?tab=' . $key)) ?>"><?= Security::e($label) ?></a>
  <?php endforeach; ?>
</div>

<?php if ($tab === 'appearance'): ?>
  <form method="post" action="<?= Security::e(Router::url('/settings/appearance')) ?>" enctype="multipart/form-data" class="panel stack">
    <?= Security::csrfField() ?>
    <div class="grid grid-2">
      <div class="field"><label>Company Name</label><input type="text" name="company_name" value="<?= Security::e($company['company_name'] ?? 'RelayDesk') ?>" required></div>
      <div class="field"><label>Timezone</label><input type="text" name="timezone" value="<?= Security::e($company['timezone'] ?? 'UTC') ?>" required></div>
      <div class="field"><label>Tagline</label><input type="text" name="tagline" value="<?= Security::e($company['tagline'] ?? '') ?>"></div>
      <div class="field"><label>Support Email</label><input type="email" name="support_email" value="<?= Security::e($company['support_email'] ?? '') ?>"></div>
      <div class="field"><label>Website URL</label><input type="url" name="website_url" value="<?= Security::e($company['website_url'] ?? '') ?>"></div>
      <div class="field"><label>Upload New Logo (PNG/JPG/WEBP, max 2 MB)</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/gif"></div>
    </div>
    <div>
      <div style="font-size:12px;font-weight:500;color:var(--text-secondary);margin-bottom:8px">Theme Palette</div>
      <div class="grid grid-4">
        <?php foreach ($themes as $val => [$label, $c1, $c2, $c3]): ?>
          <label class="choice-card">
            <input type="radio" name="theme" value="<?= $val ?>" <?= ($appearance['theme'] ?? 'midnight-dark') === $val ? 'checked' : '' ?>><strong><?= Security::e($label) ?></strong>
            <div class="swatch-row"><span class="swatch" style="background:<?= $c1 ?>"></span><span class="swatch" style="background:<?= $c2 ?>"></span><span class="swatch" style="background:<?= $c3 ?>"></span></div>
          </label>
        <?php endforeach; ?>
      </div>
    </div>
    <div class="grid grid-2">
      <div class="field"><label>Login Style</label>
        <select name="login_style">
          <?php foreach (['split-screen' => 'Split Screen', 'glassmorphism' => 'Glassmorphism', 'minimal-clean' => 'Minimal Clean', 'full-bleed-gradient' => 'Full Bleed Gradient'] as $v => $l): ?>
            <option value="<?= $v ?>" <?= ($appearance['login_style'] ?? 'split-screen') === $v ? 'selected' : '' ?>><?= Security::e($l) ?></option>
          <?php endforeach; ?>
        </select>
      </div>
      <div class="field"><label>Navigation Layout</label>
        <select name="nav_style">
          <?php foreach (['left-collapsible' => 'Left Sidebar', 'top-horizontal' => 'Top Horizontal', 'compact-rail' => 'Compact Rail'] as $v => $l): ?>
            <option value="<?= $v ?>" <?= ($appearance['nav_style'] ?? 'left-collapsible') === $v ? 'selected' : '' ?>><?= Security::e($l) ?></option>
          <?php endforeach; ?>
        </select>
      </div>
    </div>
    <?php if ($isSuper): ?>
      <div><button type="submit" class="btn btn-primary">Save Appearance</button></div>
    <?php endif; ?>
  </form>

<?php elseif ($tab === 'whatsapp'): ?>
  <?php if ($wa): ?>
    <div class="stack">
      <form method="post" action="<?= Security::e(Router::url('/settings/whatsapp/' . (int) $wa['id'])) ?>" class="panel stack">
        <?= Security::csrfField() ?>
        <div class="row-between">
          <h2 style="margin:0;font-size:16px"><?= Security::e($wa['name']) ?></h2>
          <span class="mono secondary" style="font-size:12px"><?= strtoupper((string) $wa['delivery_mode']) ?> MODE</span>
        </div>
        <div class="grid grid-2">
          <div class="field"><label>Endpoint URL</label><input type="url" name="endpoint_url" value="<?= Security::e($wa['endpoint_url']) ?>" required></div>
          <div class="field"><label>Delivery Mode</label>
            <select name="delivery_mode">
              <option value="sandbox" <?= $wa['delivery_mode'] === 'sandbox' ? 'selected' : '' ?>>Sandbox (Simulated, No Real Sends)</option>
              <option value="live" <?= $wa['delivery_mode'] === 'live' ? 'selected' : '' ?>>Live (Real Webglit Multipart API)</option>
            </select>
          </div>
          <div class="field"><label>App Key (leave blank to keep existing)</label><input type="password" name="app_key" placeholder="<?= !empty($wa['app_key_enc']) ? '•••••••• (saved encrypted)' : 'Enter Webglit appkey' ?>"></div>
          <div class="field"><label>Auth Key (leave blank to keep existing)</label><input type="password" name="auth_key" placeholder="<?= !empty($wa['auth_key_enc']) ? '•••••••• (saved encrypted)' : 'Enter Webglit authkey' ?>"></div>
        </div>
        <?php if ($isSuper): ?>
          <div><button type="submit" class="btn btn-primary">Save WhatsApp Settings</button></div>
        <?php endif; ?>
      </form>

      <?php if ($isSuper): ?>
        <form method="post" action="<?= Security::e(Router::url('/settings/whatsapp/' . (int) $wa['id'] . '/test')) ?>" class="panel row">
          <?= Security::csrfField() ?>
          <input type="text" name="test_phone" placeholder="+919820100101" style="max-width:260px" required>
          <button type="submit" class="btn btn-secondary">Send Test WhatsApp</button>
        </form>
      <?php endif; ?>
    </div>
  <?php endif; ?>

<?php elseif ($tab === 'email'): ?>
  <div class="stack">
    <?php foreach ($emailProviders as $ep): $cfg = $ep['_cfg'] ?? []; ?>
      <div class="panel stack" style="<?= !empty($ep['is_active']) ? 'border-color:var(--accent)' : '' ?>">
        <div class="row-between">
          <div>
            <h2 style="margin:0;font-size:15px"><?= Security::e($ep['name']) ?></h2>
            <p class="muted" style="margin:2px 0 0;font-size:12.5px"><?= Security::e($ep['description']) ?></p>
          </div>
          <div class="row">
            <?php if (!empty($ep['is_active'])): ?>
              <span class="ok" style="font-size:12.5px;font-weight:600">Active Provider</span>
            <?php elseif ($isSuper): ?>
              <form method="post" action="<?= Security::e(Router::url('/settings/email/' . (int) $ep['id'] . '/activate')) ?>">
                <?= Security::csrfField() ?>
                <button type="submit" class="btn btn-secondary btn-sm">Set Active</button>
              </form>
            <?php endif; ?>
          </div>
        </div>

        <form method="post" action="<?= Security::e(Router::url('/settings/email/' . (int) $ep['id'])) ?>" class="stack" style="gap:12px">
          <?= Security::csrfField() ?>
          <div class="grid grid-3">
            <div class="field"><label>From Email</label><input type="email" name="from_address" value="<?= Security::e($ep['from_address']) ?>"></div>
            <div class="field"><label>From Name</label><input type="text" name="from_name" value="<?= Security::e($ep['from_name']) ?>"></div>
            <div class="field"><label>Mode</label>
              <select name="delivery_mode">
                <option value="sandbox" <?= $ep['delivery_mode'] === 'sandbox' ? 'selected' : '' ?>>Sandbox</option>
                <option value="live" <?= $ep['delivery_mode'] === 'live' ? 'selected' : '' ?>>Live</option>
              </select>
            </div>
          </div>

          <div class="grid grid-3">
            <?php foreach ($cfg as $ck => $cv): $isSecret = preg_match('/key|secret|password|token/i', (string) $ck) === 1; ?>
              <div class="field">
                <label><?= Security::e(ucwords(str_replace('_', ' ', (string) $ck))) ?></label>
                <input type="<?= $isSecret ? 'password' : 'text' ?>" name="config[<?= Security::e($ck) ?>]" value="<?= $isSecret ? '' : Security::e($cv) ?>" placeholder="<?= ($isSecret && $cv !== '') ? '•••••••• (saved)' : '' ?>">
              </div>
            <?php endforeach; ?>
          </div>

          <?php if ($isSuper): ?>
            <div class="row-between">
              <button type="submit" class="btn btn-primary btn-sm">Save <?= Security::e($ep['name']) ?></button>
            </div>
          <?php endif; ?>
        </form>

        <?php if ($isSuper): ?>
          <form method="post" action="<?= Security::e(Router::url('/settings/email/' . (int) $ep['id'] . '/test')) ?>" class="row" style="border-top:1px solid var(--border-hairline);padding-top:12px">
            <?= Security::csrfField() ?>
            <input type="email" name="test_email" placeholder="recipient@example.com" style="max-width:260px" required>
            <button type="submit" class="btn btn-secondary btn-sm">Send Test Email</button>
          </form>
        <?php endif; ?>
      </div>
    <?php endforeach; ?>
  </div>

<?php elseif ($tab === 'team'): ?>
  <div class="stack">
    <?php if ($isSuper): ?>
      <form method="post" action="<?= Security::e(Router::url('/settings/users')) ?>" class="panel stack">
        <?= Security::csrfField() ?>
        <h2 style="margin:0;font-size:15px">Add Team Member</h2>
        <div class="grid grid-4">
          <div class="field"><label>Name</label><input type="text" name="name" required></div>
          <div class="field"><label>Email</label><input type="email" name="email" required></div>
          <div class="field"><label>Password (8+ chars)</label><input type="password" name="password" required minlength="8"></div>
          <div class="field"><label>Role</label><select name="role"><option value="operator">Operator</option><option value="super_admin">Super Admin</option></select></div>
        </div>
        <div><button type="submit" class="btn btn-primary btn-sm">Create User</button></div>
      </form>
    <?php endif; ?>

    <div class="panel panel-flush">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Created</th><th class="text-right">Action</th></tr></thead>
          <tbody>
            <?php foreach ($users as $u): ?>
              <tr>
                <td><?= Security::e($u['name']) ?></td>
                <td class="secondary"><?= Security::e($u['email']) ?></td>
                <td class="mono" style="font-size:12px"><?= Security::e($u['role'] === 'super_admin' ? 'Super Admin' : 'Operator') ?></td>
                <td class="muted mono" style="font-size:12px"><?= Security::e($u['created_at']) ?></td>
                <td class="text-right">
                  <?php if ($isSuper && (int) $u['id'] !== (int) ($currentUser['id'] ?? 0)): ?>
                    <form method="post" action="<?= Security::e(Router::url('/settings/users/' . (int) $u['id'] . '/delete')) ?>" onsubmit="return confirm('Delete this user account?')">
                      <?= Security::csrfField() ?>
                      <button type="submit" class="btn btn-danger btn-sm">Remove</button>
                    </form>
                  <?php else: ?>
                    <span class="muted" style="font-size:12px">—</span>
                  <?php endif; ?>
                </td>
              </tr>
            <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    </div>
  </div>

<?php else: ?>
  <div class="stack">
    <div class="panel stack">
      <h2 style="margin:0;font-size:15px">System Runtime (Zero-CLI Pure PHP)</h2>
      <div class="grid grid-3">
        <div><div class="muted" style="font-size:12px">PHP Version</div><div class="mono" style="margin-top:4px"><?= Security::e(PHP_VERSION) ?></div></div>
        <div><div class="muted" style="font-size:12px">Database Driver</div><div class="mono" style="margin-top:4px"><?= Security::e(strtoupper(Database::driver())) ?></div></div>
        <div><div class="muted" style="font-size:12px">Encryption</div><div class="mono ok" style="margin-top:4px">AES-256-GCM Active</div></div>
      </div>
    </div>

    <div class="panel stack">
      <h2 style="margin:0;font-size:15px">Optional Unattended Sending (URL Cron — No SSH/CLI)</h2>
      <p class="muted" style="margin:0;font-size:13px">Running campaigns send automatically while you keep the campaign tracker tab open. To keep sending after closing your browser, call this secret URL every minute from a free web cron service (like cron-job.org) or your hosting panel URL cron.</p>
      <div class="code-snippet mono"><?= Security::e($cronUrl) ?></div>
      <?php if ($isSuper): ?>
        <form method="post" action="<?= Security::e(Router::url('/settings/cron/rotate')) ?>">
          <?= Security::csrfField() ?>
          <button type="submit" class="btn btn-secondary btn-sm">Rotate Secret Token</button>
        </form>
      <?php endif; ?>
    </div>
  </div>
<?php endif; ?>
