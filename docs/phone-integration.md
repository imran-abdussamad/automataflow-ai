# Twilio phone integration

This is the first phone-integration slice for the roofing lead-recovery product. It supports two ways to detect unanswered calls and routes both into the same missed-call recovery service.

## Endpoints

All endpoints use the global API prefix:

- POST /api/v1/webhooks/twilio/voice — incoming Twilio voice webhook.
- POST /api/v1/webhooks/twilio/dial-result?twilioNumber=E164_NUMBER — TwiML Dial action callback for dedicated-number calls. The callback URL includes the originating Twilio number so routing does not depend on how Twilio populates the To field for the dial leg.

Both endpoints require application/x-www-form-urlencoded requests and validate the X-Twilio-Signature header against the exact public URL and received form parameters.

## Routing mode A: dedicated AutomataFlow number

1. Provision a Twilio number with Voice and SMS capability.
2. Configure its incoming Voice webhook as POST https://YOUR_API_HOST/api/v1/webhooks/twilio/voice.
3. Add a route with mode "dedicated_number" and forwardTo set to the roofer's phone in E.164 format.
4. When a call arrives, AutomataFlow returns TwiML that dials the roofer for up to 20 seconds.
5. Twilio posts the dial result to /api/v1/webhooks/twilio/dial-result with the originating Twilio number in the query string.
6. no-answer, busy, failed, and canceled trigger a text-back. completed does not.

The initial 20-second timeout is a configurable product decision, not a guarantee that voicemail will never answer. If the roofer's voicemail picks up before the timeout, Twilio may report the dial as completed and no missed-call text will be sent. Test the actual carrier and voicemail behavior for each pilot.

## Routing mode B: keep the roofer's existing business number

1. Provision a separate Twilio number with Voice and SMS capability.
2. Configure the roofer's existing carrier to conditionally forward calls to that Twilio number when unanswered (and, if desired, busy or unreachable).
3. Configure the Twilio fallback number's incoming Voice webhook as POST https://YOUR_API_HOST/api/v1/webhooks/twilio/voice.
4. Add a route with mode "existing_number_forward" and businessNumber set to the roofer's original number.
5. The carrier forwards only after its unanswered condition. AutomataFlow sends the text-back and does not dial the roofer again.

Carrier forwarding codes and behavior vary. Confirm the carrier's conditional-forwarding setup and test that the original caller ID is preserved. If caller ID is withheld or replaced by the business number, the system cannot text the original caller.

## Route configuration (prototype)

The first slice reads routes from TWILIO_PHONE_ROUTES_JSON. This is a development/pilot configuration mechanism, not the final tenant database.

Example with one route of each type:

TWILIO_PHONE_ROUTES_JSON=[{"organisationId":"roofer-a","twilioNumber":"+15551234567","mode":"dedicated_number","forwardTo":"+15557654321","enabled":true},{"organisationId":"roofer-b","twilioNumber":"+15559876543","mode":"existing_number_forward","businessNumber":"+15550001111","enabled":true}]

Each Twilio number must be unique in the configuration. All numbers must use E.164 format.

## Environment variables

- PHONE_PROVIDER_MODE=mock|twilio — defaults to mock.
- TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN — required for live SMS and standard webhook signature validation.
- TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET — optional API credentials for the outbound Messaging API. Set both or neither.
- TWILIO_MESSAGING_SERVICE_SID — optional sender pool. If absent, the route's Twilio number is used as the SMS sender.
- TWILIO_WEBHOOK_BASE_URL — public origin only, e.g. https://api.example.com; no path or query string.
- PHONE_WEBHOOK_ALLOW_UNSIGNED=true — local development only, and only when NODE_ENV is not production.
- TWILIO_PHONE_ROUTES_JSON — route list described above.

The Twilio number used as the sender must support SMS to the destination country. US application-to-person messaging may require A2P 10DLC registration or other sender registration depending on the number type and traffic.

## Local development

1. Leave PHONE_PROVIDER_MODE=mock.
2. Set PHONE_WEBHOOK_ALLOW_UNSIGNED=true only in a local, non-production environment.
3. Add a synthetic route to TWILIO_PHONE_ROUTES_JSON.
4. Expose the API through an HTTPS development tunnel if testing real Twilio webhooks.
5. Do not use real customer data in development.

Mock mode does not send a real SMS. The unit tests validate routing, TwiML generation, signature calculation, and duplicate-event handling.

## Important production gaps

This is an initial integration slice, not a production-ready phone service:

- Route configuration is loaded from environment JSON, not PostgreSQL or an authenticated tenant-admin workflow.
- Duplicate-call protection is process-local memory. It does not survive restarts or coordinate multiple API instances.
- A durable event/outbox table and retry worker are required to avoid losing or duplicating texts around provider timeouts.
- The current slice sends the initial missed-call SMS only. Two-way AI SMS conversation, lead qualification, emergency escalation, calendar booking, quote follow-ups, review requests, and owner reports are subsequent milestones.
- Twilio's built-in STOP filtering applies to standard long-code and toll-free messaging, but opt-out scope is sender-specific. Keep sender configuration tenant-aware and do not bypass provider opt-out controls.
- The signature validator implements Twilio's standard form-webhook HMAC-SHA1 calculation and checks the complete received form parameter set. Twilio recommends its official SDK validation helpers for production integrations; adopt the SDK validator when the dependency and lockfile can be installed and tested together.
- Add rate limiting, monitoring, alerting, authentication for customer-facing configuration, tenant isolation, retention policies, and security review before production.

Never expose Twilio credentials in the frontend, logs, screenshots, or repository.
