# AutomataFlow AI

AI-powered missed-call recovery and inspection booking for roofing contractors.

## One promise

Every missed lead receives a reply in under 60 seconds and is guided towards booking an inspection. Actual delivery time depends on carrier, provider, and platform availability; bookings depend on customer choice and calendar availability.

## MVP

- Missed-call text-back (initial SMS delivery and persistent outbox implemented).
- Two-way inbound/outbound SMS conversations with PostgreSQL history and duplicate-webhook protection.
- Rules-first roofing lead qualification: damage type, urgency, active leak, and property address.
- Human-handoff flag for qualified leads and active leaks; notifications and calendar booking are next milestones.
- Google Calendar inspection booking.
- Quote follow-up sequences that stop when the customer replies.
- Review request after a job is marked complete.
- Weekly owner summary: leads, response time, and booked inspections.

## Phone routing

The phone integration supports two routing modes:

1. Dedicated AutomataFlow number: Twilio answers the inbound call, dials the roofer, and sends a missed-call text when the dial attempt is unanswered, busy, failed, or canceled.
2. Existing business number: the roofer's carrier conditionally forwards unanswered calls to a Twilio number. AutomataFlow sends the text without dialing the roofer again.

Both modes use the same verified webhook and recovery service. Phone routes, call outcomes, and SMS delivery jobs are stored in PostgreSQL. See docs/phone-integration.md for setup.

## Architecture

- Web: Next.js, React, TypeScript.
- API: NestJS, TypeScript.
- Phone: Twilio Voice and inbound/outbound Messaging webhooks and API.
- Database: PostgreSQL with startup migrations and a durable SMS outbox.
- Automation: self-hosted n8n Community Edition.
- Conversation engine: deterministic, rules-first qualification for free local testing; a production LLM provider is not connected yet.

## Free-first development

The phone workflow defaults to mock mode and does not send real calls or SMS until explicitly configured. Local development and automated tests can run without paid AI or telephony usage. PostgreSQL, Redis, and n8n can run locally through Docker Compose. Live phone numbers, SMS, registration, and hosting may incur costs.

## Security and production boundaries

- Never commit secrets or real customer data.
- Twilio webhooks must be signature-verified and served over HTTPS.
- Do not enable unsigned webhook requests in production.
- Use explicit customer consent, opt-out handling, and applicable messaging/telephony compliance.
- Database migrations run on API startup. Production requires DATABASE_URL and DATABASE_SSL=true.
- The outbox persists messages before delivery, uses row locks to coordinate API instances, and retries failed deliveries with bounded backoff. Ambiguous provider timeouts can still produce an at-least-once delivery risk; reconcile provider status before claiming exactly-once SMS delivery.
- Phone-route provisioning is currently an operator SQL task; authenticated tenant administration is a later milestone.
- Add authentication, tenant authorization, database row-level security, rate limits, monitoring, audit logging, retention policies, and security review before onboarding real businesses.

## Project status

The active product direction is roofing lead recovery. Both phone routing modes, PostgreSQL call and SMS persistence, durable outbound delivery, inbound SMS conversations, customer opt-out handling, and rules-first roofing qualification are implemented. Human notifications, production LLM integration, Google Calendar booking, quote follow-up, reviews, and owner reporting remain subsequent milestones.
