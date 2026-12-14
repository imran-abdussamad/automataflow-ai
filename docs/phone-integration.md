# Twilio phone integration

This phone integration supports both ways of detecting unanswered calls and routes them into one missed-call recovery service. Phone routes, calls, and outgoing SMS jobs are persisted in PostgreSQL.

## Endpoints

All endpoints use the global API prefix:

- POST /api/v1/webhooks/twilio/voice — incoming Twilio Voice webhook.
- POST /api/v1/webhooks/twilio/dial-result?twilioNumber=E164_NUMBER — TwiML Dial action callback for dedicated-number calls. The callback URL carries the originating Twilio number so routing does not depend on the dial-leg To field.

Both endpoints require application/x-www-form-urlencoded requests and validate X-Twilio-Signature against the exact public URL and received form parameters.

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
5. The carrier forwards only after its unanswered condition. AutomataFlow persists the call and queues the text-back without dialing the roofer again.

Carrier forwarding codes and behavior vary. Confirm the carrier's conditional-forwarding setup and test that the original caller ID is preserved. If caller ID is withheld or replaced by the business number, the system cannot text the original caller.

## Database setup

The API applies versioned database migrations at startup. It creates organisations, phone_routes, phone_calls, and sms_outbox. Set DATABASE_URL before starting the API. Production deployments must set DATABASE_SSL=true and use a managed PostgreSQL connection with TLS.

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
- PHONE_PROVIDER_MODE=mock|twilio — defaults to mock. Mock mode does not send real messages.
- TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN — required for live SMS and webhook signature validation.
- TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET — optional outbound API credentials; set both or neither.
- TWILIO_MESSAGING_SERVICE_SID — optional sender pool. If absent, the route's Twilio number is used as sender.
- TWILIO_WEBHOOK_BASE_URL — public HTTPS origin only, e.g. https://api.example.com; no path or query.
- PHONE_WEBHOOK_ALLOW_UNSIGNED=true — local development only, never production.

The Twilio number used as sender must support SMS to the destination country. US application-to-person messaging may require A2P 10DLC registration or other sender registration depending on number type and traffic.

## Persistent SMS outbox

The API inserts a missed-call record and its SMS outbox row in one PostgreSQL transaction. A worker attempts immediate delivery, then polls the outbox for retryable messages. Claims use row locks and SKIP LOCKED so separate API replicas do not process the same pending row concurrently.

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
- Implement inbound AI SMS conversation, roofing lead qualification, active-leak escalation, inspection booking, quote follow-up, review requests, and owner reporting.

Never expose Twilio credentials in the frontend, logs, screenshots, or repository.
