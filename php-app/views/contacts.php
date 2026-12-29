<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
?>
<div class="page-head">
  <div>
    <h1>Contacts & Lists</h1>
    <p>Organize audiences and import CSV columns for dynamic merge tags like <code>{{Name}}</code> or <code>{{Company}}</code>.</p>
  </div>
</div>

<div class="grid grid-sidebar">
  <div class="stack">
    <div class="panel">
      <h2 style="margin:0 0 12px;font-size:14px">Create New List</h2>
      <form method="post" action="<?= Security::e(Router::url('/contact-lists')) ?>" class="stack" style="gap:10px">
        <?= Security::csrfField() ?>
        <div class="field"><label>List Name</label><input type="text" name="name" required placeholder="e.g. April Leads"></div>
        <div class="field"><label>Description</label><input type="text" name="description" placeholder="Optional note"></div>
        <button type="submit" class="btn btn-primary btn-sm">Create List</button>
      </form>
    </div>

    <div class="panel panel-flush">
      <div class="panel-head"><h2>Your Lists (<?= count($lists) ?>)</h2></div>
      <div style="display:flex;flex-direction:column">
        <?php if (empty($lists)): ?>
          <div class="muted" style="padding:14px">No lists yet.</div>
        <?php endif; ?>
        <?php foreach ($lists as $l): ?>
          <a href="<?= Security::e(Router::url('/contacts?list=' . (int) $l['id'])) ?>"
             style="padding:12px 16px;border-bottom:1px solid var(--border-hairline);display:flex;justify-content:space-between;color:<?= ($selectedList && (int) $selectedList['id'] === (int) $l['id']) ? 'var(--text-primary)' : 'var(--text-secondary)' ?>;background:<?= ($selectedList && (int) $selectedList['id'] === (int) $l['id']) ? 'var(--accent-soft)' : 'transparent' ?>">
            <span style="font-weight:500"><?= Security::e($l['name']) ?></span>
            <span class="mono muted"><?= (int) $l['contacts_count'] ?></span>
          </a>
        <?php endforeach; ?>
      </div>
    </div>
  </div>

  <div class="stack">
    <?php if (!$selectedList): ?>
      <div class="panel muted">Create or select a contact list to manage contacts and import CSV data.</div>
    <?php else: ?>
      <div class="panel">
        <div class="row-between">
          <div>
            <h2 style="margin:0;font-size:18px"><?= Security::e($selectedList['name']) ?></h2>
            <p class="muted" style="margin:4px 0 0;font-size:12.5px"><?= Security::e($selectedList['description']) ?></p>
          </div>
          <form method="post" action="<?= Security::e(Router::url('/contact-lists/' . (int) $selectedList['id'] . '/delete')) ?>" onsubmit="return confirm('Delete this entire contact list and all contacts inside it?')">
            <?= Security::csrfField() ?>
            <button type="submit" class="btn btn-danger btn-sm">Delete List</button>
          </form>
        </div>
      </div>

      <div class="grid grid-2">
        <div class="panel">
          <h3 style="margin:0 0 12px;font-size:14px">Add Single Contact</h3>
          <form method="post" action="<?= Security::e(Router::url('/contact-lists/' . (int) $selectedList['id'] . '/contacts')) ?>" class="stack" style="gap:10px">
            <?= Security::csrfField() ?>
            <div class="grid grid-2" style="gap:10px">
              <div class="field"><label>Name</label><input type="text" name="name"></div>
              <div class="field"><label>Phone</label><input type="text" name="phone" placeholder="+919820100101"></div>
              <div class="field"><label>Email</label><input type="email" name="email"></div>
              <div class="field"><label>Company</label><input type="text" name="company"></div>
            </div>
            <div class="field"><label>City</label><input type="text" name="city"></div>
            <button type="submit" class="btn btn-secondary btn-sm">Add Contact</button>
          </form>
        </div>

        <div class="panel">
          <h3 style="margin:0 0 12px;font-size:14px">Import CSV</h3>
          <form method="post" action="<?= Security::e(Router::url('/contact-lists/' . (int) $selectedList['id'] . '/import')) ?>" enctype="multipart/form-data" class="stack" style="gap:10px">
            <?= Security::csrfField() ?>
            <div class="field"><label>Upload CSV File (max 5 MB)</label><input type="file" name="csv_file" accept=".csv,text/csv"></div>
            <div class="field"><label>Or Paste CSV Text</label><textarea name="csv_text" rows="4" placeholder="Name,Phone,Email,Company,City&#10;Aarav,+919820100101,aarav@example.com,Skyline,Mumbai"></textarea></div>
            <button type="submit" class="btn btn-primary btn-sm">Import Contacts</button>
          </form>
        </div>
      </div>

      <div class="panel panel-flush">
        <div class="panel-head"><h2>Contacts (showing up to 250)</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Company</th><th>City</th><th class="text-right">Action</th></tr></thead>
            <tbody>
              <?php if (empty($contacts)): ?>
                <tr><td colspan="6" class="muted">No contacts in this list yet.</td></tr>
              <?php endif; ?>
              <?php foreach ($contacts as $c): ?>
                <tr>
                  <td><?= Security::e($c['name']) ?></td>
                  <td class="mono secondary" style="font-size:12px"><?= Security::e($c['phone']) ?></td>
                  <td class="secondary"><?= Security::e($c['email']) ?></td>
                  <td class="secondary"><?= Security::e($c['company']) ?></td>
                  <td class="secondary"><?= Security::e($c['city']) ?></td>
                  <td class="text-right">
                    <form method="post" action="<?= Security::e(Router::url('/contacts/' . (int) $c['id'] . '/delete')) ?>">
                      <?= Security::csrfField() ?>
                      <button type="submit" class="btn btn-danger btn-sm">Remove</button>
                    </form>
                  </td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      </div>
    <?php endif; ?>
  </div>
</div>
