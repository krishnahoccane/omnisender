<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use RelayDesk\Core\ActivityLogger;
use RelayDesk\Core\Database;
use RelayDesk\Core\MergeTags;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

final class ContactController
{
    public static function index(): void
    {
        Security::requireAuth();
        $lists = Database::fetchAll(
            'SELECT l.*, (SELECT COUNT(*) FROM contacts c WHERE c.contact_list_id = l.id) AS contacts_count
             FROM contact_lists l ORDER BY l.id DESC'
        );

        $selectedId = (int) ($_GET['list'] ?? ($lists[0]['id'] ?? 0));
        $selectedList = null;
        foreach ($lists as $l) {
            if ((int) $l['id'] === $selectedId) {
                $selectedList = $l;
                break;
            }
        }
        if (!$selectedList && !empty($lists)) {
            $selectedList = $lists[0];
            $selectedId = (int) $selectedList['id'];
        }

        $contacts = $selectedList
            ? Database::fetchAll('SELECT * FROM contacts WHERE contact_list_id = ? ORDER BY id DESC LIMIT 250', [$selectedId])
            : [];

        Router::render('contacts', [
            'lists' => $lists,
            'selectedList' => $selectedList,
            'contacts' => $contacts,
        ]);
    }

    public static function storeList(): void
    {
        Security::requireAuth();
        $name = trim((string) ($_POST['name'] ?? ''));
        $desc = trim((string) ($_POST['description'] ?? ''));
        if ($name === '') {
            Router::flash('error', 'List name is required.');
            Router::redirect('/contacts');
        }
        $now = gmdate('Y-m-d H:i:s');
        Database::query(
            'INSERT INTO contact_lists (name, description, columns_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
            [substr($name, 0, 150), substr($desc, 0, 400), json_encode(['Name', 'Phone', 'Email', 'Company', 'City']), $now, $now]
        );
        $newId = Database::lastInsertId();
        ActivityLogger::log('list_created', 'contacts', "Created contact list \"{$name}\".");
        Router::flash('success', "Created list \"{$name}\".");
        Router::redirect('/contacts?list=' . $newId);
    }

    public static function destroyList(int $id): void
    {
        Security::requireAuth();
        $list = Database::fetchOne('SELECT id, name FROM contact_lists WHERE id = ?', [$id]);
        if ($list) {
            Database::query('DELETE FROM contact_lists WHERE id = ?', [$id]);
            ActivityLogger::log('list_deleted', 'contacts', "Deleted contact list \"{$list['name']}\".");
            Router::flash('success', "Deleted list \"{$list['name']}\".");
        }
        Router::redirect('/contacts');
    }

    public static function storeContact(int $listId): void
    {
        Security::requireAuth();
        $list = Database::fetchOne('SELECT id, name FROM contact_lists WHERE id = ?', [$listId]);
        if (!$list) {
            Router::flash('error', 'Contact list not found.');
            Router::redirect('/contacts');
        }
        $name = trim((string) ($_POST['name'] ?? ''));
        $phone = trim((string) ($_POST['phone'] ?? ''));
        $email = trim((string) ($_POST['email'] ?? ''));
        $company = trim((string) ($_POST['company'] ?? ''));
        $city = trim((string) ($_POST['city'] ?? ''));
        if ($phone === '' && $email === '') {
            Router::flash('error', 'Provide at least a phone number or email address.');
            Router::redirect('/contacts?list=' . $listId);
        }
        Database::query(
            'INSERT INTO contacts (contact_list_id, name, phone, email, company, city, custom_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [$listId, substr($name, 0, 150), substr($phone, 0, 64), substr($email, 0, 190), substr($company, 0, 150), substr($city, 0, 120), '{}', gmdate('Y-m-d H:i:s')]
        );
        ActivityLogger::log('contact_added', 'contacts', "Added contact \"{$name}\" to {$list['name']}.");
        Router::flash('success', 'Contact added.');
        Router::redirect('/contacts?list=' . $listId);
    }

    public static function importCsv(int $listId): void
    {
        Security::requireAuth();
        $list = Database::fetchOne('SELECT * FROM contact_lists WHERE id = ?', [$listId]);
        if (!$list) {
            Router::flash('error', 'Contact list not found.');
            Router::redirect('/contacts');
        }

        $csvText = '';
        if (!empty($_FILES['csv_file']['tmp_name']) && is_uploaded_file($_FILES['csv_file']['tmp_name'])) {
            if ((int) ($_FILES['csv_file']['size'] ?? 0) > 5 * 1024 * 1024) {
                Router::flash('error', 'CSV file must be 5 MB or smaller.');
                Router::redirect('/contacts?list=' . $listId);
            }
            $csvText = (string) file_get_contents($_FILES['csv_file']['tmp_name']);
        } else {
            $csvText = (string) ($_POST['csv_text'] ?? '');
        }

        $parsed = MergeTags::parseCsvText($csvText);
        if (empty($parsed['rows'])) {
            Router::flash('error', 'No valid CSV rows found. Include a header row plus at least one data row.');
            Router::redirect('/contacts?list=' . $listId);
        }

        $stdMap = ['name', 'phone', 'email', 'company', 'city'];
        $existingCols = json_decode((string) $list['columns_json'], true) ?: [];
        $mergedCols = array_values(array_unique(array_merge($existingCols, $parsed['headers'])));
        $now = gmdate('Y-m-d H:i:s');
        $imported = 0;

        foreach (array_slice($parsed['rows'], 0, 2000) as $row) {
            $lower = [];
            $custom = [];
            foreach ($row as $k => $v) {
                $lk = strtolower(trim($k));
                if (in_array($lk, $stdMap, true)) {
                    $lower[$lk] = $v;
                } else {
                    $custom[$k] = $v;
                }
            }
            if (($lower['phone'] ?? '') === '' && ($lower['email'] ?? '') === '' && ($lower['name'] ?? '') === '') {
                continue;
            }
            Database::query(
                'INSERT INTO contacts (contact_list_id, name, phone, email, company, city, custom_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [
                    $listId,
                    substr((string) ($lower['name'] ?? ''), 0, 150),
                    substr((string) ($lower['phone'] ?? ''), 0, 64),
                    substr((string) ($lower['email'] ?? ''), 0, 190),
                    substr((string) ($lower['company'] ?? ''), 0, 150),
                    substr((string) ($lower['city'] ?? ''), 0, 120),
                    json_encode($custom, JSON_UNESCAPED_UNICODE),
                    $now,
                ]
            );
            $imported++;
        }

        Database::query('UPDATE contact_lists SET columns_json = ?, updated_at = ? WHERE id = ?', [json_encode($mergedCols), $now, $listId]);
        ActivityLogger::log('contacts_imported', 'contacts', "Imported {$imported} contacts into \"{$list['name']}\".");
        Router::flash('success', "Imported {$imported} contacts into \"{$list['name']}\".");
        Router::redirect('/contacts?list=' . $listId);
    }

    public static function destroyContact(int $id): void
    {
        Security::requireAuth();
        $contact = Database::fetchOne('SELECT id, contact_list_id FROM contacts WHERE id = ?', [$id]);
        if ($contact) {
            Database::query('DELETE FROM contacts WHERE id = ?', [$id]);
            Router::flash('success', 'Contact removed.');
            Router::redirect('/contacts?list=' . (int) $contact['contact_list_id']);
        }
        Router::redirect('/contacts');
    }
}
