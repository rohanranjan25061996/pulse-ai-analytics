# Pulse

Pulse is a product analytics platform built with Next.js, NestJS, PostgreSQL, Prisma, Redis, and BullMQ. It supports authenticated workspaces and projects, server-side event ingestion, analytics dashboards, and batched real-time activity.

🚀 Live Demo

Open Pulse Analytics

Try the live application on your desktop or scan the QR code below to open it on your mobile device.

<p align="center">   <a href="https://pulseweb-production-7d2c83a2.up.railway.app/">     <img src="docs/assets/pulse-live-qr.png" alt="Scan to open Pulse Analytics" width="220" />   </a>   <br />   <strong>Scan to explore Pulse on mobile</strong> </p>

## Features

- GitHub OAuth sign-in, organizations, projects, roles, and email-bound invitations.
- Project ingestion keys, a server-side TypeScript SDK, event validation, idempotency, and rate limits.
- PostgreSQL event storage, daily aggregates, and 90-day raw event and visitor-identity retention.
- Project-scoped overview, event explorer, user profiles, live activity, saved funnels, retention cohorts, configurable user segments, saved reports, and virtualized user lists.
- CSV export, an approximate country-level activity map, team role management, audit logs, notification preferences, and queue replay controls.
- Immutable event schema versions with optional property/type validation.
- Authenticated Socket.IO project subscriptions with Redis-backed event batching.
- Analytics questions with explainable results. Optional OpenAI intent classification maps questions to supported metrics and periods; Pulse calculates all analytics from its own database. Event records and results are not sent to OpenAI.
- Demo mode when authentication and database credentials are not configured.

Device, browser, platform, session, and country analytics require applications to send those optional event fields. Pulse does not infer location from IP addresses. The geographic visualization uses approximate country centroids, not precise user locations.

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
  schemaVersion: 1,
  userId: "user-123",
  sessionId: "session-456",
  platform: "web",
  properties: { plan: "starter" },
});
```

Optional context includes `sessionId`, `platform`, `browser`, `deviceType`, and uppercase two-letter `country`. Supply only fields your application can collect accurately.

Owners and admins can register immutable event schemas in the authenticated API under `/analytics/projects/:projectId/schemas`. Event names and versions are retained with each event; schema registration is optional, but when a schema version exists for an event name, ingestion validates required properties and their declared types.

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

## Remaining production work

See [Production deployment setup](./docs/deployment.md) for the Vercel and Railway configuration and rollout sequence.

The local product now includes the workflows above. These capabilities still need production-grade integrations or further completion:

- Notification preferences are stored, but email/in-app delivery channels are not integrated.
- CSV exports are limited to 50,000 rows per request; large-scale exports still need background jobs and resumable pagination. User-table virtualization is implemented; other large tables and chart downsampling need further work.
- Local PostgreSQL backup rotation is provided, but production encrypted/off-site backup retention, restore drills, and key recovery remain deployment responsibilities.
- CSP currently permits inline scripts/styles for Next.js compatibility. Tighten this with a nonce-based policy before production deployment.
- Security headers, same-origin checks for cookie-authenticated writes, ingestion/analytics rate limits, readiness probes, queue replay, and draft SLO/incident guidance are implemented. They still need independent security review, production monitoring/alerting, hardened deployment configuration, and broader abuse/load testing.
- Production-grade privacy governance, legal review, end-to-end browser coverage, accessibility review, and operational incident exercises remain outstanding.

See [Privacy and operations](./docs/privacy-and-operations.md) for the current event-handling policy, retention boundaries, backup procedure, security controls, queue operations, and incident-response guidance. Pulse is not yet production-ready for real customer data.
