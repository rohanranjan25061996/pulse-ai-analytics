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
import { RealtimeGateway } from "../src/realtime.gateway";
import {
  ProjectDataControlsController,
} from "../src/workspace-controls.controller";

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
      const realtimeGateway = new RealtimeGateway(prisma as unknown as PrismaService);
      const ownerSocket = {
        data: { userId },
        join: async () => undefined,
        leave: async () => undefined,
      } as never;
      const strangerSocket = {
        data: { userId: strangerId },
        join: async () => undefined,
        leave: async () => undefined,
      } as never;
      assert.deepEqual(await realtimeGateway.subscribeProject(ownerSocket, projectId), { ok: true });
      assert.deepEqual(await realtimeGateway.subscribeProject(strangerSocket, projectId), {
        ok: false,
        message: "Project access denied",
      });

      const eventId = randomUUID();
      const event: IngestEventDto = {
        eventId,
        eventName: "signup_completed",
        occurredAt: new Date(Date.now() - 2_000).toISOString(),
        anonymousId: "visitor-integration-test",
        sessionId: "session-integration-test",
        platform: "web",
        browser: "Firefox",
        deviceType: "desktop",
        country: "IN",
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
          occurredAt: new Date(Date.parse(event.occurredAt) + 1_000).toISOString(),
          properties: {},
        },
      });
      await completion;

      const analytics = new AnalyticsController(prisma as unknown as PrismaService);
      const ownerAuthRequest = { authUser: { id: userId, email: `${userId}@example.com` } } as never;
      const savedSegment = await analytics.createUserSegment(projectId, {
        name: "Indian signups",
        criteria: { eventName: "signup_completed", country: "IN", minEvents: 1 },
      }, ownerAuthRequest);
      const savedReport = await analytics.createReport(projectId, {
        name: "Weekly overview",
        range: "7d",
        reportType: "overview",
      }, ownerAuthRequest);
      const funnel = await analytics.saveFunnel(projectId, {
        name: "Signup journey",
        steps: ["signup_completed", "page_view"],
      }, ownerAuthRequest);
      const [storedEvents, aggregate, overview, eventExplorer, eventDetail, users, userDetail, realtime, retention, funnelResults, signupSegment, customSegment, reportResult] = await Promise.all([
        prisma.analyticsEvent.count({ where: { projectId } }),
        prisma.analyticsDailyAggregate.findFirst({ where: { projectId } }),
        analytics.getProjectOverview(projectId),
        analytics.getProjectEvents(projectId),
        analytics.getProjectEventDetail(projectId, "signup_completed"),
        analytics.getProjectUsers(projectId),
        analytics.getProjectUserDetail(projectId, "visitor-integration-test"),
        analytics.getProjectRealtime(projectId),
        analytics.getProjectRetention(projectId),
        analytics.getFunnelResults(projectId, funnel.id),
        analytics.getProjectUsers(projectId, "7d", undefined, undefined, "", "signup-no-purchase"),
        analytics.getProjectUsers(projectId, "7d", undefined, undefined, "", savedSegment.id),
        analytics.getReportResults(projectId, savedReport.id),
      ]);
      assert.equal(storedEvents, 2);
      assert.equal(aggregate?.events, 2);
      assert.equal(aggregate?.visitors, 1);
      assert.equal(aggregate?.signups, 1);
      assert.equal(aggregate?.revenue.toNumber(), 19.5);
      assert.equal(overview.dataMode, "live");
      assert.equal(overview.metrics.find(({ id }) => id === "events")?.value, 2);
      assert.equal(overview.metrics.find(({ id }) => id === "visitors")?.value, 1);
      assert.equal(overview.metrics.find(({ id }) => id === "new-users")?.value, 1);
      assert.equal(overview.userActivity.newUsers, 1);
      assert.equal(overview.topEvents.find(({ eventName }) => eventName === "signup_completed")?.occurrences, 1);
      assert.equal(overview.series.reduce((sum, point) => sum + point.newUsers, 0), 1);
      assert.equal(eventExplorer.totalEventTypes, 2);
      assert.equal(eventExplorer.totalOccurrences, 2);
      assert.equal(eventDetail.occurrences, 1);
      assert.equal(eventDetail.properties.find(({ name }) => name === "revenue")?.occurrences, 1);
      assert.equal(eventDetail.breakdowns.platform[0]?.value, "web");
      assert.equal(eventDetail.breakdowns.country[0]?.value, "IN");
      assert.equal(eventDetail.trend.reduce((sum, point) => sum + point.occurrences, 0), 1);
      assert.equal(users.totalUsers, 1);
      assert.equal(users.activeUsers, 1);
      assert.equal(users.users[0]?.userId, "visitor-integration-test");
      assert.equal(userDetail.totalEvents, 2);
      assert.equal(userDetail.sessions, 1);
      assert.equal(userDetail.revenue, 19.5);
      assert.deepEqual(userDetail.countries, ["IN"]);
      assert.equal(userDetail.recentEvents.length, 2);
      assert.equal(realtime.events.length, 2);
      assert.equal(realtime.events[0]?.platform, "web");
      assert.equal(realtime.activeSessions, 1);
      assert.equal(realtime.signupsToday, 1);
      assert.equal(realtime.sessionsAvailable, true);
      assert.equal(retention.length, 1);
      assert.equal(retention[0]?.users, 1);
      assert.equal(funnelResults.steps[0]?.users, 1);
      assert.equal(funnelResults.steps[1]?.users, 1);
      assert.equal(funnelResults.overallConversionRate, 100);
      assert.equal(signupSegment.users.length, 1);
      assert.equal(customSegment.users.length, 1);
      assert.equal(customSegment.totalMatchingUsers, 1);
      const geoController = new ProjectDataControlsController(prisma as unknown as PrismaService);
      const geography = await geoController.getGeography(projectId);
      assert.equal(geography.find(({ country }) => country === "IN")?.occurrences, 2);
      const eventCsv = await geoController.exportEvents(projectId);
      assert.match(eventCsv, /"event_name","schema_version"/);
      assert.ok(JSON.stringify(funnelResults).includes("Signup journey"));
      assert.equal(savedReport.name, "Weekly overview");
      assert.equal(reportResult.report.id, savedReport.id);

      const hourlyOverview = await analytics.getProjectOverview(projectId, "24h");
      assert.equal(hourlyOverview.metrics.find(({ id }) => id === "events")?.value, 2);
      assert.ok(hourlyOverview.series.length >= 24 && hourlyOverview.series.length <= 25);

      const deletion = await geoController.deleteUserData(projectId, "visitor-integration-test", {
        authUser: { id: userId, email: `${userId}@example.com` },
        analyticsProject: { id: projectId, organizationId },
      } as never);
      assert.equal(deletion.deletedEvents, 2);
      assert.equal(await prisma.analyticsEvent.count({ where: { projectId } }), 0);
    } finally {
      await worker.close();
      await queue.obliterate({ force: true });
      await queue.close();
      await connection.quit();
      await workerConnection.quit();
    }
  });
});
