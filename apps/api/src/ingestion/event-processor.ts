import { createHash } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import type { IngestEventDto } from "./ingest-event.dto";

export interface AnalyticsIngestJob {
  projectId: string;
  event: IngestEventDto;
}

export async function processIngestEvent(
  prisma: PrismaClient,
  { projectId, event }: AnalyticsIngestJob,
) {
  const occurredAt = new Date(event.occurredAt);
  const day = new Date(
    Date.UTC(
      occurredAt.getUTCFullYear(),
      occurredAt.getUTCMonth(),
      occurredAt.getUTCDate(),
    ),
  );
  const visitorId = event.userId ?? event.anonymousId;
  const identityHash = visitorId
    ? createHash("sha256")
        .update(`${projectId}:${day.toISOString()}:${visitorId}`)
        .digest("hex")
    : null;
  const normalizedName = event.eventName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const isSignup = ["signup", "signupcompleted", "usercreated"].includes(normalizedName);
  const revenue = event.properties.revenue;
  const revenueValue = typeof revenue === "number" ? revenue : 0;

  return prisma.$transaction(async (transaction) => {
    const insertedEvent = await transaction.analyticsEvent.createMany({
      data: [
        {
          projectId,
          idempotencyKey: event.eventId,
          eventName: event.eventName,
          schemaVersion: event.schemaVersion ?? 1,
          anonymousId: event.anonymousId,
          userId: event.userId,
          sessionId: event.sessionId,
          platform: event.platform,
          browser: event.browser,
          deviceType: event.deviceType,
          country: event.country,
          occurredAt,
          properties: event.properties as Prisma.InputJsonValue,
        },
      ],
      skipDuplicates: true,
    });

    if (insertedEvent.count === 0) return false;

    const newVisitor =
      identityHash &&
      (await transaction.dailyVisitor.createMany({
        data: [{ projectId, day, identityHash }],
        skipDuplicates: true,
      })).count === 1;

    await transaction.analyticsDailyAggregate.upsert({
      where: { projectId_day: { projectId, day } },
      create: {
        projectId,
        day,
        events: 1,
        visitors: Number(newVisitor),
        signups: Number(isSignup),
        revenue: revenueValue,
      },
      update: {
        events: { increment: 1 },
        visitors: { increment: Number(newVisitor) },
        signups: { increment: Number(isSignup) },
        revenue: { increment: revenueValue },
      },
    });
    return true;
  });
}
