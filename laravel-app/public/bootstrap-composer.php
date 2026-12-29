<?php
declare(strict_types=1);

/**
 * RelayDesk — Step 0 Zero-CLI Laravel Composer Bootstrap
 *
 * Only loaded by public/index.php when vendor/autoload.php does NOT exist
 * and the app has NOT been installed yet. Runs Composer IN-PROCESS via Phar
 * (no exec()/shell_exec() needed), verifies TLS strictly, protects POST actions
 * with a CSRF token, and permanently disables itself once vendor/autoload.php exists.
 */

$basePath = dirname(__DIR__);
$vendorAutoload = $basePath . '/vendor/autoload.php';
$installedLock = $basePath . '/storage/installed';

if (file_exists($vendorAutoload) || file_exists($installedLock)) {
    header('Location: /install', true, 302);
    exit;
}

$storageDir = $basePath . '/storage';
if (!is_dir($storageDir)) {
    @mkdir($storageDir, 0775, true);
}

$isHttps = (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
    || (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443)
    || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';

if (session_status() !== PHP_SESSION_ACTIVE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('relaydesk_step0');
    session_set_cookie_params([
        'lifetime' => 3600,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

if (empty($_SESSION['_step0_csrf']) || !is_string($_SESSION['_step0_csrf'])) {
    $_SESSION['_step0_csrf'] = bin2hex(random_bytes(32));
}
$csrf = $_SESSION['_step0_csrf'];

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

function step0_escape(string $val): string
{
    return htmlspecialchars($val, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function step0_download(string $url, string $destPath): void
{
    $ch = curl_init($url);
    if ($ch === false) {
        throw new RuntimeException('Unable to initialize cURL.');
    }
    $fp = @fopen($destPath, 'wb');
    if ($fp === false) {
        curl_close($ch);
        throw new RuntimeException('Unable to write temporary file: ' . basename($destPath));
    }
    curl_setopt_array($ch, [
        CURLOPT_FILE => $fp,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 3,
        CURLOPT_TIMEOUT => 120,
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_USERAGENT => 'RelayDesk-Step0-Bootstrap/1.0',
    ]);
    $ok = curl_exec($ch);
    $http = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    fclose($fp);

    if (!$ok || $http < 200 || $http >= 300) {
        @unlink($destPath);
        throw new RuntimeException("Download failed (HTTP {$http}): " . ($err !== '' ? $err : 'Unexpected response'));
    }
}

function step0_parse_memory_mb(string $limit): int
{
    $raw = trim($limit);
    if ($raw === '-1') {
        return 99999;
    }
    $num = (int) $raw;
    $unit = strtolower(substr($raw, -1));
    return match ($unit) {
        'g' => $num * 1024,
        'm' => $num,
        'k' => (int) round($num / 1024),
        default => (int) round($num / (1024 * 1024)),
    };
}

$logOutput = '';
$errorMsg = '';
$successMsg = '';

if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) === 'POST') {
    $sentCsrf = (string) ($_POST['_csrf'] ?? '');
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    $originOk = true;
    if ($origin !== '') {
        $oHost = (string) (parse_url($origin, PHP_URL_HOST) ?? '');
        $rHost = (string) explode(':', (string) ($_SERVER['HTTP_HOST'] ?? ''))[0];
        $originOk = $oHost !== '' && $rHost !== '' && strcasecmp($oHost, $rHost) === 0;
    }

    if (!$originOk || $sentCsrf === '' || !hash_equals($csrf, $sentCsrf)) {
        http_response_code(419);
        $errorMsg = 'Invalid or expired security token. Refresh the page and try again.';
    } else {
        $action = (string) ($_POST['action'] ?? '');

        if ($action === 'run_composer') {
            $pharPath = $storageDir . '/composer.phar';
            $composerHome = $storageDir . '/.composer';
            try {
                if (!extension_loaded('phar')) {
                    throw new RuntimeException('PHP Phar extension is disabled on this server. Use the vendor.zip upload option below.');
                }
                if (!extension_loaded('curl')) {
                    throw new RuntimeException('PHP cURL extension is required to download Composer packages.');
                }
                if (!extension_loaded('zip')) {
                    throw new RuntimeException('PHP Zip extension is recommended so Composer can unpack packages quickly.');
                }
                if (!is_writable($basePath)) {
                    throw new RuntimeException('Project root folder is not writable by PHP. Set permissions on public_html/ to 755/775.');
                }
                if (!is_file($basePath . '/composer.json')) {
                    throw new RuntimeException('composer.json was not found in ' . $basePath);
                }

                @set_time_limit(300);
                @ini_set('max_execution_time', '300');
                @ini_set('memory_limit', '1024M');

                if (!is_dir($composerHome)) {
                    @mkdir($composerHome, 0775, true);
                }

                // Download official Composer PHAR over HTTPS (strict TLS).
                if (!is_file($pharPath) || filesize($pharPath) < 100000) {
                    step0_download('https://getcomposer.org/download/latest-stable/composer.phar', $pharPath);
                }

                $head = (string) file_get_contents($pharPath, false, null, 0, 64);
                if (!str_contains($head, '<?php') && !str_starts_with($head, '#!')) {
                    @unlink($pharPath);
                    throw new RuntimeException('Downloaded composer.phar failed validation.');
                }

                putenv('COMPOSER_HOME=' . $composerHome);
                putenv('COMPOSER_DISABLE_XDEBUG_WARN=1');
                putenv('COMPOSER_NO_INTERACTION=1');
                chdir($basePath);

                // Load Composer IN-PROCESS (no exec/shell_exec/proc_open needed).
                require_once 'phar://' . $pharPath . '/vendor/autoload.php';

                if (!class_exists(\Composer\Console\Application::class)) {
                    throw new RuntimeException('Composer\Console\Application could not be loaded from composer.phar.');
                }

                $input = new \Symfony\Component\Console\Input\ArrayInput([
                    'command' => 'install',
                    '--no-dev' => true,
                    '--no-interaction' => true,
                    '--prefer-dist' => true,
                    '--optimize-autoloader' => true,
                    '--no-progress' => true,
                    '--no-scripts' => true,
                ]);
                $output = new \Symfony\Component\Console\Output\BufferedOutput();
                $app = new \Composer\Console\Application();
                $app->setAutoExit(false);
                $exitCode = $app->run($input, $output);
                $logOutput = $output->fetch();

                if ($exitCode !== 0 || !file_exists($vendorAutoload)) {
                    throw new RuntimeException("Composer exited with code {$exitCode}. Review the log below.");
                }

                // Remove temporary composer.phar so it cannot remain on disk.
                @unlink($pharPath);
                $successMsg = 'Laravel dependencies installed into vendor/! Step 0 is complete and permanently locked.';
            } catch (Throwable $e) {
                $errorMsg = $e->getMessage();
            }
        } elseif ($action === 'upload_vendor_zip') {
            try {
                if (!class_exists('ZipArchive')) {
                    throw new RuntimeException('PHP ZipArchive extension is not enabled.');
                }
                if (empty($_FILES['vendor_zip']['tmp_name']) || !is_uploaded_file($_FILES['vendor_zip']['tmp_name'])) {
                    throw new RuntimeException('Please choose a vendor.zip file to upload.');
                }
                $origName = (string) ($_FILES['vendor_zip']['name'] ?? '');
                if (strtolower(pathinfo($origName, PATHINFO_EXTENSION)) !== 'zip') {
                    throw new RuntimeException('Only .zip archives are accepted.');
                }

                @set_time_limit(300);
                @ini_set('memory_limit', '512M');

                $zip = new ZipArchive();
                if ($zip->open($_FILES['vendor_zip']['tmp_name']) !== true) {
                    throw new RuntimeException('Unable to open uploaded ZIP archive.');
                }

                $hasRootVendorPrefix = false;
                for ($i = 0; $i < $zip->numFiles; $i++) {
                    $entry = str_replace('\\', '/', (string) $zip->getNameIndex($i));
                    if ($entry === '' || str_starts_with($entry, '/') || preg_match('/^[A-Za-z]:/', $entry) === 1 || preg_match('#(^|/)\.\.(/|$)#', $entry) === 1) {
                        $zip->close();
                        throw new RuntimeException('Archive rejected: unsafe entry path detected.');
                    }
                    $stat = $zip->statIndex($i);
                    $extAttr = (int) ($stat['external_attributes'] ?? 0);
                    if ((($extAttr >> 16) & 0170000) === 0120000) {
                        $zip->close();
                        throw new RuntimeException('Archive rejected: symbolic links are not allowed.');
                    }
                    if (str_starts_with($entry, 'vendor/')) {
                        $hasRootVendorPrefix = true;
                    }
                }

                $extractTarget = $hasRootVendorPrefix ? $basePath : ($basePath . '/vendor');
                if (!is_dir($extractTarget)) {
                    @mkdir($extractTarget, 0755, true);
                }
                if (!$zip->extractTo($extractTarget)) {
                    $zip->close();
                    throw new RuntimeException('Failed to extract archive into ' . $extractTarget);
                }
                $zip->close();

                if (!file_exists($vendorAutoload)) {
                    throw new RuntimeException('Archive extracted, but vendor/autoload.php was still not found.');
                }

                $successMsg = 'vendor.zip extracted successfully! Continue to Step 1 (/install).';
            } catch (Throwable $e) {
                $errorMsg = $e->getMessage();
            }
        }
    }
}

$memLimit = (string) ini_get('memory_limit');
$memMb = step0_parse_memory_mb($memLimit);
$maxExec = (string) ini_get('max_execution_time');
$checks = [
    ['PHP Version >= 8.3', 'Detected ' . PHP_VERSION, version_compare(PHP_VERSION, '8.3.0', '>=')],
    ['Extension: phar', extension_loaded('phar') ? 'Loaded' : 'Missing', extension_loaded('phar')],
    ['Extension: curl', extension_loaded('curl') ? 'Loaded' : 'Missing', extension_loaded('curl')],
    ['Extension: zip', extension_loaded('zip') ? 'Loaded' : 'Missing', extension_loaded('zip')],
    ['Extension: openssl', extension_loaded('openssl') ? 'Loaded' : 'Missing', extension_loaded('openssl')],
    ['Memory Limit (512M+ advised)', $memLimit, $memMb >= 512],
    ['Max Execution Time', ($maxExec === '0' ? 'Unlimited' : $maxExec . 's'), true],
    ['Writable Project Root', $basePath, is_writable($basePath)],
    ['Writable storage/', $storageDir, is_dir($storageDir) && is_writable($storageDir)],
];
$vendorReady = file_exists($vendorAutoload);
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>RelayDesk Laravel — Step 0 Zero-CLI Composer Setup</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0f17; color: #f1f5f9; font-size: 14px; line-height: 1.5; padding: 36px 18px; }
    .wrap { max-width: 780px; margin: 0 auto; }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; margin-bottom: 20px; }
    .mark { width: 34px; height: 34px; border-radius: 9px; background: #6366f1; color: #fff; display: inline-flex; align-items: center; justify-content: center; }
    .card { background: #111827; border: 1px solid #1f2a40; border-radius: 12px; padding: 22px; margin-bottom: 18px; }
    h1 { margin: 0 0 6px; font-size: 21px; }
    h2 { margin: 0 0 8px; font-size: 15px; }
    p { margin: 0 0 12px; color: #94a3b8; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
    th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #1f2a40; }
    th { color: #64748b; font-weight: 500; font-size: 12px; }
    tr:last-child td { border-bottom: 0; }
    .ok { color: #22c55e; font-weight: 600; }
    .err { color: #ef4444; font-weight: 600; }
    .warn { color: #f59e0b; font-weight: 600; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    .alert { padding: 12px 14px; border-radius: 8px; border: 1px solid; margin-bottom: 16px; font-size: 13px; }
    .alert-ok { background: rgba(34, 197, 94, .1); border-color: rgba(34, 197, 94, .35); color: #22c55e; }
    .alert-err { background: rgba(239, 68, 68, .1); border-color: rgba(239, 68, 68, .35); color: #ef4444; }
    .btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 8px; border: 1px solid transparent; font-size: 13.5px; font-weight: 600; cursor: pointer; text-decoration: none; }
    .btn-primary { background: #6366f1; color: #fff; }
    .btn-primary:hover { background: #818cf8; }
    .btn-secondary { background: #172033; color: #f1f5f9; border-color: #1f2a40; }
    pre { background: #090d14; border: 1px solid #1f2a40; border-radius: 8px; padding: 12px; overflow-x: auto; font-size: 12px; color: #cbd5e1; white-space: pre-wrap; max-height: 280px; }
    input[type="file"] { background: #172033; border: 1px solid #1f2a40; color: #f1f5f9; border-radius: 8px; padding: 8px; width: 100%; margin-bottom: 10px; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  </style>
</head>
<body>
<div class="wrap">
  <div class="brand"><span class="mark">R</span><span>RelayDesk Laravel · Step 0 (Zero-CLI Bootstrap)</span></div>

  <?php if ($successMsg !== ''): ?>
    <div class="alert alert-ok"><?= step0_escape($successMsg) ?></div>
  <?php endif; ?>
  <?php if ($errorMsg !== ''): ?>
    <div class="alert alert-err"><?= step0_escape($errorMsg) ?></div>
  <?php endif; ?>

  <?php if ($vendorReady): ?>
    <div class="card">
      <h1>Ready for Laravel Installer</h1>
      <p><span class="mono">vendor/autoload.php</span> is now installed, and Step 0 has locked itself permanently.</p>
      <a class="btn btn-primary" href="/install">Continue to Step 1 (/install) →</a>
    </div>
  <?php else: ?>
    <div class="card">
      <h1>Install Laravel Vendor Without CLI</h1>
      <p>Your server does not have <span class="mono">vendor/autoload.php</span> yet. You can try running Composer directly inside PHP right here (no SSH or terminal required). On shared hosting with strict RAM or timeout limits, this may time out — if it does, use the <span class="mono">vendor.zip</span> upload option below or upload the zero-dependency <span class="mono">/php-app/</span> edition instead.</p>

      <table>
        <thead><tr><th>Check</th><th>Current Value</th><th style="text-align:right">Status</th></tr></thead>
        <tbody>
          <?php foreach ($checks as [$lbl, $val, $pass]): ?>
            <tr>
              <td><?= step0_escape($lbl) ?></td>
              <td class="mono" style="color:#94a3b8"><?= step0_escape($val) ?></td>
              <td style="text-align:right" class="<?= $pass ? 'ok' : (str_contains($lbl, 'advised') ? 'warn' : 'err') ?>"><?= $pass ? 'OK' : (str_contains($lbl, 'advised') ? 'Low' : 'Missing') ?></td>
            </tr>
          <?php endforeach; ?>
        </tbody>
      </table>
    </div>

    <div class="card">
      <h2>Option A — Run Composer Install in Backend (In-Process PHP)</h2>
      <p>Downloads official <span class="mono">composer.phar</span> over HTTPS, runs <span class="mono">composer install --no-dev --prefer-dist --optimize-autoloader</span> inside PHP (no shell commands), then deletes <span class="mono">composer.phar</span> automatically. This can take 1–3 minutes.</p>
      <form method="post" onsubmit="this.querySelector('button').disabled=true;this.querySelector('button').textContent='Running Composer... please wait (1-3 min)';">
        <input type="hidden" name="_csrf" value="<?= step0_escape($csrf) ?>">
        <input type="hidden" name="action" value="run_composer">
        <button type="submit" class="btn btn-primary">Download &amp; Install Vendor via PHP →</button>
      </form>
    </div>

    <div class="card">
      <h2>Option B — Upload Pre-Built <span class="mono">vendor.zip</span></h2>
      <p>If your host cuts off Option A due to memory or timeout limits, upload a <span class="mono">vendor.zip</span> archive here and PHP will safely extract it into <span class="mono">vendor/</span>.</p>
      <form method="post" enctype="multipart/form-data">
        <input type="hidden" name="_csrf" value="<?= step0_escape($csrf) ?>">
        <input type="hidden" name="action" value="upload_vendor_zip">
        <input type="file" name="vendor_zip" accept=".zip" required>
        <button type="submit" class="btn btn-secondary">Upload &amp; Extract vendor.zip</button>
      </form>
    </div>
  <?php endif; ?>

  <?php if ($logOutput !== ''): ?>
    <div class="card">
      <h2>Composer Output Log</h2>
      <pre><?= step0_escape($logOutput) ?></pre>
    </div>
  <?php endif; ?>
</div>
</body>
</html>
