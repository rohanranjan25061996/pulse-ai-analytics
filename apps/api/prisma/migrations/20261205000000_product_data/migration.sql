ALTER TABLE "AnalyticsEvent"
ADD COLUMN "idempotencyKey" TEXT;

UPDATE "AnalyticsEvent" SET "idempotencyKey" = "id";

ALTER TABLE "AnalyticsEvent" ALTER COLUMN "idempotencyKey" SET NOT NULL;

CREATE UNIQUE INDEX "AnalyticsEvent_projectId_idempotencyKey_key"
ON "AnalyticsEvent"("projectId", "idempotencyKey");

CREATE TABLE "ProjectApiKey" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "lastFour" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "ProjectApiKey_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationInvitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganizationInvitation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AnalyticsDailyAggregate" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "events" INTEGER NOT NULL DEFAULT 0,
    "visitors" INTEGER NOT NULL DEFAULT 0,
    "signups" INTEGER NOT NULL DEFAULT 0,
    "revenue" DECIMAL(18,2) NOT NULL DEFAULT 0,
    CONSTRAINT "AnalyticsDailyAggregate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DailyVisitor" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "identityHash" TEXT NOT NULL,
    CONSTRAINT "DailyVisitor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProjectApiKey_keyHash_key" ON "ProjectApiKey"("keyHash");
CREATE INDEX "ProjectApiKey_projectId_revokedAt_idx" ON "ProjectApiKey"("projectId", "revokedAt");
CREATE UNIQUE INDEX "OrganizationInvitation_tokenHash_key" ON "OrganizationInvitation"("tokenHash");
CREATE INDEX "OrganizationInvitation_organizationId_email_acceptedAt_idx"
ON "OrganizationInvitation"("organizationId", "email", "acceptedAt");
CREATE UNIQUE INDEX "AnalyticsDailyAggregate_projectId_day_key"
ON "AnalyticsDailyAggregate"("projectId", "day");
CREATE INDEX "AnalyticsDailyAggregate_projectId_day_idx"
ON "AnalyticsDailyAggregate"("projectId", "day");
CREATE UNIQUE INDEX "DailyVisitor_projectId_day_identityHash_key"
ON "DailyVisitor"("projectId", "day", "identityHash");
CREATE INDEX "DailyVisitor_day_idx" ON "DailyVisitor"("day");

ALTER TABLE "ProjectApiKey" ADD CONSTRAINT "ProjectApiKey_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AnalyticsDailyAggregate" ADD CONSTRAINT "AnalyticsDailyAggregate_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DailyVisitor" ADD CONSTRAINT "DailyVisitor_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
