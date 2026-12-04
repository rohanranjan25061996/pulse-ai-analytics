import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import { after, before, describe, it } from "node:test";
import { AnalyticsController } from "../src/analytics.controller";
import { ProjectMembershipGuard } from "../src/analytics/project-membership.guard";
import type { AuthenticatedRequest } from "../src/auth/session.guard";
import { ANALYTICS_QUEUE } from "../src/ingestion/ingestion-queue.service";
import { processIngestEvent } from "../src/ingestion/event-processor";
import type { IngestEventDto } from "../src/ingestion/ingest-event.dto";
import { PrismaService } from "../src/prisma.service";

const enabled = process.env.MILESTONE2_INTEGRATION_TESTS === "1";

describe("Milestone 2 product data integration", { skip: !enabled }, () => {
  const prisma = new PrismaClient();
  const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
  const suffix = randomUUID();
  const queueName = `${ANALYTICS_QUEUE}-test-${suffix}`;
  const organizationId = `org-${suffix}`;
  const userId = `user-${suffix}`;
  const strangerId = `stranger-${suffix}`;
  const projectId = `project-${suffix}`;

  before(async () => {
    await prisma.organization.create({
      data: {
        id: organizationId,
        name: "Integration test",
        slug: `integration-${suffix}`,
        members: {
          create: {
            user: { create: { id: userId, email: `${userId}@example.com` } },
            role: "OWNER",
          },
        },
        projects: {
          create: { id: projectId, name: "Test project", slug: "test-project" },
        },
      },
    });
    await prisma.user.create({
      data: { id: strangerId, email: `${strangerId}@example.com` },
    });
  });

  after(async () => {
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.user.deleteMany({ where: { id: { in: [userId, strangerId] } } });
    await prisma.$disconnect();
  });

  it("isolates projects by membership and processes queued events idempotently", async () => {
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    const workerConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    const queue = new Queue(queueName, { connection });
    const worker = new Worker(
      queueName,
      (job) => processIngestEvent(prisma, job.data),
      { connection: workerConnection },
    );

    try {
      const ownerRequest: AuthenticatedRequest = {
        headers: {},
        params: { projectId },
        authUser: { id: userId, email: `${userId}@example.com` },
      };
      const strangerRequest: AuthenticatedRequest = {
        headers: {},
        params: { projectId },
        authUser: { id: strangerId, email: `${strangerId}@example.com` },
      };
      const guard = new ProjectMembershipGuard(prisma as unknown as PrismaService);
      const contextFor = (request: AuthenticatedRequest) =>
        ({
          switchToHttp: () => ({ getRequest: () => request }),
        }) as never;

      assert.equal(await guard.canActivate(contextFor(ownerRequest)), true);
      await assert.rejects(() => guard.canActivate(contextFor(strangerRequest)));

      const eventId = randomUUID();
      const event: IngestEventDto = {
        eventId,
        eventName: "signup_completed",
        occurredAt: new Date().toISOString(),
        anonymousId: "visitor-integration-test",
        properties: { revenue: 19.5 },
      };

      await worker.waitUntilReady();
      const completion = new Promise<void>((resolve, reject) => {
        let completedJobs = 0;
        const timer = setTimeout(
          () => reject(new Error("Timed out waiting for analytics jobs")),
          10_000,
        );
        const fail = (error: Error) => {
          clearTimeout(timer);
          reject(error);
        };
        worker.on("completed", () => {
          completedJobs += 1;
          if (completedJobs === 3) {
            clearTimeout(timer);
            resolve();
          }
        });
        worker.once("error", fail);
        worker.on("failed", (_job, error) => fail(error));
      });
      await queue.add("ingest", { projectId, event }, { jobId: `${projectId}-${eventId}` });
      await queue.add("ingest", { projectId, event }, { jobId: `${projectId}-${eventId}` });
      await queue.add("ingest", { projectId, event }, { jobId: `${projectId}-retry-${eventId}` });
      await queue.add("ingest", {
        projectId,
        event: {
          ...event,
          eventId: randomUUID(),
          eventName: "page_view",
          properties: {},
        },
      });
      await completion;

      const [storedEvents, aggregate, overview] = await Promise.all([
        prisma.analyticsEvent.count({ where: { projectId } }),
        prisma.analyticsDailyAggregate.findFirst({ where: { projectId } }),
        new AnalyticsController(prisma as unknown as PrismaService).getProjectOverview(projectId),
      ]);
      assert.equal(storedEvents, 2);
      assert.equal(aggregate?.events, 2);
      assert.equal(aggregate?.visitors, 1);
      assert.equal(aggregate?.signups, 1);
      assert.equal(aggregate?.revenue.toNumber(), 19.5);
      assert.equal(overview.dataMode, "live");
      assert.equal(overview.metrics.find(({ id }) => id === "events")?.value, 2);
      assert.equal(overview.metrics.find(({ id }) => id === "visitors")?.value, 1);
    } finally {
      await worker.close();
      await queue.obliterate({ force: true });
      await queue.close();
      await connection.quit();
      await workerConnection.quit();
    }
  });
});
