<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
?>
<div class="page-head">
  <div>
    <h1>Campaigns</h1>
    <p>Launch and monitor WhatsApp & Email campaigns with line-by-line delivery tracking.</p>
  </div>
  <a class="btn btn-primary" href="<?= Security::e(Router::url('/campaigns/create')) ?>">+ New Campaign</a>
</div>

<div class="panel panel-flush">
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Channel</th>
          <th>List</th>
          <th>Provider</th>
          <th>Status</th>
          <th class="text-right">Sent / Total</th>
          <th class="text-right">Failed</th>
          <th class="text-right">Actions</th>
        </tr>
      </thead>
      <tbody>
        <?php if (empty($campaigns)): ?>
          <tr><td colspan="8" class="muted" style="padding:24px;text-align:center">No campaigns created yet.</td></tr>
        <?php endif; ?>
        <?php foreach ($campaigns as $c): ?>
          <tr>
            <td><a href="<?= Security::e(Router::url('/campaigns/' . (int) $c['id'])) ?>" style="font-weight:600"><?= Security::e($c['name']) ?></a></td>
            <td class="secondary"><?= Security::e(ucfirst((string) $c['channel'])) ?></td>
            <td class="secondary"><?= Security::e($c['list_name'] ?? '—') ?></td>
            <td class="muted" style="font-size:12px"><?= Security::e($c['provider_label']) ?></td>
            <td class="<?= $c['status'] === 'completed' ? 'ok' : ($c['status'] === 'running' ? 'info' : ($c['status'] === 'paused' ? 'warn' : 'secondary')) ?>"><?= Security::e(ucfirst((string) $c['status'])) ?></td>
            <td class="text-right mono"><?= (int) $c['sent_count'] ?> / <?= (int) $c['total_count'] ?></td>
            <td class="text-right mono <?= (int) $c['failed_count'] > 0 ? 'err' : 'muted' ?>"><?= (int) $c['failed_count'] ?></td>
            <td class="text-right">
              <div class="row" style="justify-content:flex-end;gap:6px">
                <a class="btn btn-secondary btn-sm" href="<?= Security::e(Router::url('/campaigns/' . (int) $c['id'])) ?>">Open</a>
                <form method="post" action="<?= Security::e(Router::url('/campaigns/' . (int) $c['id'] . '/delete')) ?>" onsubmit="return confirm('Delete this campaign and its delivery logs?')">
                  <?= Security::csrfField() ?>
                  <button type="submit" class="btn btn-danger btn-sm">Delete</button>
                </form>
              </div>
            </td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>
