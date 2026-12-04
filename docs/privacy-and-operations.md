# Privacy, retention, and operations

This is the project's minimum handling policy for development and initial deployments. It is not legal advice or a substitute for a jurisdiction-specific privacy review, data processing agreements, or a customer-facing privacy notice.

## Event data and PII

- Send only data needed for product analytics. Use stable pseudonymous `userId` and `anonymousId` values; do not send names, email addresses, payment credentials, authentication tokens, or other direct identifiers in event properties.
- Pulse does not collect request IP addresses or derive country from IP. `country` is optional and must be an uppercase ISO 3166-1 alpha-2 code supplied by the integrating application.
- Treat user IDs and event properties as potentially identifying data. Restrict workspace membership and project API keys, and avoid sending sensitive values in analytics questions.
- OpenAI intent classification is optional. Only the question (after common email, UUID, IP, and phone-like string redaction) is sent for constrained intent classification. Event rows, identities, and numeric results stay in Pulse. Avoid including other sensitive information in a question.
- This policy does not promise automatic PII discovery or redaction for arbitrary event properties. Applications remain responsible for their event payloads.

## Schema and data lifecycle

- Events default to schema version `1`. A project owner or admin can register immutable event-name/version schemas with property types and required fields. Register a higher version for breaking changes; old versions remain valid for historical/replayed events.
- Raw analytics events and daily visitor identity hashes are removed after 90 days by the worker's scheduled retention job. Aggregated daily totals are retained while the project exists.
- Workspace owners/admins can export retained project events as CSV and export one user's retained events from the Users view. CSV exports are capped at 50,000 rows per request.
- Workspace owners/admins can delete an identity's retained events from the user profile. The operation removes matching events and visitor hashes and rebuilds affected daily aggregates. This deletion is irreversible and cannot remove copies already present in backups.
- Deleting a project or organization cascades to its analytics data. Database/account deletion workflows should be handled through the workspace owner and deployment operator until a self-service account-erasure workflow is provided.

## Backup policy

The local backup helper creates a PostgreSQL custom-format dump in `.backups/` with owner-only permissions and prunes only Pulse backup files older than `BACKUP_RETENTION_DAYS` (default 30):

```bash
export DATABASE_URL='postgresql://...'
BACKUP_RETENTION_DAYS=30 ./scripts/backup-postgres.sh
```

Install the PostgreSQL client tools (`pg_dump`) first. The helper is for local/dev backup rotation; it is not an off-site or encrypted production backup system. Production operators must configure encrypted, access-controlled backups in their storage provider, retain them for a documented period, include database and key-management recovery procedures, and test restore drills. Backups can contain personal data and must be protected accordingly.

## Security controls and deployment

- Authenticated API writes with an Auth.js session cookie require a matching `Origin` (or same-origin `Referer`) against `WEB_ORIGIN`. API-key ingestion is not cookie-authenticated and uses project-key authentication.
- The API and Next.js app emit CSP and baseline browser security headers. The web CSP allows inline scripts/styles for the current Next.js app and must be tightened with a nonce-based policy before production use.
- Configure a single trusted `WEB_ORIGIN`, HTTPS, secure Auth.js cookies, strong managed `AUTH_SECRET`, TLS for PostgreSQL/Redis, least-privilege database credentials, secret rotation, and restricted network ingress. Set `TRUST_PROXY=true` only when deployed behind a controlled TLS-terminating proxy.
- Ingestion is limited to 1,000 events per project per minute. Analytics questions are limited to 10 per authenticated user/project per minute using Redis. Payload size is limited, and event schemas are validated when registered.
- Continue reviewing CORS, CSRF, CSP, security headers, dependency vulnerabilities, secret exposure, and abuse limits before deployment. These controls are defense in depth, not a security certification.

## Queue, health, SLOs, and incident response

- BullMQ retries ingestion failures up to five times with exponential backoff. Failed jobs remain in BullMQ's failed set for up to 30 days; owners/admins can inspect and replay jobs in Settings → Operations. Idempotency prevents replay from duplicating stored events.
- `GET /health` is a liveness check. `GET /health/ready` probes PostgreSQL, Redis, worker heartbeat, and queue depth; readiness returns an error when the worker is stale or dependencies are unavailable.
- Suggested initial SLOs (targets only; not yet measured): 99.9% monthly API availability, 99% of accepted ingestion events persisted within 60 seconds, and a 5-minute alert threshold for a stale worker heartbeat or growing failed-job count. Add external uptime/queue alerts and latency/error dashboards before relying on these targets.
- Incident response: page the deployment owner; stop or rate-limit abusive ingestion; rotate/revoke exposed project keys; preserve relevant logs and backup snapshots; assess tenant/data impact; restore or replay only after validating idempotency and authorization; notify affected parties according to applicable obligations; record root cause and follow-up actions.
