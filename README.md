# Pulse — AI Analytics Platform

Pulse is a local-development foundation for a SaaS product analytics platform. It currently includes a Next.js dashboard with demo metrics, a NestJS API with health and demo analytics endpoints, a PostgreSQL/Prisma domain schema, Redis/PostgreSQL Compose configuration, and shared TypeScript contracts.

> **Current status:** Milestone 2 is implemented: GitHub OAuth sessions, organizations/projects and roles, email-bound manual invitations, hashed project ingestion keys, a server-side SDK, Redis/BullMQ event ingestion, PostgreSQL event storage and daily aggregates, 90-day raw-event retention, and project-scoped live dashboard queries. Demo mode remains available without credentials. CI is configured to apply migrations and run PostgreSQL/Redis-backed integration tests; local execution of those tests requires PostgreSQL and Redis. This is not yet production-ready for real customer data.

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

Demo dashboard and health/demo API endpoints work without PostgreSQL or Redis. Auth.js login, organization/project workflows, live analytics, and ingestion require PostgreSQL; ingestion also requires Redis and the worker:

```bash
npm run dev
```

Open:

- Dashboard: http://localhost:3000
- API health: http://localhost:4000/health
- Demo analytics: http://localhost:4000/analytics/overview
- Sign-in: http://localhost:3000/sign-in (GitHub OAuth must be configured)

`npm run dev` starts both the web app and API. Do not start it in multiple terminals; that can cause `EADDRINUSE` errors on ports 3000 or 4000.

### Start local infrastructure and prepare the database

Install and start Docker Desktop first, then run:

```bash
docker compose up -d
npm run db:generate
npm run db:migrate
npm run db:seed
```

PostgreSQL is exposed on port 5432 and Redis on port 6379. Apply all migrations and seed the local database with the commands above. Run the authenticated app and queue worker in separate terminals:

```bash
# Terminal 1: web and API
npm run dev

# Terminal 2: Redis-backed event worker
npm run worker
```

GitHub OAuth and `AUTH_SECRET` must be configured in `apps/web/.env.local` for sign-in and live mode. Auth.js uses PostgreSQL sessions; the first sign-in provisions a personal organization with OWNER membership.

The worker is required to persist accepted ingestion jobs and update analytics. If it is stopped, events remain queued until it resumes. Redis enforces a 1,000-event/project/minute quota. Raw events and daily visitor identities are cleaned up after 90 days; daily aggregates remain.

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
npm run db:migrate:deploy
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
  sdk/       Server-side @pulse/sdk event ingestion client
```

## Architecture

### Current development topology

```text
Browser
  |
  v
Next.js App Router (apps/web :3000)
  | REST fetch with Auth.js session cookie
  v
NestJS API (apps/api :4000)
  | Prisma tenant-scoped queries / Redis-backed ingestion queue
  v
PostgreSQL (:5432) <--- analytics worker ---> Redis/BullMQ (:6379)
       ^                                          ^
       |                                          |
 persisted events and daily aggregates       SDK ingestion jobs
```

### Boundaries

- `apps/web`: presentation, route composition, client interaction, and API consumption.
- `apps/api`: HTTP/WebSocket transport, request validation, and domain services.
- `packages/shared`: contracts shared by browser and API. Keep it free of server-only secrets and runtime dependencies.

### Event and analytics flow

1. A server-side SDK sends an event with a project key and matching idempotency header to `POST /ingest/events`.
2. The API validates payload size, timestamp, revenue, event ID, key, and per-project quota.
3. BullMQ accepts the event; the independent worker persists it idempotently and updates daily event, visitor, signup, and revenue aggregates.
4. Authenticated dashboard requests are scoped to projects belonging to an organization where the user is a member.
5. A daily worker job deletes raw events and daily visitor identities older than 90 days.

Example SDK usage (keep the ingestion key on a server; never expose it in browser code):

```ts
import { PulseClient } from "@pulse/sdk";

const pulse = new PulseClient(process.env.PULSE_INGESTION_KEY!);
await pulse.track({
  eventName: "signup_completed",
  userId: "user-123",
  properties: { plan: "starter", revenue: 19.5 },
});
```

Key management routes are under `/organizations/:organizationId/projects/:projectId/keys`; the raw key is returned only when created and only its SHA-256 hash is stored. Invitation creation/listing/revocation is under `/organizations/:organizationId/invitations`; invitation links are manually shared, email-bound, single-use, and expire after seven days.

### Production work still required

- Privacy/PII policy, event schema versioning, data deletion/export, and retention for backups.
- CSRF/CSP/security-header review, hardened deployment configuration, and broader abuse controls.
- Queue dead-letter/replay operations, observability, SLOs, and incident response.
- PostgreSQL partitioning or analytical storage when event volume justifies it.
- Backups, restore drills, load tests, deployment environments, and end-to-end browser coverage.

## Implementation roadmap

### Milestone 1 — Foundation (current repository)

- [x] Monorepo and TypeScript configuration.
- [x] Next.js dashboard shell and responsive layout.
- [x] NestJS API health and demo analytics endpoints.
- [x] PostgreSQL/Redis local infrastructure configuration.
- [x] Prisma domain schema and initial migration foundation.
- [x] Shared API contracts.
- [x] GitHub Actions quality workflow and initial API controller tests.

### Milestone 2 — Real product data (implemented; DB/Redis integration is CI-configured)

- [x] Organization, user, membership, and project model foundation.
- [x] Secure authentication and session lifecycle foundation (GitHub OAuth and PostgreSQL sessions; deploy configuration is pending).
- [x] Create a personal organization and OWNER membership for first-time sign-ins.
- [x] Organization membership guards and basic role checks.
- [x] Organization/project lifecycle, invitations, and tenant-isolation checks.
- [x] Project-scoped ingestion API and server-side SDK.
- [x] Event validation, idempotency, quotas, and 90-day raw-event retention.
- [x] Durable worker/queue and daily aggregation pipeline.
- [x] Project-scoped live dashboard queries, retaining demo mode when auth is not configured.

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

Milestone 2 implements baseline authentication and tenant membership checks, validated event input, project-key hashing/revocation, queue quotas, and raw-event retention. It is not a security certification or production-readiness guarantee. Before using real customer data, review and implement:

- Keep secrets in server environment variables or a managed secret store.
- Never expose database, Redis, or AI credentials to browser bundles.
- Require authentication and tenant-scoped authorization on every customer-data endpoint; keep public demo and key-authenticated ingestion routes intentionally separate.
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

Auth.js uses GitHub OAuth with PostgreSQL-backed sessions. On first sign-in, a personal organization is created and the user is assigned the OWNER role. Organization and project operations enforce membership and role checks. `GET /analytics/overview` remains a public demo endpoint; live analytics are available at `GET /analytics/projects/:projectId/overview` and require a session plus project membership. Event ingestion uses a project key rather than a user session.

Set `OPENAI_API_KEY` only on the server when an AI service is implemented. Never expose it via a `NEXT_PUBLIC_` variable or browser code. AI endpoints must remain disabled until authentication, tenant-scoped data access, rate limiting, request validation, and usage controls exist.

## GitHub setup

The configured remote is `https://github.com/rohanranjan25061996/pulse-ai-analytics.git`. To push changes, ensure your GitHub credentials are configured and the repository is accessible to your account. Never commit `.env` files.
