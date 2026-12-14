# AutomataFlow AI

AI-powered missed-call recovery and inspection booking for roofing contractors.

## One promise

Every missed lead receives a reply in under 60 seconds and is guided towards booking an inspection. Actual delivery time depends on carrier, provider, and platform availability; bookings depend on customer choice and calendar availability.

## MVP

- Missed-call text-back (initial SMS delivery implemented in the phone integration slice).
- Two-way SMS AI conversation (next milestone).
- Roofing lead qualification: damage type, address, roof age, and urgency.
- Priority escalation for active leaks.
- Google Calendar inspection booking.
- Quote follow-up sequences that stop when the customer replies.
- Review request after a job is marked complete.
- Weekly owner summary: leads, response time, and booked inspections.

## Phone routing

The phone integration supports two routing modes:

1. Dedicated AutomataFlow number: Twilio answers the inbound call, dials the roofer, and sends a missed-call text when the dial attempt is unanswered, busy, failed, or canceled.
2. Existing business number: the roofer's carrier conditionally forwards unanswered calls to a Twilio number. AutomataFlow sends the text without dialing the roofer again.

Both modes use the same webhook and recovery service. Setup instructions are in docs/phone-integration.md.

## Architecture

- Web: Next.js, React, TypeScript.
- API: NestJS, TypeScript.
- Phone: Twilio Voice webhooks and Messaging API.
- Database target: PostgreSQL.
- Automation: self-hosted n8n Community Edition.
- AI: provider adapter with deterministic mock mode by default.

## Free-first development

The phone workflow defaults to mock mode and does not send real calls or SMS until explicitly configured. Local development and automated tests can run without paid AI or telephony usage. Live phone numbers, SMS, registration, and hosting may incur costs.

## Security and production boundaries

- Never commit secrets or real customer data.
- Twilio webhooks must be signature-verified and served over HTTPS.
- Do not enable unsigned webhook requests in production.
- Use explicit customer consent, opt-out handling, and applicable messaging/telephony compliance.
- Phone route configuration and webhook idempotency are currently prototype-level in-memory/environment configuration. Replace them with PostgreSQL-backed tenant records and a durable outbox before production.
- Configure retries, delivery reconciliation, rate limits, authentication, tenant isolation, audit logging, and monitoring before onboarding real businesses.

## Project status

The active product direction is roofing lead recovery. The first phone integration slice supports both dedicated-number and existing-number conditional-forwarding flows. The wider SMS conversation, booking, quote follow-up, review, and owner reporting workflows are subsequent milestones.
