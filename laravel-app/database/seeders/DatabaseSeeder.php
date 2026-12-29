<?php

namespace Database\Seeders;

use App\Models\Contact;
use App\Models\ContactList;
use App\Models\EmailProvider;
use App\Models\Setting;
use App\Models\WhatsAppProvider;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Crypt;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        Setting::updateOrCreate(
            ['key' => 'company'],
            ['value' => [
                'company_name' => 'RelayDesk',
                'logo_url' => '',
                'tagline' => 'Bulk WhatsApp & Email Campaign Platform',
                'support_email' => '',
                'website_url' => '',
                'timezone' => 'UTC',
            ]]
        );

        Setting::updateOrCreate(
            ['key' => 'appearance'],
            ['value' => [
                'theme' => 'midnight-dark',
                'login_style' => 'split-screen',
                'nav_style' => 'left-collapsible',
            ]]
        );

        if (WhatsAppProvider::count() === 0) {
            WhatsAppProvider::create([
                'name' => 'Webglit WhatsApp API',
                'endpoint_url' => 'https://api.webglit.com/api/create-message',
                'app_key_enc' => null,
                'auth_key_enc' => null,
                'delivery_mode' => 'sandbox',
                'is_active' => true,
            ]);
        }

        $emailProviders = [
            [
                'slug' => 'smtp',
                'name' => 'SMTP (Custom / Generic)',
                'description' => 'Connect any standard SMTP server with TLS, SSL, or plain auth.',
                'is_active' => true,
                'from_address' => 'campaigns@example.com',
                'from_name' => 'Campaign Desk',
                'config' => ['host' => '', 'port' => '587', 'encryption' => 'tls', 'username' => '', 'password' => ''],
            ],
            [
                'slug' => 'microsoft_graph',
                'name' => 'Microsoft Outlook / Office 365',
                'description' => 'Microsoft Graph API with OAuth2 client credentials and inline CID images.',
                'is_active' => false,
                'from_address' => '',
                'from_name' => '',
                'config' => ['tenant_id' => '', 'client_id' => '', 'client_secret' => '', 'sender_email' => ''],
            ],
            [
                'slug' => 'mailgun',
                'name' => 'Mailgun',
                'description' => 'High-volume transactional and marketing API with US / EU regions.',
                'is_active' => false,
                'from_address' => '',
                'from_name' => '',
                'config' => ['domain' => '', 'api_key' => '', 'region' => 'us'],
            ],
            [
                'slug' => 'amazon_ses',
                'name' => 'Amazon SES',
                'description' => 'AWS Simple Email Service v2 via official AWS SDK SigV4 signing.',
                'is_active' => false,
                'from_address' => '',
                'from_name' => '',
                'config' => ['key' => '', 'secret' => '', 'region' => 'us-east-1'],
            ],
            [
                'slug' => 'postmark',
                'name' => 'Postmark',
                'description' => 'Fast deliverability-focused email API via Server Token.',
                'is_active' => false,
                'from_address' => '',
                'from_name' => '',
                'config' => ['server_token' => ''],
            ],
            [
                'slug' => 'brevo',
                'name' => 'Brevo (Sendinblue)',
                'description' => 'Send transactional and bulk campaigns through Brevo SMTP API v3.',
                'is_active' => false,
                'from_address' => '',
                'from_name' => '',
                'config' => ['api_key' => ''],
            ],
            [
                'slug' => 'resend',
                'name' => 'Resend',
                'description' => 'Modern developer-first email delivery API.',
                'is_active' => false,
                'from_address' => '',
                'from_name' => '',
                'config' => ['api_key' => ''],
            ],
            [
                'slug' => 'sendgrid',
                'name' => 'SendGrid',
                'description' => 'Twilio SendGrid v3 Mail Send API for bulk email campaigns.',
                'is_active' => false,
                'from_address' => '',
                'from_name' => '',
                'config' => ['api_key' => ''],
            ],
        ];

        foreach ($emailProviders as $p) {
            EmailProvider::firstOrCreate(
                ['slug' => $p['slug']],
                [
                    'name' => $p['name'],
                    'description' => $p['description'],
                    'from_address' => $p['from_address'],
                    'from_name' => $p['from_name'],
                    'delivery_mode' => 'sandbox',
                    'is_active' => $p['is_active'],
                    'config_enc' => Crypt::encryptString(json_encode($p['config'])),
                ]
            );
        }

        if (ContactList::count() === 0) {
            $list = ContactList::create([
                'name' => 'Q1 Customer Outreach',
                'description' => 'Sample contact list ready for WhatsApp & Email merge-tag previews.',
                'columns' => ['Name', 'Phone', 'Email', 'Company', 'City', 'Plan'],
            ]);

            $samples = [
                ['Aarav Sharma', '+919820100101', 'aarav@example.com', 'Skyline Interiors', 'Mumbai', 'Enterprise'],
                ['Meera Nair', '+919820100102', 'meera@example.com', 'Studio Form', 'Bengaluru', 'Growth'],
                ['Rohan Kulkarni', '+919820100103', 'rohan@example.com', 'Crafted Spaces', 'Pune', 'Starter'],
                ['Priya Iyer', '+919820100104', 'priya@example.com', 'Urban Habitat', 'Chennai', 'Enterprise'],
                ['Vikram Desai', '+919820100105', 'vikram@example.com', 'Loom & Stone', 'Ahmedabad', 'Growth'],
            ];

            foreach ($samples as [$name, $phone, $email, $company, $city, $plan]) {
                Contact::create([
                    'contact_list_id' => $list->id,
                    'name' => $name,
                    'phone' => $phone,
                    'email' => $email,
                    'company' => $company,
                    'city' => $city,
                    'custom_fields' => ['Plan' => $plan],
                ]);
            }
        }
    }
}
