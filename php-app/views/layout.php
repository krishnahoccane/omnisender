<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

$theme = Security::e($appearance['theme'] ?? 'midnight-dark');
$navStyle = (string) ($appearance['nav_style'] ?? 'left-collapsible');
$brandName = Security::e($company['company_name'] ?? 'RelayDesk');
$logoUrl = Security::safeUrl((string) ($company['logo_url'] ?? ''));
$currentPath = Router::currentPath();

$navItems = [
    ['/', 'Dashboard', '⌂'],
    ['/contacts', 'Contacts', '◎'],
    ['/campaigns', 'Campaigns', '▸'],
    ['/activity-logs', 'Activity Logs', '≡'],
    ['/settings', 'Settings', '⚙'],
];
$isActive = static function (string $href) use ($currentPath): bool {
    if ($href === '/') {
        return $currentPath === '/';
    }
    return $currentPath === $href || str_starts_with($currentPath, $href . '/');
};
?>
<!doctype html>
<html lang="en" data-theme="<?= $theme ?>">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= $brandName ?></title>
  <link rel="stylesheet" href="<?= Security::e(Router::url('/assets/app.css')) ?>">
</head>
<body>
<?php if ($navStyle === 'top-horizontal'): ?>
<div class="shell shell-top">
  <header class="topbar">
    <a class="brand" href="<?= Security::e(Router::url('/')) ?>">
      <span class="brand-mark"><?php if ($logoUrl !== ''): ?><img src="<?= Security::e($logoUrl) ?>" alt=""><?php else: ?><?= Security::e(strtoupper(substr($company['company_name'] ?? 'R', 0, 1))) ?><?php endif; ?></span>
      <span class="brand-text"><?= $brandName ?></span>
    </a>
    <nav class="nav nav-horizontal">
      <?php foreach ($navItems as [$href, $label, $icon]): ?>
        <a href="<?= Security::e(Router::url($href)) ?>" class="<?= $isActive($href) ? 'active' : '' ?>"><span><?= $icon ?></span><span class="nav-label"><?= Security::e($label) ?></span></a>
      <?php endforeach; ?>
    </nav>
    <form method="post" action="<?= Security::e(Router::url('/logout')) ?>" class="row">
      <?= Security::csrfField() ?>
      <span class="muted" style="font-size:12px"><?= Security::e($currentUser['name'] ?? '') ?></span>
      <button type="submit" class="btn btn-secondary btn-sm">Sign Out</button>
    </form>
  </header>
  <main class="main">
    <?php require __DIR__ . '/alerts.php'; ?>
    <?= $content ?>
  </main>
</div>
<?php else: ?>
<div class="shell">
  <aside class="sidebar <?= $navStyle === 'compact-rail' ? 'sidebar-rail' : '' ?>">
    <a class="brand" href="<?= Security::e(Router::url('/')) ?>">
      <span class="brand-mark"><?php if ($logoUrl !== ''): ?><img src="<?= Security::e($logoUrl) ?>" alt=""><?php else: ?><?= Security::e(strtoupper(substr($company['company_name'] ?? 'R', 0, 1))) ?><?php endif; ?></span>
      <span class="brand-text"><?= $brandName ?></span>
    </a>
    <nav class="nav">
      <?php foreach ($navItems as [$href, $label, $icon]): ?>
        <a href="<?= Security::e(Router::url($href)) ?>" title="<?= Security::e($label) ?>" class="<?= $isActive($href) ? 'active' : '' ?>"><span><?= $icon ?></span><span class="nav-label"><?= Security::e($label) ?></span></a>
      <?php endforeach; ?>
    </nav>
    <div class="sidebar-foot">
      <div class="user-meta">
        <div style="font-size:13px;font-weight:600"><?= Security::e($currentUser['name'] ?? '') ?></div>
        <div class="muted" style="font-size:11.5px"><?= Security::e($currentUser['role'] === 'super_admin' ? 'Super Admin' : 'Operator') ?></div>
      </div>
      <form method="post" action="<?= Security::e(Router::url('/logout')) ?>">
        <?= Security::csrfField() ?>
        <button type="submit" class="btn btn-secondary btn-sm" style="width:100%">Sign Out</button>
      </form>
    </div>
  </aside>
  <main class="main">
    <?php require __DIR__ . '/alerts.php'; ?>
    <?= $content ?>
  </main>
</div>
<?php endif; ?>
</body>
</html>
