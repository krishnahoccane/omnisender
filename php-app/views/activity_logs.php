<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
?>
<div class="page-head">
  <div>
    <h1>Activity Logs</h1>
    <p>Immutable audit trail of sign-ins, imports, campaigns, and provider changes.</p>
  </div>
  <a class="btn btn-secondary btn-sm" href="<?= Security::e(Router::url('/activity-logs/export')) ?>">Export CSV</a>
</div>

<div class="tabs">
  <?php foreach (['' => 'All', 'auth' => 'Auth', 'contacts' => 'Contacts', 'campaigns' => 'Campaigns', 'settings' => 'Settings', 'installer' => 'Installer'] as $k => $lbl): ?>
    <a class="<?= $module === $k ? 'active' : '' ?>" href="<?= Security::e(Router::url('/activity-logs' . ($k !== '' ? '?module=' . $k : ''))) ?>"><?= Security::e($lbl) ?></a>
  <?php endforeach; ?>
</div>

<div class="panel panel-flush">
  <div class="table-wrap">
    <table>
      <thead><tr><th>Timestamp (UTC)</th><th>User</th><th>Module</th><th>Action</th><th>Description</th><th>IP</th></tr></thead>
      <tbody>
        <?php if (empty($logs)): ?>
          <tr><td colspan="6" class="muted" style="padding:20px;text-align:center">No audit entries found.</td></tr>
        <?php endif; ?>
        <?php foreach ($logs as $l): ?>
          <tr>
            <td class="mono muted" style="font-size:12px;white-space:nowrap"><?= Security::e($l['created_at']) ?></td>
            <td><?= Security::e($l['user_name']) ?></td>
            <td class="secondary"><?= Security::e($l['module']) ?></td>
            <td class="mono" style="font-size:12px"><?= Security::e($l['action']) ?></td>
            <td class="secondary"><?= Security::e($l['description']) ?></td>
            <td class="mono muted" style="font-size:12px"><?= Security::e($l['ip_address']) ?></td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>
