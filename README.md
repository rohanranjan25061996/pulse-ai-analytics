# Pulse — AI Analytics Platform

Pulse is a local-development foundation for a SaaS product analytics platform. It currently includes a Next.js dashboard with demo metrics, a NestJS API with health and demo analytics endpoints, a PostgreSQL/Prisma domain schema, Redis/PostgreSQL Compose configuration, and shared TypeScript contracts.

> **Current status:** the dashboard and API run locally using demo data. The API does not yet read or write analytics data from PostgreSQL, Redis is not yet connected to the application, and authentication, authorization, tenant isolation, event ingestion, and production controls are not implemented. Do not use this starter with real customer data or expose it publicly.

## Requirements

- Node.js 22 (the version is specified in `.nvmrc`; `nvm use` selects it)
- npm 10+
- Docker Desktop for PostgreSQL/Redis and Prisma migrations
- Git

## Local development

From the repository root:

```bash
nvm use
npm install
cp .env.example .env
```

The API reads the root `.env`; Prisma commands run from the API workspace and also need its environment file:

```bash
cp .env.example apps/api/.env
```

To enable GitHub sign-in, copy the template for the web app and fill in the Auth.js and GitHub OAuth values:

```bash
cp .env.example apps/web/.env.local
```

Generate `AUTH_SECRET` with `openssl rand -base64 32`. Create a GitHub OAuth App with callback URL `http://localhost:3000/api/auth/callback/github`, then set `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`. `DATABASE_URL` must be available to the web app for Auth.js sessions. Until all three auth values are set, the app remains in local demo mode. Never commit these environment files.

### Run the demo without a database

The current dashboard and demo API endpoints do not require PostgreSQL or Redis:

```bash
npm run dev
```

Open:

- Dashboard: http://localhost:3000
- API health: http://localhost:4000/health
- Demo analytics: http://localhost:4000/analytics/overview

`npm run dev` starts both the web app and API. Do not start it in multiple terminals; that can cause `EADDRINUSE` errors on ports 3000 or 4000.

### Start local infrastructure and prepare the database

Install and start Docker Desktop first, then run:

```bash
docker compose up -d
npm run db:generate
npm run db:migrate
npm run db:seed
```

PostgreSQL is exposed on port 5432 and Redis on port 6379. The initial Prisma schema and migration define organizations, users, memberships, projects, and analytics events. The current demo API still returns in-memory sample metrics.

Stop the infrastructure with:

```bash
docker compose down
```

## Useful commands

```bash
npm run dev
npm run build
npm run typecheck
npm run lint
npm test
npm audit
npm run db:generate
npm run db:migrate
npm run db:seed
docker compose logs -f postgres
```

## Repository structure

```text
apps/
  web/       Next.js App Router dashboard and API client
  api/       NestJS REST and Socket.IO API
packages/
  shared/    Browser/API TypeScript contracts; no server secrets or runtime dependencies
```

## Architecture

### Current development topology

```text
Browser
  |
  v
Next.js App Router (apps/web :3000)
  | REST fetch / Socket.IO client
  v
NestJS API (apps/api :4000)
  | Prisma schema and migration (data access not yet wired into endpoints)
  v
PostgreSQL (:5432)

Redis (:6379) is reserved for future cache, rate limits, and queue coordination.
```

### Boundaries

- `apps/web`: presentation, route composition, client interaction, and API consumption.
- `apps/api`: HTTP/WebSocket transport, request validation, and domain services.
- `packages/shared`: contracts shared by browser and API. Keep it free of server-only secrets and runtime dependencies.

### Target event and analytics flow

1. An SDK or server-side integration submits an event to an authenticated ingestion endpoint.
2. The API validates the event envelope and tenant/project credentials.
3. The event is accepted into a durable queue; expensive aggregation does not run synchronously in the ingestion request.
4. Workers validate/enrich and persist events in partitioned storage.
5. Aggregation jobs update query-friendly rollups.
6. Dashboard queries use tenant-scoped aggregates. WebSocket events invalidate or increment visible metrics.
7. The AI assistant receives only the minimum tenant-authorized aggregate context needed to answer a question.

### Production decisions still required

- Tenant and project identity model, API-key lifecycle, and RBAC.
- Event schema versioning, idempotency, quotas, and retention.
- Queue selection, retry policy, and dead-letter strategy.
- PostgreSQL partitioning or an analytical store when event volume justifies it.
- Redis use cases, cache invalidation, and distributed rate limiting.
- Observability, SLOs, backup/restore, and incident response.

## Implementation roadmap

### Milestone 1 — Foundation (current repository)

- [x] Monorepo and TypeScript configuration.
- [x] Next.js dashboard shell and responsive layout.
- [x] NestJS API health and demo analytics endpoints.
- [x] PostgreSQL/Redis local infrastructure configuration.
- [x] Prisma domain schema and initial migration foundation.
- [x] Shared API contracts.
- [x] GitHub Actions quality workflow and initial API controller tests.

### Milestone 2 — Real product data

- [ ] Complete organization, user, membership, and project model workflows.
- [x] Secure authentication and session lifecycle foundation (GitHub OAuth and PostgreSQL sessions; authorization is still pending).
- [ ] RBAC guards and tenant-isolation tests.
- [ ] Project-scoped ingestion API and SDK.
- [ ] Event validation, idempotency, quotas, and retention.
- [ ] Durable worker/queue and aggregation pipeline.
- [ ] Replace demo metrics with real dashboard queries.

### Milestone 3 — Analytics experience

- [ ] Event explorer with server-side filtering and pagination.
- [ ] Funnels, retention, cohorts, and user profiles.
- [ ] Saved reports and dashboard builder.
- [ ] CSV export with background jobs.
- [ ] WebSocket subscriptions backed by persisted events.
- [ ] Large-table virtualization and chart downsampling.

### Milestone 4 — AI assistant

- [ ] Authenticated, server-only AI service.
- [ ] Tool/function calls restricted to approved analytics queries.
- [ ] Tenant-scoped query planner and output validation.
- [ ] Prompt-injection controls and data minimization.
- [ ] Usage budgets, rate limits, audit trail, and evaluation set.
- [ ] Streaming responses and user feedback.

### Milestone 5 — Production operations

- [ ] Unit, integration, contract, and Playwright E2E coverage.
- [ ] Accessibility audit and keyboard navigation.
- [ ] Sentry and structured server logs.
- [ ] CI quality gates, dependency scanning, and secret scanning.
- [ ] Deployment environments and managed secrets.
- [ ] Database backups, restore drill, and migration policy.
- [ ] Load tests and documented SLOs.

## Security baseline

This starter must not handle real customer data until the following controls are implemented and reviewed:

- Keep secrets in server environment variables or a managed secret store.
- Never expose database, Redis, or AI credentials to browser bundles.
- Require authentication and tenant-scoped authorization on every customer-data endpoint.
- Validate all external input with explicit schemas and size limits.
- Apply rate limits and abuse controls to ingestion and AI endpoints.
- Use secure, HttpOnly, SameSite cookies for browser sessions.
- Configure CSRF protections for the chosen cookie/auth architecture.
- Encode output, avoid unsafe HTML rendering, and use a strict Content Security Policy.
- Restrict CORS to known application origins.
- Redact tokens, personal data, and prompts from logs.
- Encrypt transport and managed storage; define retention and deletion policies.
- Add dependency scanning, secret scanning, and security tests to CI.

## Environment and secrets

`.env.example` contains local development settings. Copy it to the root `.env` and `apps/api/.env` as shown above. Real `.env` files are ignored by Git; never commit them. Configure production credentials in a managed secret store.

Auth.js uses GitHub OAuth with PostgreSQL-backed sessions. The web dashboard requires a valid session when all auth settings are configured; the NestJS `GET /auth/session` endpoint verifies the same session cookie against PostgreSQL. The current analytics route contains demo data and is intentionally not tenant-scoped; do not treat authentication as production readiness.

Set `OPENAI_API_KEY` only on the server when an AI service is implemented. Never expose it via a `NEXT_PUBLIC_` variable or browser code. AI endpoints must remain disabled until authentication, tenant-scoped data access, rate limiting, request validation, and usage controls exist.

## GitHub setup

The configured remote is `https://github.com/rohanranjan25061996/pulse-ai-analytics.git`. To push changes, ensure your GitHub credentials are configured and the repository is accessible to your account. Never commit `.env` files.
