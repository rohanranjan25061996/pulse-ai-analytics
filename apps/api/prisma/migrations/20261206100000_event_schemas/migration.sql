CREATE TABLE "EventSchema" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "eventName" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "propertiesSchema" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EventSchema_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventSchema_projectId_eventName_version_key"
ON "EventSchema"("projectId", "eventName", "version");
CREATE INDEX "EventSchema_projectId_eventName_version_idx"
ON "EventSchema"("projectId", "eventName", "version");

ALTER TABLE "EventSchema" ADD CONSTRAINT "EventSchema_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
