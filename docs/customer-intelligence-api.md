# Customer Intelligence API (development prototype)

All routes use the global prefix `/api/v1`.

## Add a knowledge document

`POST /api/v1/knowledge-base/documents`

```json
{
  "organisationId": "demo-company",
  "title": "Subscription access support",
  "content": "If a customer has paid but cannot access a subscription, support must verify the payment and account status before changing access.",
  "tags": ["subscription", "payment", "access"]
}
```

## List knowledge documents

`GET /api/v1/knowledge-base/documents?organisationId=demo-company`

## Analyze a customer enquiry

`POST /api/v1/automations/customer-enquiries/analyze`

Send the existing enquiry payload: `organisationId`, `customerName`, `email`, and `message`. The response includes a deterministic mock analysis, matching knowledge source IDs, a suggested reply, and an approval ID. The draft is not sent to the customer.

## List approvals

`GET /api/v1/approvals?organisationId=demo-company&status=pending`

## Review a draft

`POST /api/v1/approvals/{approvalId}/review`

```json
{
  "organisationId": "demo-company",
  "decision": "approved",
  "reviewerNote": "Verified against the support policy."
}
```

Approval records an internal review decision only. It does not send an email or perform an external action.

## Prototype limitations and production requirements

- Knowledge documents and approval records are held in process memory and disappear when the API restarts. PostgreSQL persistence is required before real use.
- Retrieval uses simple keyword overlap, not embeddings or semantic search.
- The mock provider uses deterministic rules, not a live language model.
- These endpoints currently accept an organisation ID from the request. This is not authentication or tenant isolation. Add authenticated identity, server-derived organisation membership, authorization, rate limiting, audit logging, and database row-level security before exposing any endpoint publicly.
- Never upload real customer personal data to this prototype.
