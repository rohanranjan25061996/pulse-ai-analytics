import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { ANALYTICS_QUEUE } from "./ingestion/ingestion-queue.service";
import {
  processIngestEvent,
  type AnalyticsIngestJob,
} from "./ingestion/event-processor";
import { REALTIME_CHANNEL } from "./realtime.constants";

dotenv.config({ path: "../../.env" });

const RETENTION_DAYS = 90;

async function main() {
  const prisma = new PrismaClient();
  const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
  });
  const queue = new Queue(ANALYTICS_QUEUE, { connection: redis });
  const worker = new Worker(
    ANALYTICS_QUEUE,
    async (job) => {
      if (job.name === "retention") {
        const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
        await prisma.analyticsEvent.deleteMany({ where: { receivedAt: { lt: cutoff } } });
        await prisma.dailyVisitor.deleteMany({ where: { day: { lt: cutoff } } });
        return;
      }
      if (job.name !== "ingest") {
        throw new Error(`Unknown analytics job type: ${job.name}`);
      }
      const { projectId, event } = job.data as AnalyticsIngestJob;
      const inserted = await processIngestEvent(prisma, { projectId, event });
      if (inserted) {
        try {
          await redis.publish(REALTIME_CHANNEL, JSON.stringify({
            projectId,
            eventId: event.eventId,
            eventName: event.eventName,
            occurredAt: event.occurredAt,
            userId: event.userId ?? event.anonymousId ?? null,
            sessionId: event.sessionId ?? null,
            platform: event.platform ?? null,
            browser: event.browser ?? null,
            deviceType: event.deviceType ?? null,
            country: event.country ?? null,
            properties: event.properties,
          }));
        } catch (error) {
          console.error("Persisted event could not be published to realtime subscribers", error);
        }
      }
    },
    { connection: redis, concurrency: 8 },
  );
  const writeHeartbeat = async () => {
    try {
      await redis.set("pulse:worker:heartbeat", new Date().toISOString(), "EX", 60);
    } catch (error) {
      console.error("Analytics worker heartbeat could not be published", error);
    }
  };
  await writeHeartbeat();
  const heartbeatTimer = setInterval(() => void writeHeartbeat(), 15_000);
  heartbeatTimer.unref();

  worker.on("failed", (job, error) => {
    console.error(`Analytics job ${job?.id ?? "unknown"} failed: ${error.message}`);
  });
  worker.on("error", (error) => console.error(`Analytics worker error: ${error.message}`));

  await queue.upsertJobScheduler(
    "event-retention-90d",
    { pattern: "0 3 * * *" },
    { name: "retention", data: {}, opts: { removeOnComplete: 100, removeOnFail: 1000 } },
  );

  const shutdown = async () => {
    clearInterval(heartbeatTimer);
    await worker.close();
    await queue.close();
    await redis.quit();
    await prisma.$disconnect();
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
  console.log("Pulse analytics worker listening for events; 90-day retention runs daily at 03:00 UTC.");
}

main().catch((error: unknown) => {
  console.error("Analytics worker failed to start", error);
  process.exitCode = 1;
});
