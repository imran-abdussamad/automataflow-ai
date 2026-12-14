# Architecture

## Runtime boundaries
1. Web application presents operator-facing views and intake surfaces.
2. NestJS API is the trust boundary: it authenticates requests, validates payloads, applies organisation permissions, persists records, and invokes n8n.
3. n8n orchestrates asynchronous workflows. It is not the public application API; protect its editor.
4. PostgreSQL is the source of truth for organisations, phone routes, call events, and SMS outbox jobs. Further product records will extend this schema.
5. AI provider adapter isolates model-specific calls. Mock mode is the default and must remain deterministic in tests.
6. Twilio delivers inbound Voice webhooks and outbound SMS. The phone module supports a dedicated-number route (Twilio dials the roofer and reports the dial outcome) and an existing-number route (the roofer's carrier conditionally forwards an unanswered call to Twilio).

## Workflow contract
Verified provider webhook → schema validation → persistent event/outbox transaction → asynchronous provider action → persist delivery outcome → bounded retry or dead-letter state.

## Organisation isolation
Every tenant-owned record carries an organisation identifier. Phone-number routing is unique and resolves to one organisation. Authenticated customer-facing queries must always scope by the authenticated organisation. Enable and test database row-level security before multi-tenant production use.

## Phone integration boundaries
Phone routes are loaded from PostgreSQL. Incoming calls and dial outcomes are persisted in phone_calls. Missed-call texts are written to sms_outbox in the same transaction as the missed-call event. The worker claims messages with row locks and SKIP LOCKED so multiple API replicas do not claim the same queued row concurrently.

## Failure handling
The outbox uses a two-minute processing lease, a bounded five-attempt retry policy, exponential backoff, and a dead-letter state. A provider timeout can leave delivery ambiguous: the provider may have accepted the message even if the API did not receive the response. Reconcile provider status before retrying such cases if strict duplicate prevention is required.

## Human oversight
Urgent active-leak enquiries must be escalated to a human rather than treated as an AI diagnosis. AI responses are advisory and must not promise inspection availability until the calendar booking has been confirmed.
