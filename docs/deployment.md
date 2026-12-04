# Production deployment setup

This repository supports a Vercel-hosted web app and Railway-hosted API, worker, PostgreSQL, and Redis. No live provider project, domain, or production secrets are configured in this repository; deployment requires the account owner to complete the provider setup below.

## Railway services

Create one Railway project with PostgreSQL and Redis, then add two application services connected to this repository:

1. **API**: set the service root directory to the repository root (`/`) so Railway can see the npm workspace manifests and root `Dockerfile`. Keep the Dockerfile's default start command. Set the health check path to `/health`. Set a pre-deploy command to `npm run db:migrate:deploy --workspace=@pulse/api`. If using Railpack instead of the Dockerfile, set the start command to `npm start` from the repository root; the root package script delegates to `@pulse/api`.
2. **Worker**: use the same source, root directory, and Dockerfile. Override the start command to `node apps/api/dist/worker.js`. Do not deploy the worker until the API's migration step has succeeded.

Set these variables on both Railway application services:

- `DATABASE_URL`: Railway's private PostgreSQL connection URL.
- `REDIS_URL`: Railway's private Redis connection URL.
- `WEB_ORIGIN`: the exact production Vercel origin, including `https://` and no trailing slash.
- `NODE_ENV=production`

Railway supplies `PORT` to the API. The application binds to it and keeps `API_PORT` as the local-development fallback. After the worker is healthy, check the API's `/health/ready` endpoint; `/health` is intentionally used for the API service liveness check because readiness also depends on the worker heartbeat.

## Vercel web project

Import the same GitHub repository as a separate Vercel project. Set the project root directory to `apps/web` and enable inclusion of source files outside that directory. Set the install command to `cd ../.. && npm ci` and the build command to `cd ../.. && npm run db:generate && npm run build --workspace=@pulse/web`. This installs the npm workspaces from the repository root, generates Prisma Client for the Auth.js adapter, and builds the Next.js app from its workspace. Set the build-time `NEXT_PUBLIC_API_URL` to the public HTTPS API origin from Railway.

For Railway's `@pulse/web` service, keep the root directory `/`, set the Dockerfile path to `/Dockerfile.web`, and clear custom build and start commands so Railway uses the Dockerfile's build and `CMD`. The Dockerfile builds the app and verifies `.next/BUILD_ID` in the same image that runs `next start`. Make sure `NEXT_PUBLIC_API_URL` is set in the web service so Railway provides it during the Docker build.

Set the following server-side Vercel environment variables for Production:

- `DATABASE_URL`: a TLS-protected PostgreSQL connection URL reachable from Vercel. Do not use Railway's private-only hostname; the Next.js app's Auth.js adapter needs database access. Use a provider-supported pooler for serverless traffic where available.
- `AUTH_SECRET`: a newly generated, strong production-only secret.
- `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`: production GitHub OAuth app credentials.
- `AUTH_URL`: the exact production Vercel origin, if required by the Auth.js deployment configuration.
- `NEXT_PUBLIC_API_URL`: the public HTTPS API origin. This value is embedded in the web build, so redeploy after changing it.

Set the GitHub OAuth callback URL to `https://<production-web-domain>/api/auth/callback/github`. Do not reuse local OAuth credentials or commit any production secret. If Vercel's database URL is distinct from Railway's private URL, use the same database and schema through its supported public TLS endpoint or a managed connection pooler.

## Initial rollout and checks

1. Create the production services and secrets without enabling public traffic.
2. Confirm PostgreSQL backups and a tested restore path; take a pre-migration backup.
3. Deploy the API first and verify the database migration succeeds.
4. Deploy the worker and confirm its heartbeat appears in `/health/ready`.
5. Deploy the web app with its production OAuth callback and API origin configured.
6. Smoke-test sign-in, project access, SDK ingestion, live activity, data export, and the readiness endpoint before directing users to the production domain.

This deployment configuration does not by itself certify the service for customer data. The current [privacy and operations guide](./privacy-and-operations.md) records remaining production work, including a nonce-based CSP, independent security review, monitoring/alerting, abuse/load testing, and production backup/restore drills. Complete those controls and applicable privacy/legal review before onboarding real customers.
