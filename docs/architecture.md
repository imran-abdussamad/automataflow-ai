# Architecture

## Runtime boundaries
1. Web application presents operator-facing views and intake surfaces.
2. NestJS API is the trust boundary: it authenticates requests, validates payloads, applies organisation permissions, persists records, and invokes n8n.
3. n8n orchestrates asynchronous workflows. It is not the public application API; protect its editor.
4. PostgreSQL is the intended source of truth for organisations, phone routes, calls, leads, messages, appointments, workflow runs, and audit events.
5. AI provider adapter isolates model-specific calls. Mock mode is the default and must remain deterministic in tests.
6. Twilio delivers inbound Voice webhooks and outbound SMS. The phone module supports a dedicated-number route (Twilio dials the roofer and reports the dial outcome) and an existing-number route (the roofer's carrier conditionally forwards an unanswered call to Twilio).

## Workflow contract
Authenticated trigger or verified provider webhook → schema validation → idempotency check → persist event → process → approval/escalation gate when required → execute allowed action → verify result → persist outcome.

## Organisation isolation
Every tenant-owned record carries an organisation identifier. API queries must scope by the authenticated organisation. Enable and test database row-level security before multi-tenant production use.

## Phone integration boundaries
The current first slice uses environment-configured phone routes and process-local idempotency only. It can demonstrate both routing modes, but it is not yet suitable for multiple production tenants or multiple API instances. Replace the route registry and in-memory idempotency store with PostgreSQL-backed tenant records and a durable outbox before onboarding customers.

## Failure handling
Use bounded retries with backoff for transient failures, terminal failure state after exhausted retries, correlation IDs across API and n8n, and redacted structured logs. A durable outbox is required to reconcile ambiguous SMS provider timeouts without silently losing or duplicating customer messages.

## Human oversight
Urgent active-leak enquiries must be escalated to a human rather than treated as an AI diagnosis. AI responses are advisory and must not promise inspection availability until the calendar booking has been confirmed.
