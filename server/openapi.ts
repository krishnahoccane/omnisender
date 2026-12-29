export function buildOpenApiSpec(options: { companyName?: string; serverUrl?: string } = {}) {
  const companyName = options.companyName?.trim() || 'RelayDesk';
  const servers = options.serverUrl
    ? [{ url: options.serverUrl, description: 'Current server' }]
    : [{ url: '/', description: 'Current host' }];

  const bearer = [{ bearerAuth: [] }];

  const idParam = (description = 'Numeric resource ID') => ({
    name: 'id',
    in: 'path',
    required: true,
    description,
    schema: { type: 'integer', minimum: 1 },
  });

  const errorResponse = (description: string) => ({
    description,
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  });

  const jsonBody = (schema: Record<string, unknown>, example?: Record<string, unknown>) => ({
    required: true,
    content: {
      'application/json': {
        schema,
        ...(example ? { example } : {}),
      },
    },
  });

  return {
    openapi: '3.0.3',
    info: {
      title: `${companyName} API`,
      version: '1.0.0',
      description:
        'Production REST API for bulk WhatsApp (Webglit multipart) and Email (8-provider single-active routing) campaigns, 6-step zero-CLI installation, contact lists & CSV imports, queue-based line-by-line tracking, team RBAC, activity audit logs, and Laravel 11+ blueprint export.\n\n**Authentication:** Call `POST /api/auth/login` to obtain a Bearer session token, then click **Authorize** and paste the token.',
    },
    servers,
    tags: [
      { name: 'System', description: 'Health check, bootstrap status, and server diagnostics' },
      { name: 'Installer', description: '6-step zero-CLI web installer (locked once installation completes)' },
      { name: 'Auth', description: 'Session sign-in, sign-out, and current user profile' },
      { name: 'Dashboard', description: 'Aggregated KPIs, active providers, recent campaigns & activity' },
      { name: 'Users', description: 'Team & Super Admin RBAC management' },
      { name: 'Uploads', description: 'Campaign attachment uploads, branding logo, and safe file serving' },
      { name: 'Settings & Providers', description: 'Appearance/branding, Webglit WhatsApp API, and 8 Email providers' },
      { name: 'Contacts', description: 'Contact lists, manual contact CRUD, and CSV bulk import' },
      { name: 'Campaigns', description: 'Campaign creation, lifecycle controls, queue tracker, CSV export & resend' },
      { name: 'Activity Logs', description: 'Immutable audit log filtering and CSV export' },
      { name: 'Laravel Blueprint', description: 'Browse and download the Laravel 11+ (PHP 8.2+) blueprint ZIP' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'opaque-token',
          description: 'Session token returned by `POST /api/auth/login` (stored SHA-256 hashed in SQLite).',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: { type: 'string', example: 'Authentication required.' },
          },
          required: ['error'],
        },
        OkResponse: {
          type: 'object',
          properties: {
            ok: { type: 'boolean', example: true },
          },
          required: ['ok'],
        },
        CompanySettings: {
          type: 'object',
          properties: {
            companyName: { type: 'string', example: 'RelayDesk' },
            logoUrl: { type: 'string', example: '/uploads/logo-a1b2c3.png' },
            tagline: { type: 'string', example: 'Bulk WhatsApp & Email Campaign Platform' },
            supportEmail: { type: 'string', example: 'support@example.com' },
            websiteUrl: { type: 'string', example: 'https://example.com' },
            timezone: { type: 'string', example: 'UTC' },
          },
        },
        AppearanceSettings: {
          type: 'object',
          properties: {
            theme: {
              type: 'string',
              enum: ['midnight-dark', 'royal-indigo', 'emerald-slate', 'classic-light'],
            },
            loginStyle: {
              type: 'string',
              enum: ['split-screen', 'glassmorphism', 'minimal-clean', 'full-bleed-gradient'],
            },
            navStyle: {
              type: 'string',
              enum: ['left-collapsible', 'top-horizontal', 'compact-rail'],
            },
          },
        },
        AppearanceUpdateRequest: {
          allOf: [
            { $ref: '#/components/schemas/CompanySettings' },
            { $ref: '#/components/schemas/AppearanceSettings' },
          ],
          required: ['companyName', 'theme', 'loginStyle', 'navStyle'],
        },
        PublicUser: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Alex Rivera' },
            email: { type: 'string', format: 'email', example: 'admin@example.com' },
            role: { type: 'string', enum: ['super_admin', 'staff'] },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        SystemConfigPublic: {
          type: 'object',
          properties: {
            dbDriver: { type: 'string', enum: ['sqlite', 'mysql'] },
            dbHost: { type: 'string' },
            dbPort: { type: 'string' },
            dbName: { type: 'string' },
            dbUsername: { type: 'string' },
            queueDriver: { type: 'string', enum: ['database', 'redis'] },
            cacheDriver: { type: 'string', enum: ['database', 'redis'] },
            redisHost: { type: 'string' },
            redisPort: { type: 'string' },
            redisDb: { type: 'string' },
            appKeyConfigured: { type: 'boolean' },
            encryptionKeyConfigured: { type: 'boolean' },
            envBootstrapped: { type: 'boolean' },
          },
        },
        QueueStats: {
          type: 'object',
          properties: {
            queued: { type: 'integer' },
            processing: { type: 'integer' },
            retrying: { type: 'integer' },
            sent: { type: 'integer' },
            failed: { type: 'integer' },
          },
        },
        SystemHealth: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['ok', 'degraded'] },
            nodeVersion: { type: 'string', example: 'v22.24.0' },
            databaseEngine: { type: 'string', example: 'SQLite (WAL)' },
            schemaVersion: { type: 'integer', example: 1 },
            encryptionKeyConfigured: { type: 'boolean' },
            uptimeSeconds: { type: 'integer' },
            memoryMb: {
              type: 'object',
              properties: {
                rss: { type: 'number', example: 82.4 },
                heapUsed: { type: 'number', example: 34.1 },
              },
            },
            activeSessions: { type: 'integer' },
            queueStats: { $ref: '#/components/schemas/QueueStats' },
          },
        },
        WhatsAppProvider: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Webglit WhatsApp API' },
            endpointUrl: { type: 'string', example: 'https://api.webglit.com/api/create-message' },
            deliveryMode: { type: 'string', enum: ['sandbox', 'live'] },
            isActive: { type: 'boolean' },
            appKeyMasked: { type: 'string', example: '••••1234' },
            authKeyMasked: { type: 'string', example: '••••5678' },
            hasAppKey: { type: 'boolean' },
            hasAuthKey: { type: 'boolean' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        EmailProvider: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            slug: {
              type: 'string',
              enum: ['smtp', 'outlook_graph', 'mailgun', 'amazon_ses', 'postmark', 'brevo', 'resend', 'sendgrid'],
            },
            name: { type: 'string', example: 'SMTP (Custom / Generic)' },
            description: { type: 'string' },
            fromAddress: { type: 'string', example: 'no-reply@example.com' },
            fromName: { type: 'string', example: 'RelayDesk' },
            deliveryMode: { type: 'string', enum: ['sandbox', 'live'] },
            isActive: { type: 'boolean' },
            config: { type: 'object', additionalProperties: { type: 'string' } },
            secretFlags: { type: 'object', additionalProperties: { type: 'boolean' } },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        DispatchResult: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            httpCode: { type: 'integer', nullable: true, example: 200 },
            apiResponse: { type: 'string' },
            errorMessage: { type: 'string' },
            mode: { type: 'string', enum: ['sandbox', 'live'] },
            retryable: { type: 'boolean' },
          },
        },
        ContactList: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            name: { type: 'string' },
            description: { type: 'string' },
            columns: { type: 'array', items: { type: 'string' } },
            contactCount: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Contact: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            listId: { type: 'integer' },
            name: { type: 'string' },
            phone: { type: 'string' },
            email: { type: 'string' },
            company: { type: 'string' },
            city: { type: 'string' },
            customFields: { type: 'object', additionalProperties: { type: 'string' } },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        CampaignAttachment: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            originalName: { type: 'string' },
            storedName: { type: 'string' },
            publicUrl: { type: 'string', example: '/uploads/brochure-a1b2c3.pdf' },
            extension: { type: 'string', example: '.pdf' },
            mimeType: { type: 'string', example: 'application/pdf' },
            sizeBytes: { type: 'integer' },
          },
        },
        Campaign: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            name: { type: 'string' },
            channel: { type: 'string', enum: ['whatsapp', 'email'] },
            contactListId: { type: 'integer' },
            contactListName: { type: 'string' },
            recipientField: { type: 'string' },
            senderName: { type: 'string' },
            subject: { type: 'string' },
            body: { type: 'string' },
            mergeTagMap: { type: 'object', additionalProperties: { type: 'string' } },
            attachments: { type: 'array', items: { $ref: '#/components/schemas/CampaignAttachment' } },
            intervalCount: { type: 'integer' },
            intervalBreakMinutes: { type: 'integer' },
            minDelaySeconds: { type: 'integer' },
            maxDelaySeconds: { type: 'integer' },
            scheduledAt: { type: 'string', format: 'date-time', nullable: true },
            status: {
              type: 'string',
              enum: ['draft', 'scheduled', 'running', 'paused', 'completed', 'stopped'],
            },
            totalCount: { type: 'integer' },
            queuedCount: { type: 'integer' },
            processingCount: { type: 'integer' },
            retryingCount: { type: 'integer' },
            sentCount: { type: 'integer' },
            failedCount: { type: 'integer' },
            startedAt: { type: 'string', format: 'date-time', nullable: true },
            nextResumeAt: { type: 'string', format: 'date-time', nullable: true },
            completedAt: { type: 'string', format: 'date-time', nullable: true },
            createdBy: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        CampaignRecipient: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            campaignId: { type: 'integer' },
            rowNumber: { type: 'integer' },
            contactId: { type: 'integer', nullable: true },
            recipient: { type: 'string' },
            contactName: { type: 'string' },
            renderedSubject: { type: 'string' },
            renderedBody: { type: 'string' },
            status: {
              type: 'string',
              enum: ['queued', 'processing', 'sent', 'failed', 'retrying'],
            },
            httpCode: { type: 'integer', nullable: true },
            apiResponse: { type: 'string' },
            errorMessage: { type: 'string' },
            attempts: { type: 'integer' },
            maxAttempts: { type: 'integer' },
            availableAt: { type: 'string', format: 'date-time' },
            sentAt: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        ActivityLog: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            userId: { type: 'integer', nullable: true },
            userName: { type: 'string' },
            userEmail: { type: 'string' },
            action: { type: 'string' },
            module: { type: 'string' },
            description: { type: 'string' },
            ipAddress: { type: 'string' },
            userAgent: { type: 'string' },
            metadata: { type: 'object', additionalProperties: true },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    paths: {
      // --- SYSTEM & BOOTSTRAP ---
      '/api/health': {
        get: {
          tags: ['System'],
          summary: 'Liveness & readiness health check',
          description: 'Public endpoint for Docker, Kubernetes, and uptime monitors.',
          responses: {
            '200': {
              description: 'Service is healthy',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string', example: 'ok' },
                      database: { type: 'string', example: 'SQLite (WAL)' },
                      schemaVersion: { type: 'integer', example: 1 },
                      uptimeSeconds: { type: 'integer' },
                      queue: { $ref: '#/components/schemas/QueueStats' },
                    },
                  },
                },
              },
            },
            '503': errorResponse('Service degraded'),
          },
        },
      },
      '/api/bootstrap': {
        get: {
          tags: ['System'],
          summary: 'Public bootstrap state (no secrets)',
          description: 'Returns installation state, company branding, and appearance configuration.',
          responses: {
            '200': {
              description: 'Bootstrap payload',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      installed: { type: 'boolean' },
                      envAutoCreated: { type: 'boolean' },
                      appKeyGenerated: { type: 'boolean' },
                      company: { $ref: '#/components/schemas/CompanySettings' },
                      appearance: { $ref: '#/components/schemas/AppearanceSettings' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/docs.json': {
        get: {
          tags: ['System'],
          summary: 'OpenAPI 3.0.3 JSON specification',
          responses: {
            '200': { description: 'OpenAPI JSON document' },
          },
        },
      },

      // --- INSTALLER ---
      '/api/install/prerequisites': {
        get: {
          tags: ['Installer'],
          summary: 'Step 1 — System prerequisites check',
          responses: {
            '200': {
              description: 'Prerequisites report',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      allPassed: { type: 'boolean' },
                      checks: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            label: { type: 'string' },
                            detail: { type: 'string' },
                            passed: { type: 'boolean' },
                          },
                        },
                      },
                      envAutoCreated: { type: 'boolean' },
                      appKeyGenerated: { type: 'boolean' },
                    },
                  },
                },
              },
            },
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/database/test': {
        post: {
          tags: ['Installer'],
          summary: 'Step 2 — Test database connectivity',
          requestBody: jsonBody(
            {
              type: 'object',
              properties: {
                driver: { type: 'string', enum: ['sqlite', 'builtin', 'mysql'] },
                host: { type: 'string', example: '127.0.0.1' },
                port: { type: 'string', example: '3306' },
              },
            },
          ),
          responses: {
            '200': { description: 'Connection test result' },
            '400': errorResponse('Invalid port'),
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/database': {
        post: {
          tags: ['Installer'],
          summary: 'Step 2 — Save database config & run migrations',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              driver: { type: 'string', enum: ['sqlite', 'builtin', 'mysql'] },
              host: { type: 'string' },
              port: { type: 'string' },
              database: { type: 'string' },
              username: { type: 'string' },
              password: { type: 'string' },
            },
          }),
          responses: {
            '200': { description: 'Database configured and seeded' },
            '400': errorResponse('Validation failed'),
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/redis/test': {
        post: {
          tags: ['Installer'],
          summary: 'Step 3 — Test Redis TCP connectivity',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              host: { type: 'string', example: '127.0.0.1' },
              port: { type: 'string', example: '6379' },
            },
          }),
          responses: {
            '200': { description: 'Redis test result' },
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/redis': {
        post: {
          tags: ['Installer'],
          summary: 'Step 3 — Save Redis config or skip to database queue/cache',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              skipRedis: { type: 'boolean' },
              host: { type: 'string' },
              port: { type: 'string' },
              password: { type: 'string' },
              database: { type: 'string' },
            },
          }),
          responses: {
            '200': { description: 'Queue & cache drivers saved' },
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/smtp/test': {
        post: {
          tags: ['Installer'],
          summary: 'Step 4 — Send SMTP verification test email',
          requestBody: jsonBody({
            type: 'object',
            required: ['host', 'testEmail'],
            properties: {
              host: { type: 'string' },
              port: { type: 'string', example: '587' },
              encryption: { type: 'string', enum: ['tls', 'ssl', 'none'] },
              username: { type: 'string' },
              password: { type: 'string' },
              fromAddress: { type: 'string', format: 'email' },
              fromName: { type: 'string' },
              testEmail: { type: 'string', format: 'email' },
            },
          }),
          responses: {
            '200': { description: 'SMTP verification succeeded' },
            '400': errorResponse('SMTP verification failed'),
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/smtp': {
        post: {
          tags: ['Installer'],
          summary: 'Step 4 — Save SMTP credentials or defer to Sandbox',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              skipSmtp: { type: 'boolean' },
              host: { type: 'string' },
              port: { type: 'string' },
              encryption: { type: 'string' },
              username: { type: 'string' },
              password: { type: 'string' },
              fromAddress: { type: 'string' },
              fromName: { type: 'string' },
            },
          }),
          responses: {
            '200': { description: 'SMTP step completed' },
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/admin': {
        post: {
          tags: ['Installer'],
          summary: 'Step 5 — Create or update Super Admin account',
          requestBody: jsonBody({
            type: 'object',
            required: ['name', 'email', 'password', 'confirmPassword'],
            properties: {
              name: { type: 'string', minLength: 2, example: 'Alex Rivera' },
              email: { type: 'string', format: 'email', example: 'admin@example.com' },
              password: { type: 'string', minLength: 8 },
              confirmPassword: { type: 'string', minLength: 8 },
            },
          }),
          responses: {
            '200': { description: 'Super Admin saved' },
            '400': errorResponse('Validation error'),
            '403': errorResponse('Installer is locked'),
          },
        },
      },
      '/api/install/finish': {
        post: {
          tags: ['Installer'],
          summary: 'Step 6 — Save Company Info & Appearance and lock installer',
          requestBody: jsonBody({ $ref: '#/components/schemas/AppearanceUpdateRequest' }),
          responses: {
            '200': { description: 'Installation complete and locked' },
            '400': errorResponse('Missing Super Admin or invalid payload'),
            '403': errorResponse('Installer is locked'),
          },
        },
      },

      // --- AUTH ---
      '/api/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Sign in and issue Bearer session token',
          requestBody: jsonBody(
            {
              type: 'object',
              required: ['email', 'password'],
              properties: {
                email: { type: 'string', format: 'email' },
                password: { type: 'string' },
              },
            },
            { email: 'admin@example.com', password: 'your-password' },
          ),
          responses: {
            '200': {
              description: 'Authenticated session created',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      token: { type: 'string' },
                      user: { $ref: '#/components/schemas/PublicUser' },
                    },
                  },
                },
              },
            },
            '400': errorResponse('Invalid login payload'),
            '401': errorResponse('Invalid email or password'),
            '409': errorResponse('Application not installed'),
            '429': errorResponse('Rate limited'),
          },
        },
      },
      '/api/auth/logout': {
        post: {
          tags: ['Auth'],
          security: bearer,
          summary: 'Revoke current Bearer session token',
          responses: {
            '200': {
              description: 'Signed out',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/OkResponse' } } },
            },
            '401': errorResponse('Authentication required'),
          },
        },
      },
      '/api/auth/me': {
        get: {
          tags: ['Auth'],
          security: bearer,
          summary: 'Get currently authenticated user',
          responses: {
            '200': {
              description: 'Current user',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { user: { $ref: '#/components/schemas/PublicUser' } },
                  },
                },
              },
            },
            '401': errorResponse('Authentication required'),
          },
        },
      },

      // --- DASHBOARD ---
      '/api/dashboard': {
        get: {
          tags: ['Dashboard'],
          security: bearer,
          summary: 'Aggregated dashboard metrics and recent activity',
          responses: {
            '200': {
              description: 'Dashboard payload',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      stats: {
                        type: 'object',
                        properties: {
                          totalCampaigns: { type: 'integer' },
                          activeCampaigns: { type: 'integer' },
                          totalContacts: { type: 'integer' },
                          totalLists: { type: 'integer' },
                          totalSent: { type: 'integer' },
                          totalFailed: { type: 'integer' },
                          totalQueued: { type: 'integer' },
                        },
                      },
                      activeEmailProvider: { $ref: '#/components/schemas/EmailProvider' },
                      activeWhatsAppProvider: { $ref: '#/components/schemas/WhatsAppProvider' },
                      queueDriver: { type: 'string', enum: ['database', 'redis'] },
                      recentCampaigns: { type: 'array', items: { $ref: '#/components/schemas/Campaign' } },
                      recentActivity: { type: 'array', items: { $ref: '#/components/schemas/ActivityLog' } },
                    },
                  },
                },
              },
            },
            '401': errorResponse('Authentication required'),
          },
        },
      },

      // --- SYSTEM & USERS (SUPER ADMIN) ---
      '/api/system/health': {
        get: {
          tags: ['System'],
          security: bearer,
          summary: 'Detailed system & security diagnostics (Super Admin)',
          responses: {
            '200': {
              description: 'Detailed health metrics',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/SystemHealth' } } },
            },
            '401': errorResponse('Authentication required'),
            '403': errorResponse('Super Admin access required'),
          },
        },
      },
      '/api/users': {
        get: {
          tags: ['Users'],
          security: bearer,
          summary: 'List all team accounts (Super Admin)',
          responses: {
            '200': {
              description: 'List of users',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { users: { type: 'array', items: { $ref: '#/components/schemas/PublicUser' } } },
                  },
                },
              },
            },
            '403': errorResponse('Super Admin access required'),
          },
        },
        post: {
          tags: ['Users'],
          security: bearer,
          summary: 'Create a new user account (Super Admin)',
          requestBody: jsonBody({
            type: 'object',
            required: ['name', 'email', 'password', 'role'],
            properties: {
              name: { type: 'string', minLength: 2 },
              email: { type: 'string', format: 'email' },
              password: { type: 'string', minLength: 8 },
              role: { type: 'string', enum: ['super_admin', 'staff'] },
            },
          }),
          responses: {
            '201': {
              description: 'User created',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { user: { $ref: '#/components/schemas/PublicUser' } },
                  },
                },
              },
            },
            '400': errorResponse('Validation failed'),
            '403': errorResponse('Super Admin access required'),
            '409': errorResponse('Email already exists'),
          },
        },
      },
      '/api/users/{id}': {
        put: {
          tags: ['Users'],
          security: bearer,
          summary: 'Update user name, email, password, or role (Super Admin)',
          parameters: [idParam('User ID')],
          requestBody: jsonBody({
            type: 'object',
            properties: {
              name: { type: 'string', minLength: 2 },
              email: { type: 'string', format: 'email' },
              password: { type: 'string', minLength: 8 },
              role: { type: 'string', enum: ['super_admin', 'staff'] },
            },
          }),
          responses: {
            '200': { description: 'User updated' },
            '400': errorResponse('Invalid payload or self-demotion'),
            '403': errorResponse('Super Admin access required'),
            '404': errorResponse('User not found'),
          },
        },
        delete: {
          tags: ['Users'],
          security: bearer,
          summary: 'Delete user and revoke active sessions (Super Admin)',
          parameters: [idParam('User ID')],
          responses: {
            '200': {
              description: 'User deleted',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/OkResponse' } } },
            },
            '400': errorResponse('Cannot delete own account'),
            '403': errorResponse('Super Admin access required'),
            '404': errorResponse('User not found'),
          },
        },
      },

      // --- UPLOADS ---
      '/api/uploads': {
        post: {
          tags: ['Uploads'],
          security: bearer,
          summary: 'Upload campaign attachment (max 8 MB, preserved extension)',
          requestBody: jsonBody({
            type: 'object',
            required: ['filename', 'base64Data'],
            properties: {
              filename: { type: 'string', example: 'offer.pdf' },
              mimeType: { type: 'string', example: 'application/pdf' },
              base64Data: { type: 'string', description: 'Raw base64 or data URL' },
            },
          }),
          responses: {
            '200': {
              description: 'File uploaded',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { attachment: { $ref: '#/components/schemas/CampaignAttachment' } },
                  },
                },
              },
            },
            '400': errorResponse('Unsupported extension or invalid payload'),
            '413': errorResponse('File exceeds 8 MB limit'),
          },
        },
      },
      '/api/branding/logo': {
        post: {
          tags: ['Uploads'],
          summary: 'Upload company logo (open during install, Super Admin after)',
          security: [{}, { bearerAuth: [] }],
          requestBody: jsonBody({
            type: 'object',
            required: ['filename', 'base64Data'],
            properties: {
              filename: { type: 'string', example: 'brand.png' },
              base64Data: { type: 'string' },
            },
          }),
          responses: {
            '200': {
              description: 'Logo saved',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { logoUrl: { type: 'string', example: '/uploads/brand-a1b2c3.png' } },
                  },
                },
              },
            },
            '400': errorResponse('Invalid image format'),
            '403': errorResponse('Super Admin required after installation'),
            '413': errorResponse('Logo exceeds 2 MB limit'),
          },
        },
      },
      '/uploads/{filename}': {
        get: {
          tags: ['Uploads'],
          summary: 'Serve uploaded image or download attachment safely',
          parameters: [
            {
              name: 'filename',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': { description: 'File stream (images inline, documents as attachment with nosniff)' },
            '404': { description: 'File not found' },
          },
        },
      },

      // --- SETTINGS & PROVIDERS ---
      '/api/settings': {
        get: {
          tags: ['Settings & Providers'],
          security: bearer,
          summary: 'Fetch company, appearance, system config, and masked provider credentials',
          responses: {
            '200': {
              description: 'Settings snapshot',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      company: { $ref: '#/components/schemas/CompanySettings' },
                      appearance: { $ref: '#/components/schemas/AppearanceSettings' },
                      system: { $ref: '#/components/schemas/SystemConfigPublic' },
                      whatsappProviders: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/WhatsAppProvider' },
                      },
                      emailProviders: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/EmailProvider' },
                      },
                    },
                  },
                },
              },
            },
            '401': errorResponse('Authentication required'),
          },
        },
      },
      '/api/settings/appearance': {
        put: {
          tags: ['Settings & Providers'],
          security: bearer,
          summary: 'Update company info, theme, login style, and navigation layout (Super Admin)',
          requestBody: jsonBody({ $ref: '#/components/schemas/AppearanceUpdateRequest' }),
          responses: {
            '200': { description: 'Appearance updated' },
            '400': errorResponse('Validation failed'),
            '403': errorResponse('Super Admin access required'),
          },
        },
      },
      '/api/settings/whatsapp/{id}': {
        put: {
          tags: ['Settings & Providers'],
          security: bearer,
          summary: 'Update Webglit WhatsApp API credentials & delivery mode (Super Admin)',
          parameters: [idParam('WhatsApp provider ID')],
          requestBody: jsonBody({
            type: 'object',
            properties: {
              endpointUrl: { type: 'string', format: 'uri', example: 'https://api.webglit.com/api/create-message' },
              appKey: { type: 'string', description: 'Leave empty or masked to preserve existing secret' },
              authKey: { type: 'string', description: 'Leave empty or masked to preserve existing secret' },
              deliveryMode: { type: 'string', enum: ['sandbox', 'live'] },
            },
          }),
          responses: {
            '200': { description: 'WhatsApp provider updated' },
            '400': errorResponse('Invalid endpoint URL or payload'),
            '403': errorResponse('Super Admin access required'),
            '404': errorResponse('WhatsApp provider not found'),
          },
        },
      },
      '/api/settings/whatsapp/{id}/test': {
        post: {
          tags: ['Settings & Providers'],
          security: bearer,
          summary: 'Send a Webglit WhatsApp test message (Super Admin)',
          parameters: [idParam('WhatsApp provider ID')],
          requestBody: jsonBody({
            type: 'object',
            properties: {
              to: { type: 'string', example: '+919820001234' },
              message: { type: 'string', example: 'Hello from RelayDesk!' },
              fileUrl: { type: 'string', example: 'https://example.com/sample.pdf' },
            },
          }),
          responses: {
            '200': {
              description: 'Dispatch result',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/DispatchResult' } } },
            },
            '404': errorResponse('WhatsApp provider not found'),
          },
        },
      },
      '/api/settings/email/{id}': {
        put: {
          tags: ['Settings & Providers'],
          security: bearer,
          summary: 'Update email provider credentials & sender settings (Super Admin)',
          parameters: [idParam('Email provider ID')],
          requestBody: jsonBody({
            type: 'object',
            properties: {
              fromAddress: { type: 'string', format: 'email' },
              fromName: { type: 'string' },
              deliveryMode: { type: 'string', enum: ['sandbox', 'live'] },
              config: { type: 'object', additionalProperties: { type: 'string' } },
            },
          }),
          responses: {
            '200': { description: 'Email provider updated' },
            '403': errorResponse('Super Admin access required'),
            '404': errorResponse('Email provider not found'),
          },
        },
      },
      '/api/settings/email/{id}/activate': {
        post: {
          tags: ['Settings & Providers'],
          security: bearer,
          summary: 'Activate email provider (strictly single-active transaction, Super Admin)',
          parameters: [idParam('Email provider ID')],
          responses: {
            '200': {
              description: 'Updated provider list with single active provider',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      emailProviders: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/EmailProvider' },
                      },
                    },
                  },
                },
              },
            },
            '404': errorResponse('Email provider not found'),
          },
        },
      },
      '/api/settings/email/{id}/test': {
        post: {
          tags: ['Settings & Providers'],
          security: bearer,
          summary: 'Send a test email using the specified provider (Super Admin)',
          parameters: [idParam('Email provider ID')],
          requestBody: jsonBody({
            type: 'object',
            required: ['to'],
            properties: { to: { type: 'string', format: 'email' } },
          }),
          responses: {
            '200': {
              description: 'Dispatch result',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/DispatchResult' } } },
            },
            '404': errorResponse('Email provider not found'),
          },
        },
      },

      // --- CONTACTS ---
      '/api/contact-lists': {
        get: {
          tags: ['Contacts'],
          security: bearer,
          summary: 'List all contact lists with counts and columns',
          responses: {
            '200': {
              description: 'Contact lists',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { lists: { type: 'array', items: { $ref: '#/components/schemas/ContactList' } } },
                  },
                },
              },
            },
          },
        },
        post: {
          tags: ['Contacts'],
          security: bearer,
          summary: 'Create a new contact list',
          requestBody: jsonBody({
            type: 'object',
            required: ['name'],
            properties: {
              name: { type: 'string', example: 'Spring Launch Leads' },
              description: { type: 'string' },
            },
          }),
          responses: {
            '201': { description: 'Contact list created' },
            '400': errorResponse('List name is required'),
          },
        },
      },
      '/api/contact-lists/{id}': {
        delete: {
          tags: ['Contacts'],
          security: bearer,
          summary: 'Delete a contact list and cascade delete its contacts',
          parameters: [idParam('Contact list ID')],
          responses: {
            '200': {
              description: 'List deleted',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/OkResponse' } } },
            },
            '404': errorResponse('Contact list not found'),
          },
        },
      },
      '/api/contact-lists/{id}/contacts': {
        get: {
          tags: ['Contacts'],
          security: bearer,
          summary: 'List contacts belonging to a contact list',
          parameters: [idParam('Contact list ID')],
          responses: {
            '200': {
              description: 'List detail and contacts',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      list: { $ref: '#/components/schemas/ContactList' },
                      contacts: { type: 'array', items: { $ref: '#/components/schemas/Contact' } },
                    },
                  },
                },
              },
            },
            '404': errorResponse('Contact list not found'),
          },
        },
        post: {
          tags: ['Contacts'],
          security: bearer,
          summary: 'Add a single contact to a contact list',
          parameters: [idParam('Contact list ID')],
          requestBody: jsonBody({
            type: 'object',
            properties: {
              name: { type: 'string' },
              phone: { type: 'string' },
              email: { type: 'string' },
              company: { type: 'string' },
              city: { type: 'string' },
              customFields: { type: 'object', additionalProperties: { type: 'string' } },
            },
          }),
          responses: {
            '201': { description: 'Contact created' },
            '404': errorResponse('Contact list not found'),
          },
        },
      },
      '/api/contact-lists/{id}/import-csv': {
        post: {
          tags: ['Contacts'],
          security: bearer,
          summary: 'Bulk import contacts from raw CSV text',
          parameters: [idParam('Contact list ID')],
          requestBody: jsonBody({
            type: 'object',
            required: ['csvText'],
            properties: {
              csvText: {
                type: 'string',
                example: 'Name,Phone,Email,Company,City,Plan\nNadia,+919820001234,nadia@example.com,Orbit,Pune,Growth',
              },
            },
          }),
          responses: {
            '200': {
              description: 'Import summary',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      importedCount: { type: 'integer' },
                      list: { $ref: '#/components/schemas/ContactList' },
                    },
                  },
                },
              },
            },
            '400': errorResponse('Invalid or empty CSV'),
            '404': errorResponse('Contact list not found'),
          },
        },
      },
      '/api/contacts/{id}': {
        delete: {
          tags: ['Contacts'],
          security: bearer,
          summary: 'Delete a single contact',
          parameters: [idParam('Contact ID')],
          responses: {
            '200': {
              description: 'Contact deleted',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/OkResponse' } } },
            },
            '404': errorResponse('Contact not found'),
          },
        },
      },

      // --- CAMPAIGNS ---
      '/api/campaigns': {
        get: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'List all campaigns with live queue counters',
          responses: {
            '200': {
              description: 'Campaign list',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { campaigns: { type: 'array', items: { $ref: '#/components/schemas/Campaign' } } },
                  },
                },
              },
            },
          },
        },
        post: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Create & optionally launch/schedule a WhatsApp or Email campaign',
          requestBody: jsonBody({
            type: 'object',
            required: ['channel', 'contactListId', 'body'],
            properties: {
              name: { type: 'string', example: 'Q1 Product Update' },
              channel: { type: 'string', enum: ['whatsapp', 'email'] },
              contactListId: { type: 'integer', example: 1 },
              recipientField: { type: 'string', example: 'Phone' },
              senderName: { type: 'string' },
              subject: { type: 'string', description: 'Required when channel is email' },
              body: { type: 'string', example: 'Hi {{Name}}, welcome from {{Company}}!' },
              mergeTagMap: { type: 'object', additionalProperties: { type: 'string' } },
              attachments: { type: 'array', items: { $ref: '#/components/schemas/CampaignAttachment' } },
              intervalCount: { type: 'integer', minimum: 0 },
              intervalBreakMinutes: { type: 'integer', minimum: 0 },
              minDelaySeconds: { type: 'integer', minimum: 0 },
              maxDelaySeconds: { type: 'integer', minimum: 0 },
              scheduledAt: { type: 'string', format: 'date-time', nullable: true },
              launchNow: { type: 'boolean', default: true },
            },
          }),
          responses: {
            '201': {
              description: 'Campaign created and recipients queued',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { campaign: { $ref: '#/components/schemas/Campaign' } },
                  },
                },
              },
            },
            '400': errorResponse('Invalid campaign payload or empty contact list'),
          },
        },
      },
      '/api/campaigns/{id}': {
        get: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Get campaign details and line-by-line recipients',
          parameters: [
            idParam('Campaign ID'),
            {
              name: 'status',
              in: 'query',
              schema: { type: 'string', enum: ['all', 'queued', 'processing', 'retrying', 'sent', 'failed'] },
            },
            {
              name: 'search',
              in: 'query',
              schema: { type: 'string' },
              description: 'Filter by contact name, recipient, or error text',
            },
          ],
          responses: {
            '200': {
              description: 'Campaign and recipients',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      campaign: { $ref: '#/components/schemas/Campaign' },
                      recipients: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/CampaignRecipient' },
                      },
                    },
                  },
                },
              },
            },
            '404': errorResponse('Campaign not found'),
          },
        },
        delete: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Stop worker and delete campaign with all recipient logs',
          parameters: [idParam('Campaign ID')],
          responses: {
            '200': {
              description: 'Campaign deleted',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/OkResponse' } } },
            },
            '404': errorResponse('Campaign not found'),
          },
        },
      },
      '/api/campaigns/{id}/export-csv': {
        get: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Export formula-injection-safe CSV delivery report',
          parameters: [idParam('Campaign ID')],
          responses: {
            '200': {
              description: 'CSV delivery report download',
              content: { 'text/csv': { schema: { type: 'string' } } },
            },
            '404': errorResponse('Campaign not found'),
          },
        },
      },
      '/api/campaigns/{id}/start': {
        post: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Start a draft campaign',
          parameters: [idParam('Campaign ID')],
          responses: {
            '200': { description: 'Campaign started' },
            '404': errorResponse('Campaign not found'),
          },
        },
      },
      '/api/campaigns/{id}/pause': {
        post: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Pause a running or scheduled campaign',
          parameters: [idParam('Campaign ID')],
          responses: {
            '200': { description: 'Campaign paused' },
            '404': errorResponse('Campaign not found'),
          },
        },
      },
      '/api/campaigns/{id}/resume': {
        post: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Resume a paused or stopped campaign',
          parameters: [idParam('Campaign ID')],
          responses: {
            '200': { description: 'Campaign resumed' },
            '404': errorResponse('Campaign not found'),
          },
        },
      },
      '/api/campaigns/{id}/stop': {
        post: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Stop a campaign immediately',
          parameters: [idParam('Campaign ID')],
          responses: {
            '200': { description: 'Campaign stopped' },
            '404': errorResponse('Campaign not found'),
          },
        },
      },
      '/api/campaigns/{id}/retry-failed': {
        post: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Re-queue all failed recipient rows and resume campaign',
          parameters: [idParam('Campaign ID')],
          responses: {
            '200': {
              description: 'Re-queued count and updated campaign',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      requeued: { type: 'integer' },
                      campaign: { $ref: '#/components/schemas/Campaign' },
                    },
                  },
                },
              },
            },
            '404': errorResponse('Campaign not found'),
          },
        },
      },
      '/api/campaign-recipients/{id}/resend': {
        post: {
          tags: ['Campaigns'],
          security: bearer,
          summary: 'Immediately resend a single recipient row',
          parameters: [idParam('Campaign recipient row ID')],
          responses: {
            '200': {
              description: 'Updated recipient row and parent campaign',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      recipient: { $ref: '#/components/schemas/CampaignRecipient' },
                      campaign: { $ref: '#/components/schemas/Campaign' },
                    },
                  },
                },
              },
            },
            '404': errorResponse('Recipient row or campaign not found'),
          },
        },
      },

      // --- ACTIVITY LOGS ---
      '/api/activity-logs': {
        get: {
          tags: ['Activity Logs'],
          security: bearer,
          summary: 'Query immutable activity logs with filters',
          parameters: [
            { name: 'user', in: 'query', schema: { type: 'string' }, description: 'Search by name or email' },
            { name: 'module', in: 'query', schema: { type: 'string', default: 'all' } },
            { name: 'action', in: 'query', schema: { type: 'string', default: 'all' } },
            { name: 'dateFrom', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'dateTo', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500, default: 200 } },
          ],
          responses: {
            '200': {
              description: 'Activity log records and filter facets',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      logs: { type: 'array', items: { $ref: '#/components/schemas/ActivityLog' } },
                      modules: { type: 'array', items: { type: 'string' } },
                      actions: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/activity-logs/export-csv': {
        get: {
          tags: ['Activity Logs'],
          security: bearer,
          summary: 'Export filtered activity logs as formula-injection-safe CSV',
          parameters: [
            { name: 'user', in: 'query', schema: { type: 'string' } },
            { name: 'module', in: 'query', schema: { type: 'string', default: 'all' } },
            { name: 'action', in: 'query', schema: { type: 'string', default: 'all' } },
            { name: 'dateFrom', in: 'query', schema: { type: 'string', format: 'date' } },
            { name: 'dateTo', in: 'query', schema: { type: 'string', format: 'date' } },
          ],
          responses: {
            '200': {
              description: 'CSV export',
              content: { 'text/csv': { schema: { type: 'string' } } },
            },
          },
        },
      },

      // --- LARAVEL BLUEPRINT ---
      '/api/laravel/files': {
        get: {
          tags: ['Laravel Blueprint'],
          security: bearer,
          summary: 'List generated Laravel 11+ blueprint source files',
          responses: {
            '200': {
              description: 'Array of blueprint files',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      files: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            path: { type: 'string' },
                            category: { type: 'string' },
                            language: { type: 'string' },
                            description: { type: 'string' },
                            content: { type: 'string' },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/laravel/zip': {
        get: {
          tags: ['Laravel Blueprint'],
          security: bearer,
          summary: 'Download complete Laravel 11+ blueprint as a .zip archive',
          responses: {
            '200': {
              description: 'ZIP archive stream',
              content: { 'application/zip': { schema: { type: 'string', format: 'binary' } } },
            },
          },
        },
      },
    },
  };
}
