<?php
declare(strict_types=1);
use RelayDesk\Core\Security;
?>
<?php if (!empty($flashSuccess)): ?>
  <div class="alert alert-ok"><?= Security::e($flashSuccess) ?></div>
<?php endif; ?>
<?php if (!empty($flashError)): ?>
  <div class="alert alert-err"><?= Security::e($flashError) ?></div>
<?php endif; ?>
