# Twilio phone integration

This phone integration supports both ways of detecting unanswered calls and routes them into one missed-call recovery service. Phone routes, calls, and outgoing SMS jobs are persisted in PostgreSQL.

## API health and hosting

- GET /api/v1/health — liveness check; confirms that the API process is running.
- GET /api/v1/health/ready — readiness check; runs a lightweight PostgreSQL query and returns success only when the database is reachable. It returns HTTP 503 when PostgreSQL is unavailable.
- The API listens on the hosting platform's PORT environment variable when provided, and falls back to API_PORT (3001 by default) for local development.
- Production database connections require DATABASE_URL and DATABASE_SSL=true.

Use /api/v1/health for process liveness and /api/v1/health/ready for a staging or production readiness probe. Do not use the readiness endpoint as a substitute for provider-level Twilio or Google Calendar tests.

## Endpoints

All endpoints use the global API prefix:

- POST /api/v1/webhooks/twilio/voice — incoming Twilio Voice webhook.
- POST /api/v1/webhooks/twilio/dial-result?twilioNumber=E164_NUMBER — TwiML Dial action callback for dedicated-number calls. The callback URL carries the originating Twilio number so routing does not depend on the dial-leg To field.
- POST /api/v1/webhooks/twilio/sms — inbound customer SMS webhook. It records the message, advances the roofing qualification conversation, and queues a reply when appropriate.

All endpoints require application/x-www-form-urlencoded requests and validate X-Twilio-Signature against the exact public URL and received form parameters.

## Routing mode A: dedicated AutomataFlow number

1. Provision a Twilio number with Voice and SMS capability.
2. Configure its incoming Voice webhook as POST https://YOUR_API_HOST/api/v1/webhooks/twilio/voice.
3. Insert a phone_routes record with mode dedicated_number and forward_to set to the roofer's phone in E.164 format.
4. When a call arrives, AutomataFlow persists the call and returns TwiML that dials the roofer for up to 20 seconds.
5. Twilio posts the dial result to /api/v1/webhooks/twilio/dial-result with the originating Twilio number in the query string.
6. no-answer, busy, failed, and canceled trigger a persistent SMS outbox item. completed does not.

The 20-second timeout is a product setting, not a guarantee that voicemail will never answer. If the roofer's voicemail picks up before the timeout, Twilio may report completed and no missed-call text will be sent. Test the actual carrier and voicemail behavior for each pilot.

## Routing mode B: keep the roofer's existing business number

1. Provision a separate Twilio number with Voice and SMS capability.
2. Configure the roofer's existing carrier to conditionally forward calls to that Twilio number when unanswered (and, if desired, busy or unreachable).
3. Configure the Twilio fallback number's incoming Voice webhook as POST https://YOUR_API_HOST/api/v1/webhooks/twilio/voice.
4. Insert a phone_routes record with mode existing_number_forward and business_number set to the roofer's original number.
5. The carrier forwards only after its unanswered condition. AutomataFlow sends the text without dialing the roofer again.

Carrier forwarding codes and behavior vary. Confirm the carrier's conditional-forwarding setup and test that the original caller ID is preserved. If caller ID is withheld or replaced by the business number, the system cannot text the original caller.

## Two-way SMS and roofing lead qualification

Configure the Twilio number's incoming Messages webhook as POST https://YOUR_API_HOST/api/v1/webhooks/twilio/sms. Keep the public URL stable because Twilio signature verification uses the exact request URL. The endpoint accepts MessageSid, From, To, and Body and returns an empty TwiML Response after processing.

Each customer conversation is scoped to an organisation and customer phone number. Inbound MessageSid values are unique, so Twilio webhook retries do not advance the conversation or queue a second reply. Conversation state and inbound/outbound message history are stored in PostgreSQL.

The current free-first conversation engine is deterministic and rules-based; it does not call a paid language model. It asks one question at a time to collect:
1. The roofing issue: leak, storm damage, missing shingles, roof repair, replacement, or inspection.
2. Urgency: an active leak is flagged as emergency; other requests are classified as urgent or routine from the customer's answer.
3. The full property address.

When those fields are available, the conversation is marked human_handoff with requires_human=true. For non-emergency leads, AutomataFlow checks the configured calendar and offers up to three available inspection times by SMS. The customer replies 1, 2, or 3 to choose a time; AutomataFlow rechecks availability, reserves the slot, creates the calendar event, and sends a confirmation SMS. Offers expire after 24 hours. If no suitable slot is found, the customer is told that the team will contact them and the lead remains in the operator handoff queue. Active leaks classified as emergency bypass automated scheduling. Once the property address is collected, AutomataFlow sends an idempotent urgent SMS alert to OWNER_ALERT_PHONE, or to the phone route's forwarding/business number when no override is configured, and keeps the lead prioritised in the operator handoff queue.

The service recognises STOP, STOPALL, UNSUBSCRIBE, CANCEL, END, and QUIT and persists opted_out state. Further application replies and future missed-call text-backs are suppressed while opted out; retryable queued replies are cancelled. START and UNSTOP restore the conversation. HELP/INFO returns basic assistance. Configure and test Twilio's own opt-out handling and sender registration for the countries where messages will be sent; application-level keyword handling does not replace carrier or regulatory compliance.

## Database setup

The API applies versioned database migrations at startup. It creates organisations, phone_routes, phone_calls, sms_outbox, sms_conversations, and sms_messages. Set DATABASE_URL before starting the API. Production deployments must set DATABASE_SSL=true and use a managed PostgreSQL connection with TLS.

Phone routes are provisioned by an operator using SQL until the authenticated tenant settings workflow is built. First create the organisation:

    INSERT INTO organisations (name, slug)
    VALUES ('Example Roofing', 'example-roofing')
    ON CONFLICT (slug) DO NOTHING;

For a dedicated number:

    INSERT INTO phone_routes (organisation_id, twilio_number, mode, forward_to)
    SELECT id, '+15551234567', 'dedicated_number', '+15557654321'
    FROM organisations
    WHERE slug = 'example-roofing'
    ON CONFLICT (twilio_number) DO UPDATE
      SET mode = EXCLUDED.mode,
          forward_to = EXCLUDED.forward_to,
          business_number = NULL,
          enabled = TRUE,
          updated_at = NOW();

For an existing number with carrier conditional forwarding:

    INSERT INTO phone_routes (organisation_id, twilio_number, mode, business_number)
    SELECT id, '+15559876543', 'existing_number_forward', '+15550001111'
    FROM organisations
    WHERE slug = 'example-roofing'
    ON CONFLICT (twilio_number) DO UPDATE
      SET mode = EXCLUDED.mode,
          forward_to = NULL,
          business_number = EXCLUDED.business_number,
          enabled = TRUE,
          updated_at = NOW();

Use real provisioned E.164 numbers only in a secured production database. Never commit real customer phone numbers.

## Environment variables

- DATABASE_URL — PostgreSQL connection string; required in production.
- DATABASE_SSL=true — required for production TLS connections; use false only for local Docker PostgreSQL.
- DATABASE_POOL_MAX — API connection pool size; defaults to 10.
- PHONE_OUTBOX_POLL_MS — outbox retry poll interval; defaults to 15000 milliseconds.
- BOOKING_TIME_ZONE — IANA time zone used for SMS slot offers, for example America/Chicago; defaults to UTC for development. Set the business's actual time zone before live use.
- BOOKING_WINDOW_DAYS — number of calendar days to search for inspection slots; defaults to 7 (maximum 14).
- BOOKING_START_HOUR — local business opening hour (0–22); defaults to 9.
- BOOKING_END_HOUR — local business closing hour (1–23); defaults to 17.
- BOOKING_SLOT_MINUTES — inspection duration in minutes; defaults to 30.
- OWNER_ALERT_PHONE — optional E.164 mobile number for emergency owner alerts; defaults to the phone route's forward_to or business_number. Use an SMS-capable mobile number.
- PHONE_PROVIDER_MODE=mock|twilio — defaults to mock. Mock mode does not send real messages.
- TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN — required for live SMS and webhook signature validation.
- TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET — optional outbound API credentials; set both or neither.
- TWILIO_MESSAGING_SERVICE_SID — optional sender pool. If absent, the route's Twilio number is used as sender.
- TWILIO_WEBHOOK_BASE_URL — public HTTPS origin only, e.g. https://api.example.com; no path or query.
- PHONE_WEBHOOK_ALLOW_UNSIGNED=true — local development only, never production.

The Twilio number used as sender must support SMS to the destination country. US application-to-person messaging may require A2P 10DLC registration or other sender registration depending on number type and traffic.

## Human handoff and inspection booking API

The operator handoff API is protected by an Authorization: Bearer token. Configure DASHBOARD_API_TOKEN with a cryptographically random value of at least 32 characters. Do not place this token in browser JavaScript, public pages, mobile apps, or logs. These endpoints are currently intended for a trusted single-operator pilot; they are not a substitute for user login, per-tenant API keys, role-based access, or a customer-facing dashboard session.

Every request must include the organisation UUID and the bearer token:

    Authorization: Bearer YOUR_DASHBOARD_API_TOKEN

Endpoints:
- GET /api/v1/dashboard/handoffs?organisationId=ORGANISATION_UUID — lists up to 100 pending/contacted handoffs, prioritising emergency and urgent leads.
- GET /api/v1/dashboard/handoffs/CONVERSATION_UUID/messages?organisationId=ORGANISATION_UUID — reads the conversation transcript.
- POST /api/v1/dashboard/handoffs/CONVERSATION_UUID/reply — body: {"organisationId":"...","clientMessageId":"UUID","body":"..."}; sends an idempotent team SMS reply through the durable outbox.
- PATCH /api/v1/dashboard/handoffs/CONVERSATION_UUID/status — body: {"organisationId":"...","status":"contacted"}; also accepts pending or dismissed.
- POST /api/v1/dashboard/handoffs/CONVERSATION_UUID/availability — body: {"organisationId":"...","startsAt":"2027-01-05T15:00:00Z","endsAt":"2027-01-05T15:30:00Z","timeZone":"America/Chicago"}.
- POST /api/v1/dashboard/handoffs/CONVERSATION_UUID/book — same body as availability. The API reserves the slot, checks the calendar, creates the event, marks the lead booked, and queues an SMS confirmation.

Inspection times must be in the future and last between 15 minutes and 3 hours. Use an IANA time zone such as America/Chicago or Europe/London. Internal pending/confirmed reservations are serialised per organisation and overlapping slots are rejected. The Google Calendar free/busy check is repeated immediately before event creation; calendar events created before a database confirmation failure are best-effort deleted.

After a booking is confirmed, the lead is removed from the active handoff queue and an idempotent customer confirmation is placed in the durable SMS outbox. A successful booking response includes confirmationQueued; this means the SMS was persisted for delivery, not necessarily delivered. In mock phone mode no real SMS is sent.

### Next.js dashboard deployment

The operator workspace is available at /dashboard and redirects unauthenticated visitors to /login. Configure these variables on the Next.js server (not as NEXT_PUBLIC variables):
- API_BASE_URL — API origin, for example https://api.example.com.
- DASHBOARD_ORGANISATION_ID — UUID of the pilot organisation whose queue is displayed.
- DASHBOARD_API_TOKEN — same protected operator token configured on the API.
- DASHBOARD_ACCESS_PASSWORD — operator password, at least 16 characters.
- DASHBOARD_SESSION_SECRET — random session-signing secret, at least 32 characters.

The browser receives only a signed, HTTP-only, Secure-in-production, SameSite=Strict session cookie. The API bearer token stays on the Next.js server and is used by same-origin route handlers as a backend-for-frontend proxy. Operators can read the SMS transcript, send customer replies, mark leads contacted, dismiss leads, check calendar availability, and book inspections. This is a single-operator pilot login, not multi-user authentication. Do not onboard multiple independent roofing companies to this shared-password dashboard. Add per-user identity, tenant-scoped credentials, roles, audit logs, and account recovery before a public multi-tenant launch.

## Google Calendar configuration

Calendar mode defaults to mock. Mock mode reports availability and creates a synthetic event ID for free testing; it does not write to a real calendar.

For a single-calendar pilot:
1. Enable the Google Calendar API in a Google Cloud project.
2. Create an OAuth client and obtain a refresh token with the "https://www.googleapis.com/auth/calendar.freebusy" and "https://www.googleapis.com/auth/calendar.events" scopes.
3. Share the target Google Calendar with the Google account authorised by that OAuth refresh token, with permission to make changes to events.
4. Set CALENDAR_PROVIDER_MODE=google, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, and GOOGLE_CALENDAR_ID in the API host's secret environment.
5. Restart the API and test availability and booking against a non-customer test calendar before using a live roofing calendar.

The current provider uses one configured calendar for the pilot. Per-organisation OAuth connections, encrypted tenant token storage, calendar selection in the dashboard, rescheduling/cancellation, and event reconciliation are not implemented yet. Never commit OAuth credentials or refresh tokens.

## Persistent SMS outbox

The API inserts a missed-call record and its SMS outbox row in one PostgreSQL transaction. Conversation replies are also persisted in sms_messages and linked to their outbox item. A worker attempts immediate delivery, then polls the outbox for retryable messages. Claims use row locks and SKIP LOCKED so separate API replicas do not process the same pending row concurrently.

Failed messages retry up to five attempts with exponential backoff and then move to dead_letter. Processing leases expire after two minutes so a crashed worker does not permanently strand a row.

The outbox provides durable at-least-once processing, not guaranteed exactly-once SMS delivery. If Twilio accepts a message but the network times out before the API receives the SID, a retry could send a duplicate. Production reconciliation should query provider message status before retrying ambiguous submissions.

## Local development

1. Copy .env.example to .env and set a strong local POSTGRES_PASSWORD.
2. Start the local stack with docker compose up -d postgres redis.
3. Keep PHONE_PROVIDER_MODE=mock; no paid phone provider is needed for the unit tests.
4. Start the API. It connects to PostgreSQL and applies migrations automatically.
5. Provision synthetic phone routes using the SQL examples above.
6. Set PHONE_WEBHOOK_ALLOW_UNSIGNED=true only in a local non-production environment if testing unsigned local requests.
7. Use an HTTPS development tunnel when testing real Twilio webhooks.

## Remaining production work

- Build authenticated organisation and phone-route administration; do not expose arbitrary SQL to customers.
- Add tenant authorization and database row-level security for customer-facing reads and writes.
- Adopt Twilio's official SDK request validator for production webhook signature checks.
- Add delivery reconciliation for ambiguous provider timeouts, monitoring, alerting, rate limits, retention policies, and audit events.
- Replace the deterministic rules-first conversation engine with a production AI provider and add safe prompt evaluation.
- Add a human handoff inbox/notification, active-leak alerting, and authenticated tenant administration.
- Verify the Google Calendar integration with a real test account, then add quote follow-up, review requests, and owner reporting.

Never expose Twilio credentials in the frontend, logs, screenshots, or repository.
