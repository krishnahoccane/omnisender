<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
?>
<div class="page-head">
  <div>
    <h1>Dashboard</h1>
    <p>Live overview of contacts, campaigns, and active delivery providers.</p>
  </div>
  <a class="btn btn-primary" href="<?= Security::e(Router::url('/campaigns/create')) ?>">+ New Campaign</a>
</div>

<div class="grid grid-4" style="margin-bottom:20px">
  <div class="panel"><p class="kpi-label">Total Contacts</p><p class="kpi-val"><?= number_format($stats['contacts']) ?></p></div>
  <div class="panel"><p class="kpi-label">Contact Lists</p><p class="kpi-val"><?= number_format($stats['lists']) ?></p></div>
  <div class="panel"><p class="kpi-label">Messages Sent</p><p class="kpi-val ok"><?= number_format($stats['sent']) ?></p></div>
  <div class="panel"><p class="kpi-label">Failed Deliveries</p><p class="kpi-val <?= $stats['failed'] > 0 ? 'err' : '' ?>"><?= number_format($stats['failed']) ?></p></div>
</div>

<div class="grid grid-2" style="margin-bottom:20px">
  <div class="panel">
    <div class="row-between">
      <div>
        <div class="muted" style="font-size:12px">Active Email Provider</div>
        <div style="font-size:16px;font-weight:600;margin-top:4px"><?= Security::e($activeEmail['name'] ?? 'Not Configured') ?></div>
      </div>
      <span class="secondary mono" style="font-size:12px"><?= Security::e(strtoupper((string) ($activeEmail['delivery_mode'] ?? 'none'))) ?></span>
    </div>
  </div>
  <div class="panel">
    <div class="row-between">
      <div>
        <div class="muted" style="font-size:12px">Active WhatsApp Provider</div>
        <div style="font-size:16px;font-weight:600;margin-top:4px"><?= Security::e($activeWa['name'] ?? 'Not Configured') ?></div>
      </div>
      <span class="secondary mono" style="font-size:12px"><?= Security::e(strtoupper((string) ($activeWa['delivery_mode'] ?? 'none'))) ?></span>
    </div>
  </div>
</div>

<div class="grid grid-2">
  <div class="panel panel-flush">
    <div class="panel-head"><h2>Recent Campaigns</h2><a href="<?= Security::e(Router::url('/campaigns')) ?>" style="font-size:12px">View all</a></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Campaign</th><th>Channel</th><th>Status</th><th class="text-right">Progress</th></tr></thead>
        <tbody>
          <?php if (empty($recentCampaigns)): ?>
            <tr><td colspan="4" class="muted">No campaigns yet.</td></tr>
          <?php endif; ?>
          <?php foreach ($recentCampaigns as $c): ?>
            <tr>
              <td><a href="<?= Security::e(Router::url('/campaigns/' . (int) $c['id'])) ?>"><?= Security::e($c['name']) ?></a></td>
              <td class="secondary"><?= Security::e(ucfirst((string) $c['channel'])) ?></td>
              <td class="<?= $c['status'] === 'completed' ? 'ok' : ($c['status'] === 'running' ? 'info' : 'secondary') ?>"><?= Security::e(ucfirst((string) $c['status'])) ?></td>
              <td class="text-right mono"><?= (int) $c['sent_count'] ?> / <?= (int) $c['total_count'] ?></td>
            </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </div>

  <div class="panel panel-flush">
    <div class="panel-head"><h2>Recent Activity</h2><a href="<?= Security::e(Router::url('/activity-logs')) ?>" style="font-size:12px">View all</a></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Action</th><th>Details</th></tr></thead>
        <tbody>
          <?php if (empty($recentLogs)): ?>
            <tr><td colspan="2" class="muted">No activity recorded yet.</td></tr>
          <?php endif; ?>
          <?php foreach ($recentLogs as $log): ?>
            <tr>
              <td class="mono" style="font-size:12px;white-space:nowrap"><?= Security::e($log['action']) ?></td>
              <td class="secondary" style="font-size:12.5px"><?= Security::e($log['description']) ?></td>
            </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>
  </div>
</div>
