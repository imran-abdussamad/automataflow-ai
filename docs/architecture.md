# Architecture

## Runtime boundaries
1. Web application presents operator-facing views and intake surfaces.
2. NestJS API is the trust boundary: it authenticates requests, validates payloads, applies organisation permissions, persists records, and invokes n8n.
3. n8n orchestrates asynchronous workflows. It is not the public application API; protect its editor.
4. PostgreSQL is the source of truth for organisations, requests, messages, candidates, approvals, workflow runs, and audit events.
5. AI provider adapter isolates model-specific calls. Mock mode is the default and must remain deterministic in tests.

## Workflow contract
Authenticated trigger → schema validation → idempotency check → persist event → process → approval gate when required → execute allowed action → verify result → persist outcome.

## Organisation isolation
Every tenant-owned record carries an organisation identifier. API queries must scope by the authenticated organisation. Enable and test database row-level security before multi-tenant production use.

## Failure handling
Use bounded retries with backoff for transient failures, terminal failure state after exhausted retries, correlation IDs across API and n8n, and redacted structured logs.

## Human oversight
Uncertain or sensitive customer responses, all candidate decisions, and high-impact business operations require human review. AI outputs are advisory and should include evidence or source references where applicable.
