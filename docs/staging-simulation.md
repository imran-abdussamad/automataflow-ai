# Staging simulation and diagnostics

Only enable STAGING_SIMULATION=true on isolated staging data. Keep NODE_ENV=production, DATABASE_SSL=true, both providers explicitly mock, unsigned webhooks false and live Twilio/Google credentials absent. The API refuses incompatible simulation settings; external Twilio webhooks are rejected even if a signature is supplied. No public simulation endpoint exists.

CI executes a synthetic missed call, SMS qualification, inspection slot selection and confirmation against its disposable PostgreSQL service using actual mock adapters. No external fetch is allowed in the test. Never point CI tests at a production database.

For deployed connectivity, sign into the existing preview dashboard normally, then visit /api/dashboard/diagnostics in the same browser. The session-protected proxy calls the bearer-protected API, checks the configured organisation exists and verifies a database query. No secret values are returned. A 401 indicates missing/invalid session or upstream authentication, 503 can indicate missing configuration, 502 indicates the upstream request failed. Check status and both provider modes before any staging exercise. This read-only endpoint is not a deployed synthetic booking runner.

The Render blueprint sets STAGING_SIMULATION=true for the existing staging service; verify actual environment configuration after blueprint synchronization. Do not apply this setting to a customer deployment. No real SMS or calendar events are generated in simulation.

## SMS delivery review

Check the authenticated diagnostics counters per organisation. Investigate smsOverdue when a queued retry or pending send is more than one minute past its due time. smsNeedsReview counts held items with uncertain provider outcomes, including expired worker leases. Inspect those dead_letter rows in the affected organisation and compare recipient, sender and dispatch time with provider records. Never bulk replay them. If the provider accepted a message, record its SID and reconcile its linked transcript in one transaction. Only arrange another send after confirming non-acceptance and checking current opt-out status. A crash before dispatch can also leave a held item. Provider acceptance does not confirm handset delivery.

In production outside simulation use CALENDAR_PROVIDER_MODE=google. Missing calendar configuration, incomplete free/busy data or a calendar-level error must block booking.
