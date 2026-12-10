# AutomataFlow AI

An AI-powered business automation platform built around n8n, a TypeScript API, and a web dashboard.

## Product modules
- Customer Intelligence Agent: classifies enquiries, retrieves approved knowledge, drafts responses, and routes uncertain cases for human review.
- Recruitment Intelligence Agent: extracts structured CV information and prepares evidence-based candidate summaries for recruiter review. It does not make final hiring decisions.
- Business Operations Agent: classifies internal requests, routes tasks, requests approvals, and records execution outcomes.

## Architecture
- Web: Next.js, React, TypeScript
- API: NestJS, TypeScript
- Automation: self-hosted n8n Community Edition
- Database: PostgreSQL
- AI: provider adapter with deterministic mock mode by default; OpenAI and Anthropic integrations are opt-in

## Free-first development
The initial development path works without paid AI API calls. Mock mode provides deterministic responses for development and tests. Hosting free tiers have limits; this project does not promise permanent zero-cost production hosting.

## Security principles
- Never commit secrets or real customer/candidate data.
- Keep n8n editor access private and authenticated.
- Validate and authenticate inbound webhooks.
- Enforce organisation-level data isolation.
- Require human approval for sensitive or externally visible actions.
- Log correlation IDs and outcomes, not credentials or unnecessary personal data.

## Project status
Milestone 0: repository initialized.
Milestone 1: infrastructure and application foundation in progress.

See docs/architecture.md and docs/development.md.
