<?php
declare(strict_types=1);
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
?>
<div class="page-head">
  <div>
    <h1>Create Campaign</h1>
    <p>Compose a bulk Email or Webglit WhatsApp campaign with merge tags like <code>{{Name}}</code>, <code>{{Company}}</code>, and <code>{{City}}</code>.</p>
  </div>
  <a class="btn btn-secondary" href="<?= Security::e(Router::url('/campaigns')) ?>">← Back</a>
</div>

<form method="post" action="<?= Security::e(Router::url('/campaigns')) ?>" enctype="multipart/form-data" class="panel stack">
  <?= Security::csrfField() ?>
  <div class="grid grid-2">
    <div class="field"><label>Campaign Name</label><input type="text" name="name" required placeholder="e.g. Summer Interior Offer"></div>
    <div class="field"><label>Channel</label>
      <select name="channel">
        <option value="email">Email (<?= Security::e($activeEmail['name'] ?? 'SMTP') ?> · <?= Security::e($activeEmail['delivery_mode'] ?? 'sandbox') ?>)</option>
        <option value="whatsapp">WhatsApp (<?= Security::e($activeWa['name'] ?? 'Webglit') ?> · <?= Security::e($activeWa['delivery_mode'] ?? 'sandbox') ?>)</option>
      </select>
    </div>
    <div class="field"><label>Target Contact List</label>
      <select name="contact_list_id" required>
        <?php if (empty($lists)): ?>
          <option value="">No contact lists available — create one first</option>
        <?php endif; ?>
        <?php foreach ($lists as $l): ?>
          <option value="<?= (int) $l['id'] ?>"><?= Security::e($l['name']) ?> (<?= (int) $l['contacts_count'] ?> contacts)</option>
        <?php endforeach; ?>
      </select>
    </div>
    <div class="field"><label>Batch Size (recipients per cycle, 1–20)</label><input type="number" name="batch_size" min="1" max="20" value="5"></div>
  </div>

  <div class="field"><label>Email Subject (required for Email campaigns)</label><input type="text" name="subject" placeholder="Hello {{Name}}, exclusive update for {{Company}}"></div>

  <div class="field">
    <label>Message Body (HTML allowed for Email; plain text for WhatsApp)</label>
    <textarea name="body" rows="8" required placeholder="Hi {{Name}},&#10;&#10;We have a special update for {{Company}} in {{City}}."></textarea>
  </div>

  <div class="grid grid-2">
    <div class="field"><label>Attachment Upload (optional, max 10 MB)</label><input type="file" name="attachment"></div>
    <div class="field"><label>Or External Public Media URL (WhatsApp file)</label><input type="url" name="file_url" placeholder="https://example.com/brochure.pdf"></div>
  </div>

  <div class="grid grid-2">
    <div class="field"><label>Launch Mode</label>
      <select name="launch_mode">
        <option value="start_now">Start Immediately (Live Batch Sending)</option>
        <option value="draft">Save as Draft</option>
        <option value="schedule">Schedule for Later</option>
      </select>
    </div>
    <div class="field"><label>Scheduled Time (if scheduling)</label><input type="datetime-local" name="scheduled_at"></div>
  </div>

  <div class="row-between">
    <span class="muted" style="font-size:12px">Available standard tags: <code>{{Name}}</code> <code>{{Phone}}</code> <code>{{Email}}</code> <code>{{Company}}</code> <code>{{City}}</code> + custom CSV columns.</span>
    <button type="submit" class="btn btn-primary">Create Campaign</button>
  </div>
</form>
