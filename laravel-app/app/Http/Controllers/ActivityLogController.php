<?php

namespace App\Http\Controllers;

use App\Models\ActivityLog;
use App\Services\CsvExporter;
use Illuminate\Http\Request;

class ActivityLogController extends Controller
{
    private function filteredQuery(Request $request)
    {
        $query = ActivityLog::latest('created_at');
        if ($user = trim((string) $request->query('user', ''))) {
            $query->where(fn ($q) => $q->where('user_name', 'like', "%{$user}%")->orWhere('user_email', 'like', "%{$user}%"));
        }
        if (($module = (string) $request->query('module', 'all')) !== 'all') {
            $query->where('module', $module);
        }
        if (($action = (string) $request->query('action', 'all')) !== 'all') {
            $query->where('action', $action);
        }
        if ($from = $request->query('date_from')) {
            $query->whereDate('created_at', '>=', $from);
        }
        if ($to = $request->query('date_to')) {
            $query->whereDate('created_at', '<=', $to);
        }
        return $query;
    }

    public function index(Request $request)
    {
        $logs = $this->filteredQuery($request)->paginate(30)->withQueryString();
        $modules = ActivityLog::select('module')->distinct()->orderBy('module')->pluck('module');
        $actions = ActivityLog::select('action')->distinct()->orderBy('action')->pluck('action');

        return view('activity-logs.index', compact('logs', 'modules', 'actions'));
    }

    public function exportCsv(Request $request)
    {
        $rows = $this->filteredQuery($request)->take(2000)->get()->map(fn ($l) => [
            $l->id,
            $l->created_at?->toIso8601String() ?? '',
            $l->user_name,
            $l->user_email,
            $l->module,
            $l->action,
            $l->description,
            $l->ip_address,
            json_encode($l->metadata_json ?? []),
        ])->all();

        $csv = CsvExporter::toCsv(['ID', 'Timestamp', 'User', 'Email', 'Module', 'Action', 'Description', 'IP', 'Metadata'], $rows);
        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="activity-logs.csv"',
        ]);
    }
}
