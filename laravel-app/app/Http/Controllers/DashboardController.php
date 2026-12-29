<?php

namespace App\Http\Controllers;

use App\Models\ActivityLog;
use App\Models\Campaign;
use App\Models\CampaignRecipient;
use App\Models\Contact;
use App\Models\ContactList;
use App\Models\EmailProvider;
use App\Models\WhatsAppProvider;

class DashboardController extends Controller
{
    public function index()
    {
        $stats = [
            'campaigns' => Campaign::count(),
            'active_campaigns' => Campaign::whereIn('status', ['running', 'scheduled'])->count(),
            'contacts' => Contact::count(),
            'lists' => ContactList::count(),
            'sent' => CampaignRecipient::where('status', 'sent')->count(),
            'failed' => CampaignRecipient::where('status', 'failed')->count(),
            'queued' => CampaignRecipient::whereIn('status', ['queued', 'processing', 'retrying'])->count(),
        ];

        $activeEmail = EmailProvider::where('is_active', true)->first();
        $activeWa = WhatsAppProvider::where('is_active', true)->first();
        $recentCampaigns = Campaign::withCount([
            'recipients as total_count',
            'recipients as sent_count' => fn ($q) => $q->where('status', 'sent'),
            'recipients as failed_count' => fn ($q) => $q->where('status', 'failed'),
        ])->latest()->take(6)->get();
        $recentLogs = ActivityLog::latest('created_at')->take(8)->get();

        return view('dashboard.index', compact('stats', 'activeEmail', 'activeWa', 'recentCampaigns', 'recentLogs'));
    }
}
