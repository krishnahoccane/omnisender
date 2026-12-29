<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

$cid = (int) $campaign['id'];
$total = max(1, (int) $counts['total']);
$done = (int) $counts['sent'] + (int) $counts['failed'];
$pct = (int) min(100, round(($done / $total) * 100));
$isRunning = $campaign['status'] === 'running';
?>
<div class="page-head">
  <div>
    <h1><?= Security::e($campaign['name']) ?></h1>
    <p><?= Security::e(ucfirst((string) $campaign['channel'])) ?> · <?= Security::e($campaign['provider_label']) ?> · List: <?= Security::e($campaign['list_name'] ?? '—') ?></p>
  </div>
  <div class="row">
    <a class="btn btn-secondary btn-sm" href="<?= Security::e(Router::url('/campaigns/' . $cid . '/export')) ?>">Export CSV</a>
    <?php if (in_array($campaign['status'], ['draft', 'paused', 'stopped'], true)): ?>
      <form method="post" action="<?= Security::e(Router::url('/campaigns/' . $cid . '/start')) ?>"><?= Security::csrfField() ?><button class="btn btn-primary btn-sm" type="submit">Start / Resume</button></form>
    <?php endif; ?>
    <?php if ($isRunning): ?>
      <form method="post" action="<?= Security::e(Router::url('/campaigns/' . $cid . '/pause')) ?>"><?= Security::csrfField() ?><button class="btn btn-secondary btn-sm" type="submit">Pause</button></form>
      <form method="post" action="<?= Security::e(Router::url('/campaigns/' . $cid . '/stop')) ?>"><?= Security::csrfField() ?><button class="btn btn-danger btn-sm" type="submit">Stop</button></form>
    <?php endif; ?>
    <?php if ((int) $counts['failed'] > 0): ?>
      <form method="post" action="<?= Security::e(Router::url('/campaigns/' . $cid . '/retry')) ?>"><?= Security::csrfField() ?><button class="btn btn-secondary btn-sm" type="submit">Retry Failed (<?= (int) $counts['failed'] ?>)</button></form>
    <?php endif; ?>
  </div>
</div>

<div class="grid grid-4" style="margin-bottom:16px">
  <div class="panel"><p class="kpi-label">Status</p><p class="kpi-val" style="font-size:20px"><?= Security::e(ucfirst((string) $campaign['status'])) ?></p></div>
  <div class="panel"><p class="kpi-label">Sent</p><p class="kpi-val ok"><?= (int) $counts['sent'] ?></p></div>
  <div class="panel"><p class="kpi-label">Failed</p><p class="kpi-val <?= (int) $counts['failed'] > 0 ? 'err' : '' ?>"><?= (int) $counts['failed'] ?></p></div>
  <div class="panel"><p class="kpi-label">Queued</p><p class="kpi-val info"><?= (int) $counts['pending'] ?></p></div>
</div>

<div class="panel" style="margin-bottom:18px">
  <div class="row-between" style="margin-bottom:8px;font-size:12.5px">
    <span id="worker-status"><?= $isRunning ? 'Live browser batch worker running (keep tab open, or trigger URL cron from Settings)...' : 'Delivery progress' ?></span>
    <span class="mono"><?= $done ?> / <?= (int) $counts['total'] ?> (<?= $pct ?>%)</span>
  </div>
  <div class="progress-track"><div class="progress-fill" style="width:<?= $pct ?>%"></div></div>
</div>

<div class="tabs">
  <?php foreach (['' => 'All', 'queued' => 'Queued', 'sent' => 'Sent', 'failed' => 'Failed'] as $val => $lbl): ?>
    <a class="<?= $filter === $val ? 'active' : '' ?>" href="<?= Security::e(Router::url('/campaigns/' . $cid . ($val !== '' ? '?status=' . $val : ''))) ?>"><?= Security::e($lbl) ?></a>
  <?php endforeach; ?>
</div>

<div class="panel panel-flush">
  <div class="table-wrap">
    <table>
      <thead><tr><th>Recipient</th><th>Target</th><th>Status</th><th>Attempts</th><th>HTTP</th><th>Response / Error</th><th class="text-right">Action</th></tr></thead>
      <tbody>
        <?php if (empty($recipients)): ?>
          <tr><td colspan="7" class="muted" style="padding:20px;text-align:center">No recipients match this filter.</td></tr>
        <?php endif; ?>
        <?php foreach ($recipients as $r): ?>
          <tr>
            <td><?= Security::e($r['contact_name']) ?></td>
            <td class="mono secondary" style="font-size:12px"><?= Security::e($r['target']) ?></td>
            <td class="<?= $r['status'] === 'sent' ? 'ok' : ($r['status'] === 'failed' ? 'err' : 'info') ?>"><?= Security::e(ucfirst((string) $r['status'])) ?></td>
            <td class="mono"><?= (int) $r['attempts'] ?></td>
            <td class="mono secondary"><?= $r['http_code'] !== null ? (int) $r['http_code'] : '—' ?></td>
            <td class="muted" style="font-size:12px;max-width:340px;word-break:break-word"><?= Security::e($r['error_message'] ?: substr((string) ($r['api_response'] ?? ''), 0, 140)) ?></td>
            <td class="text-right">
              <form method="post" action="<?= Security::e(Router::url('/campaign-recipients/' . (int) $r['id'] . '/resend')) ?>">
                <?= Security::csrfField() ?>
                <button type="submit" class="btn btn-secondary btn-sm">Resend</button>
              </form>
            </td>
          </tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>

<?php if ($isRunning): ?>
<script>
(function () {
  var tickUrl = <?= json_encode(Router::url('/campaigns/' . $cid . '/tick')) ?>;
  var csrf = <?= json_encode(Security::csrfToken()) ?>;
  var statusEl = document.getElementById('worker-status');
  function runBatch() {
    var body = new FormData();
    body.append('_csrf', csrf);
    fetch(tickUrl, { method: 'POST', body: body, credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.status === 'running' && data.remaining > 0) {
          if (statusEl) {
            statusEl.textContent = 'Sent batch (' + data.processed + ' processed, ' + data.remaining + ' remaining)... refreshing';
          }
          setTimeout(function () { window.location.reload(); }, 900);
        } else {
          window.location.reload();
        }
      })
      .catch(function () {
        if (statusEl) {
          statusEl.textContent = 'Waiting before retry...';
        }
        setTimeout(runBatch, 3000);
      });
  }
  setTimeout(runBatch, 700);
})();
</script>
<?php endif; ?>
