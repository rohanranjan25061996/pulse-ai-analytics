# Pulse

Pulse is a product analytics platform built with Next.js, NestJS, PostgreSQL, Prisma, Redis, and BullMQ. It supports authenticated workspaces and projects, server-side event ingestion, analytics dashboards, and batched real-time activity.

## Features

- GitHub OAuth sign-in, organizations, projects, roles, and email-bound invitations.
- Project ingestion keys, a server-side TypeScript SDK, event validation, idempotency, and rate limits.
- PostgreSQL event storage, daily aggregates, and 90-day raw event and visitor-identity retention.
- Project-scoped overview, event explorer, user profiles, live activity, saved funnels, retention cohorts, and preset user segments.
- Authenticated Socket.IO project subscriptions with Redis-backed event batching.
- Analytics questions with explainable results. Optional OpenAI intent classification maps questions to supported metrics and periods; Pulse calculates all analytics from its own database. Event records and results are not sent to OpenAI.
- Demo mode when authentication and database credentials are not configured.

Device, browser, platform, session, and country analytics require applications to send those optional event fields. Pulse does not infer location from IP addresses.

## Requirements

- Node.js 22 and npm 10+
- Docker Desktop
- Git

## Run locally

From the repository root:

```bash
nvm use
npm install
cp .env.example .env
cp .env.example apps/api/.env
cp .env.example apps/web/.env.local
docker compose up -d
npm run db:generate
npm run db:migrate
npm run db:seed
```

Configure GitHub OAuth in `apps/web/.env.local`:

- `AUTH_SECRET`: generate with `openssl rand -base64 32`.
- `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`: create a GitHub OAuth App with callback URL `http://localhost:3000/api/auth/callback/github`.

To enable OpenAI question-intent classification, optionally set `OPENAI_API_KEY` in the root `.env`. The model defaults to `gpt-4o-mini` and can be changed with `OPENAI_MODEL`. Without a key, the local deterministic parser remains available. Do not include personal or sensitive information in analytics questions.

Start the web app/API and the event worker in separate terminals:

```bash
# Terminal 1
npm run dev

# Terminal 2
npm run worker
```

Open the dashboard at <http://localhost:3000>. The API health endpoint is <http://localhost:4000/health>. Keep `.env` files private and never expose project ingestion keys in browser code.

## Track events with the SDK

The SDK package is `@pulse/sdk`. Use the ingestion key only in server-side code:

```ts
import { PulseClient } from "@pulse/sdk";

const pulse = new PulseClient(
  process.env.PULSE_INGESTION_KEY!,
  process.env.PULSE_API_URL ?? "http://localhost:4000",
);

await pulse.track({
  eventName: "signup_completed",
  userId: "user-123",
  sessionId: "session-456",
  platform: "web",
  properties: { plan: "starter" },
});
```

Optional context includes `sessionId`, `platform`, `browser`, `deviceType`, and uppercase two-letter `country`. Supply only fields your application can collect accurately.

## Common commands

```bash
npm run dev
npm run worker
npm run build
npm run typecheck
npm run lint
npm test
npm run db:generate
npm run db:migrate
npm run db:migrate:deploy
```

## Not implemented yet

The following product features and operational safeguards remain planned:

- Configurable user segments, saved reports, CSV export, large-table virtualization, and a geographic map.
- Fuller Help and Settings capabilities, including team-member role changes/removal, audit logs, and notifications.
- Privacy and PII policy, event schema versioning, data deletion/export, and retention policies for backups.
- CSRF, Content Security Policy (CSP), and security-header review; hardened deployment configuration; and broader abuse controls.
- Queue dead-letter and replay operations, observability, service-level objectives (SLOs), and incident response.
- Production readiness work such as backup/restore drills, load testing, deployment environments, and end-to-end browser coverage.

This project is not yet production-ready for real customer data. Review privacy, security, retention, and operational requirements before deployment.
