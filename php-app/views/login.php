<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

$theme = Security::e($appearance['theme'] ?? 'midnight-dark');
$style = (string) ($appearance['login_style'] ?? 'split-screen');
$brandName = Security::e($company['company_name'] ?? 'RelayDesk');
$tagline = Security::e($company['tagline'] ?? 'Bulk WhatsApp & Email Campaign Platform');
$logoUrl = Security::safeUrl((string) ($company['logo_url'] ?? ''));
?>
<!doctype html>
<html lang="en" data-theme="<?= $theme ?>">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sign In — <?= $brandName ?></title>
  <link rel="stylesheet" href="<?= Security::e(Router::url('/assets/app.css')) ?>">
</head>
<body>
<?php if ($style === 'split-screen'): ?>
<div class="auth-wrap auth-split">
  <section class="auth-brand-panel">
    <div class="brand" style="color:#fff">
      <span class="brand-mark" style="background:#fff;color:#0f172a"><?php if ($logoUrl !== ''): ?><img src="<?= Security::e($logoUrl) ?>" alt=""><?php else: ?><?= Security::e(strtoupper(substr($company['company_name'] ?? 'R', 0, 1))) ?><?php endif; ?></span>
      <span><?= $brandName ?></span>
    </div>
    <div>
      <h1 style="font-size:32px;line-height:1.15;margin:0 0 12px">Self-Hosted Campaign Operations</h1>
      <p style="opacity:0.86;margin:0;max-width:420px"><?= $tagline ?></p>
    </div>
    <div style="font-size:12px;opacity:0.7">Zero-CLI Pure PHP · Encrypted Provider Vault</div>
  </section>
  <section class="auth-wrap">
    <div class="auth-card">
      <h2 style="margin:0 0 4px">Sign in</h2>
      <p class="muted" style="margin:0 0 20px;font-size:13px">Access your <?= $brandName ?> workspace.</p>
      <?php require __DIR__ . '/alerts.php'; ?>
      <form method="post" action="<?= Security::e(Router::url('/login')) ?>" class="stack" style="gap:14px">
        <?= Security::csrfField() ?>
        <div class="field"><label for="email">Email</label><input id="email" type="email" name="email" required autofocus></div>
        <div class="field"><label for="password">Password</label><input id="password" type="password" name="password" required></div>
        <button type="submit" class="btn btn-primary" style="width:100%">Sign In</button>
      </form>
    </div>
  </section>
</div>
<?php else: ?>
<div class="auth-wrap <?= ($style === 'full-bleed-gradient' || $style === 'glassmorphism') ? 'auth-gradient-bg' : '' ?>">
  <div class="auth-card <?= $style === 'glassmorphism' ? 'auth-glass' : '' ?>">
    <div class="brand" style="margin-bottom:20px">
      <span class="brand-mark"><?php if ($logoUrl !== ''): ?><img src="<?= Security::e($logoUrl) ?>" alt=""><?php else: ?><?= Security::e(strtoupper(substr($company['company_name'] ?? 'R', 0, 1))) ?><?php endif; ?></span>
      <span><?= $brandName ?></span>
    </div>
    <h2 style="margin:0 0 4px">Sign in</h2>
    <p class="muted" style="margin:0 0 20px;font-size:13px"><?= $tagline ?></p>
    <?php require __DIR__ . '/alerts.php'; ?>
    <form method="post" action="<?= Security::e(Router::url('/login')) ?>" class="stack" style="gap:14px">
      <?= Security::csrfField() ?>
      <div class="field"><label for="email">Email</label><input id="email" type="email" name="email" required autofocus></div>
      <div class="field"><label for="password">Password</label><input id="password" type="password" name="password" required></div>
      <button type="submit" class="btn btn-primary" style="width:100%">Sign In</button>
    </form>
  </div>
</div>
<?php endif; ?>
</body>
</html>
