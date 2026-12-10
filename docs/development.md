# Development guide

## Prerequisites
- Node.js 20+
- pnpm 10+
- Docker Engine / Docker Desktop for local n8n and PostgreSQL
- GitHub account

## Initial setup
1. Clone the repository.
2. Copy .env.example to .env.
3. Replace placeholder secrets locally; never commit .env.
4. Install dependencies with pnpm install.
5. Start infrastructure after the Compose configuration is added.

## Phone-first workflow
Use GitHub Codespaces from a mobile browser for editing and terminal work. Keep sessions short to conserve included monthly quota. Never put secrets in source files, screenshots, commits, or public issues.

## Test policy
Every module must include deterministic mock-mode tests. External AI providers and live integrations are opt-in and must use synthetic data during testing.
