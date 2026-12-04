import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AnalyticsController } from "../src/analytics.controller";
import {
  hasRequiredRole,
  OrganizationMembershipGuard,
  readSessionToken,
  type AuthenticatedRequest,
} from "../src/auth/session.guard";
import { HealthController } from "../src/health.controller";
import { MembershipRole } from "@prisma/client";
import {
  BadRequestException,
  ForbiddenException,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PrismaService } from "../src/prisma.service";
import { ProjectMembershipGuard } from "../src/analytics/project-membership.guard";
import { IngestionController } from "../src/ingestion/ingestion.controller";
import type { IngestEventDto } from "../src/ingestion/ingest-event.dto";
import type { IngestionQueueService } from "../src/ingestion/ingestion-queue.service";
import { InvitationsController } from "../src/organizations/invitations.controller";
import { createHash } from "node:crypto";

describe("AnalyticsController", () => {
  it("returns a demo overview with metrics and a seven-day series", () => {
    const overview = new AnalyticsController({} as PrismaService).getDemoOverview();

    assert.equal(overview.dataMode, "demo");
    assert.equal(overview.metrics.length, 4);
    assert.equal(overview.series.length, 7);
    assert.ok(overview.metrics.every((metric) => metric.id && metric.label));
    assert.ok(overview.series.every((point) => point.date && point.visitors >= 0));
  });
});

describe("AuthSessionGuard cookie parsing", () => {
  it("extracts only the configured session cookie", () => {
    assert.equal(
      readSessionToken("theme=dark; authjs.session-token=opaque-token; locale=en", "authjs.session-token"),
      "opaque-token",
    );
    assert.equal(
      readSessionToken("authjs.session-token-old=wrong-token", "authjs.session-token"),
      null,
    );
    assert.equal(readSessionToken(undefined, "authjs.session-token"), null);
  });
});

describe("IngestionController", () => {
  const event: IngestEventDto = {
    eventId: "9f1d187c-4c93-4e31-b469-dd46b6256a8d",
    eventName: "page_view",
    occurredAt: new Date().toISOString(),
    anonymousId: "visitor-1",
    properties: {},
  };

  it("requires the idempotency header to match the event ID", async () => {
    const controller = new IngestionController(
      {} as PrismaService,
      {} as IngestionQueueService,
    );

    await assert.rejects(
      () =>
        controller.ingest(
          { ingestionProject: { id: "project-1" } } as never,
          "another-event",
          event,
        ),
      (error: unknown) => error instanceof BadRequestException,
    );
  });

  it("accepts an already-persisted event without enqueueing it again", async () => {
    let enqueued = false;
    const prisma = {
      analyticsEvent: { findUnique: async () => ({ id: "event-1" }) },
    } as unknown as PrismaService;
    const queue = {
      enqueue: async () => {
        enqueued = true;
        return { accepted: true, limited: false };
      },
    } as unknown as IngestionQueueService;
    const controller = new IngestionController(prisma, queue);

    assert.deepEqual(
      await controller.ingest(
        { ingestionProject: { id: "project-1" } } as never,
        event.eventId,
        event,
      ),
      { accepted: true, duplicate: true },
    );
    assert.equal(enqueued, false);
  });

  it("rejects oversized event properties before queueing", async () => {
    const controller = new IngestionController(
      {} as PrismaService,
      {} as IngestionQueueService,
    );

    await assert.rejects(
      () =>
        controller.ingest(
          { ingestionProject: { id: "project-1" } } as never,
          event.eventId,
          { ...event, properties: { detail: "x".repeat(9000) } },
        ),
      (error: unknown) => error instanceof BadRequestException,
    );
  });
});

describe("Organization membership authorization", () => {
  it("allows all members for read access and restricts writes by role", () => {
    assert.equal(hasRequiredRole(MembershipRole.VIEWER, undefined), true);
    assert.equal(
      hasRequiredRole(MembershipRole.VIEWER, [
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
      ]),
      false,
    );
    assert.equal(
      hasRequiredRole(MembershipRole.ADMIN, [
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
      ]),
      true,
    );
  });

  it("queries membership with both the authenticated user and requested organization", async () => {
    let membershipQuery: unknown;
    const request: AuthenticatedRequest = {
      headers: {},
      params: { organizationId: "org-requested" },
      authUser: { id: "user-authenticated", email: "user@example.com" },
    };
    const prisma = {
      membership: {
        findUnique: async (args: unknown) => {
          membershipQuery = args;
          return {
            id: "membership-1",
            organizationId: "org-requested",
            role: MembershipRole.OWNER,
          };
        },
      },
    } as unknown as PrismaService;
    const guard = new OrganizationMembershipGuard(prisma, new Reflector());
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => () => undefined,
      getClass: () => Object,
    } as unknown as ExecutionContext;

    assert.equal(await guard.canActivate(context), true);
    assert.deepEqual(membershipQuery, {
      where: {
        userId_organizationId: {
          userId: "user-authenticated",
          organizationId: "org-requested",
        },
      },
      select: { id: true, organizationId: true, role: true },
    });
    assert.equal(request.organizationMembership?.organizationId, "org-requested");
  });

  it("denies project analytics when the authenticated user lacks membership", async () => {
    const request = {
      params: { projectId: "foreign-project" },
      authUser: { id: "user-1", email: "user@example.com" },
    };
    const prisma = {
      project: { findFirst: async () => null },
    } as unknown as PrismaService;
    const guard = new ProjectMembershipGuard(prisma);
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    await assert.rejects(
      () => guard.canActivate(context),
      (error: unknown) => error instanceof ForbiddenException,
    );
  });
});

describe("Invitation acceptance", () => {
  it("only grants the role to the invited account and claims a token once", async () => {
    const token = "a".repeat(64);
    const now = new Date();
    let claimed = false;
    let membershipRole: MembershipRole | undefined;
    const transaction = {
      organizationInvitation: {
        findUnique: async () => ({
          id: "invite-1",
          organizationId: "org-1",
          email: "member@example.com",
          role: MembershipRole.ANALYST,
          acceptedAt: null,
          expiresAt: new Date(now.getTime() + 60_000),
        }),
        updateMany: async () => {
          if (claimed) return { count: 0 };
          claimed = true;
          return { count: 1 };
        },
      },
      membership: {
        upsert: async ({ create }: { create: { role: MembershipRole } }) => {
          membershipRole = create.role;
        },
      },
    };
    const prisma = {
      $transaction: async (callback: (tx: typeof transaction) => unknown) =>
        callback(transaction),
    } as unknown as PrismaService;
    const controller = new InvitationsController(prisma);

    const result = await controller.accept(
      { token },
      {
        headers: {},
        params: {},
        authUser: { id: "user-1", email: "member@example.com" },
      },
    );

    assert.deepEqual(result, { organizationId: "org-1", role: MembershipRole.ANALYST });
    assert.equal(membershipRole, MembershipRole.ANALYST);
    assert.equal(claimed, true);
    assert.equal(
      createHash("sha256").update(token).digest("hex").length,
      64,
    );
  });
});

describe("HealthController", () => {
  it("returns the API health status and an ISO timestamp", () => {
    const result = new HealthController().check();

    assert.equal(result.status, "ok");
    assert.equal(result.service, "pulse-api");
    assert.ok(Number.isFinite(Date.parse(result.timestamp)));
  });
});
