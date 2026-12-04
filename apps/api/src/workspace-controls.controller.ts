import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  SetMetadata,
  UseGuards,
  ForbiddenException,
} from "@nestjs/common";
import { MembershipRole, Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { IsBoolean, IsIn } from "class-validator";
import { PrismaService } from "./prisma.service";
import {
  AuthenticatedRequest,
  AuthSessionGuard,
  OrganizationMembershipGuard,
} from "./auth/session.guard";
import { ProjectMembershipGuard, type ProjectRequest } from "./analytics/project-membership.guard";
import { IngestionQueueService } from "./ingestion/ingestion-queue.service";

class UpdateMemberRoleDto {
  @IsIn([MembershipRole.ADMIN, MembershipRole.ANALYST, MembershipRole.VIEWER])
  role!: MembershipRole;
}

class NotificationPreferencesDto {
  @IsBoolean()
  emailProductUpdates!: boolean;

  @IsBoolean()
  emailWeeklySummary!: boolean;

  @IsBoolean()
  inAppAnalyticsAlerts!: boolean;
}

function csvCell(value: unknown) {
  const rawText = value === null || value === undefined
    ? ""
    : typeof value === "string"
      ? value
      : JSON.stringify(value) ?? String(value);
  const text = /^[\t\r ]*[=+\-@]/.test(rawText) ? `'${rawText}` : rawText;
  return `"${text.replaceAll('"', '""')}"`;
}

function rowsToCsv(headers: string[], rows: unknown[][]) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

@Controller("organizations")
@UseGuards(AuthSessionGuard)
export class WorkspaceControlsController {
  constructor(private readonly prisma: PrismaService) {}

  @Patch(":organizationId/members/:userId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async updateMemberRole(
    @Param("organizationId") organizationId: string,
    @Param("userId") userId: string,
    @Body() input: UpdateMemberRoleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const membership = await this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      select: { role: true },
    });
    if (!membership) throw new NotFoundException("Workspace member not found");
    const actorRole = request.organizationMembership?.role;
    if (
      actorRole !== MembershipRole.OWNER &&
      (membership.role === MembershipRole.OWNER ||
        membership.role === MembershipRole.ADMIN ||
        input.role === MembershipRole.ADMIN)
    ) {
      throw new ForbiddenException("Only an owner can change administrator access");
    }

    await this.prisma.$transaction([
      this.prisma.membership.update({
        where: { userId_organizationId: { userId, organizationId } },
        data: { role: input.role },
      }),
      this.prisma.auditLog.create({
        data: {
          organizationId,
          actorId: request.authUser.id,
          action: "member.role_changed",
          targetType: "membership",
          targetId: userId,
          details: { previousRole: membership.role, role: input.role },
        },
      }),
    ]);
    return { updated: true, role: input.role };
  }

  @Delete(":organizationId/members/:userId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async removeMember(
    @Param("organizationId") organizationId: string,
    @Param("userId") userId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const target = await this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      select: { role: true },
    });
    if (!target) throw new NotFoundException("Workspace member not found");
    const actorRole = request.organizationMembership?.role;
    if (
      (target.role === MembershipRole.OWNER && actorRole !== MembershipRole.OWNER) ||
      (target.role === MembershipRole.ADMIN && actorRole !== MembershipRole.OWNER)
    ) {
      throw new ForbiddenException("Only an owner can remove an owner or administrator");
    }
    if (target.role === MembershipRole.OWNER) {
      const ownerCount = await this.prisma.membership.count({
        where: { organizationId, role: MembershipRole.OWNER },
      });
      if (ownerCount <= 1) throw new BadRequestException("The last workspace owner cannot be removed");
    }
    await this.prisma.$transaction([
      this.prisma.membership.delete({
        where: { userId_organizationId: { userId, organizationId } },
      }),
      this.prisma.auditLog.create({
        data: {
          organizationId,
          actorId: request.authUser.id,
          action: "member.removed",
          targetType: "membership",
          targetId: userId,
          details: { previousRole: target.role },
        },
      }),
    ]);
    return { removed: true };
  }

  @Get(":organizationId/audit-logs")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  listAuditLogs(
    @Param("organizationId") organizationId: string,
    @Query("limit") limitValue = "100",
  ) {
    const limit = Math.max(1, Math.min(500, Number.parseInt(limitValue, 10) || 100));
    return this.prisma.auditLog.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        details: true,
        createdAt: true,
        actor: { select: { name: true, email: true } },
      },
    });
  }

  @Get(":organizationId/notification-preferences")
  @UseGuards(OrganizationMembershipGuard)
  async getNotificationPreferences(
    @Param("organizationId") organizationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return (await this.prisma.notificationPreference.findUnique({
      where: { organizationId_userId: { organizationId, userId: request.authUser.id } },
      select: {
        emailProductUpdates: true,
        emailWeeklySummary: true,
        inAppAnalyticsAlerts: true,
      },
    })) ?? {
      emailProductUpdates: true,
      emailWeeklySummary: false,
      inAppAnalyticsAlerts: true,
    };
  }

  @Put(":organizationId/notification-preferences")
  @UseGuards(OrganizationMembershipGuard)
  async updateNotificationPreferences(
    @Param("organizationId") organizationId: string,
    @Body() input: NotificationPreferencesDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.prisma.notificationPreference.upsert({
      where: { organizationId_userId: { organizationId, userId: request.authUser.id } },
      create: { organizationId, userId: request.authUser.id, ...input },
      update: input,
      select: {
        emailProductUpdates: true,
        emailWeeklySummary: true,
        inAppAnalyticsAlerts: true,
      },
    });
  }
}

@Controller("analytics/projects/:projectId")
@UseGuards(AuthSessionGuard, ProjectMembershipGuard)
export class ProjectDataControlsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("geography")
  async getGeography(@Param("projectId") projectId: string) {
    const rows = await this.prisma.$queryRaw<Array<{
      country: string;
      occurrences: number;
      users: number;
    }>>(Prisma.sql`
      SELECT "country", COUNT(*)::int AS occurrences,
        COUNT(DISTINCT COALESCE(NULLIF("userId", ''), "anonymousId"))::int AS users
      FROM "AnalyticsEvent"
      WHERE "projectId" = ${projectId} AND "country" IS NOT NULL
      GROUP BY "country"
      ORDER BY occurrences DESC
      LIMIT 100
    `);
    return rows;
  }

  @Get("export/events.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="pulse-events.csv"')
  async exportEvents(@Param("projectId") projectId: string, @Query("limit") limitValue = "50000") {
    const limit = Math.max(1, Math.min(50_000, Number.parseInt(limitValue, 10) || 50_000));
    const events = await this.prisma.analyticsEvent.findMany({
      where: { projectId, receivedAt: { gte: new Date(Date.now() - 90 * 86_400_000) } },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      take: limit,
      select: {
        eventName: true,
        schemaVersion: true,
        userId: true,
        anonymousId: true,
        sessionId: true,
        occurredAt: true,
        platform: true,
        browser: true,
        deviceType: true,
        country: true,
        properties: true,
      },
    });
    return rowsToCsv(
      ["event_name", "schema_version", "user_id", "anonymous_id", "session_id", "occurred_at", "platform", "browser", "device_type", "country", "properties"],
      events.map((event) => [
        event.eventName,
        event.schemaVersion,
        event.userId,
        event.anonymousId,
        event.sessionId,
        event.occurredAt.toISOString(),
        event.platform,
        event.browser,
        event.deviceType,
        event.country,
        event.properties,
      ]),
    );
  }

  @Get("users/:userId/export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="pulse-user-data.csv"')
  async exportUserData(
    @Param("projectId") projectId: string,
    @Param("userId") userId: string,
  ) {
    const events = await this.prisma.analyticsEvent.findMany({
      where: {
        projectId,
        receivedAt: { gte: new Date(Date.now() - 90 * 86_400_000) },
        OR: [{ userId }, { anonymousId: userId }],
      },
      orderBy: { occurredAt: "asc" },
      take: 50_000,
      select: {
        eventName: true,
        schemaVersion: true,
        occurredAt: true,
        sessionId: true,
        platform: true,
        browser: true,
        deviceType: true,
        country: true,
        properties: true,
      },
    });
    return rowsToCsv(
      ["event_name", "schema_version", "occurred_at", "session_id", "platform", "browser", "device_type", "country", "properties"],
      events.map((event) => [
        event.eventName,
        event.schemaVersion,
        event.occurredAt.toISOString(),
        event.sessionId,
        event.platform,
        event.browser,
        event.deviceType,
        event.country,
        event.properties,
      ]),
    );
  }

  @Delete("users/:userId/data")
  async deleteUserData(
    @Param("projectId") projectId: string,
    @Param("userId") userId: string,
    @Req() request: ProjectRequest,
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: request.authUser.id,
        organization: { projects: { some: { id: projectId } } },
      },
      select: { role: true },
    });
    if (
      membership?.role !== MembershipRole.OWNER &&
      membership?.role !== MembershipRole.ADMIN
    ) {
      throw new ForbiddenException("Workspace admin access is required to delete user data");
    }

    const outcome = await this.prisma.$transaction(async (transaction) => {
      const affected = await transaction.$queryRaw<Array<{ day: Date }>>(Prisma.sql`
        SELECT DISTINCT date_trunc('day', "occurredAt")::date AS day
        FROM "AnalyticsEvent"
        WHERE "projectId" = ${projectId}
          AND ("userId" = ${userId} OR "anonymousId" = ${userId})
      `);
      const deleted = await transaction.analyticsEvent.deleteMany({
        where: { projectId, OR: [{ userId }, { anonymousId: userId }] },
      });
      for (const { day: rawDay } of affected) {
        const day = new Date(rawDay);
        const dayStart = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
        const dayEnd = new Date(dayStart.getTime() + 86_400_000);
        const remaining = await transaction.analyticsEvent.findMany({
          where: { projectId, occurredAt: { gte: dayStart, lt: dayEnd } },
          select: { eventName: true, userId: true, anonymousId: true, properties: true },
        });
        const identities = new Set<string>();
        let signups = 0;
        let revenue = 0;
        for (const event of remaining) {
          const identity = event.userId || event.anonymousId;
          if (identity) identities.add(identity);
          if (["signup", "signupcompleted", "usercreated"].includes(event.eventName.toLowerCase().replace(/[^a-z0-9]/g, ""))) signups += 1;
          if (event.properties && typeof event.properties === "object" && !Array.isArray(event.properties)) {
            const value = event.properties.revenue;
            if (typeof value === "number") revenue += value;
          }
        }

        await transaction.dailyVisitor.deleteMany({ where: { projectId, day: dayStart } });
        const visitors = identities.size
          ? await transaction.dailyVisitor.createMany({
              data: [...identities].map((identity) => ({
                projectId,
                day: dayStart,
                identityHash: createHash("sha256").update(`${projectId}:${dayStart.toISOString()}:${identity}`).digest("hex"),
              })),
              skipDuplicates: true,
            })
          : { count: 0 };
        if (remaining.length === 0) {
          await transaction.analyticsDailyAggregate.deleteMany({ where: { projectId, day: dayStart } });
        } else {
          await transaction.analyticsDailyAggregate.upsert({
            where: { projectId_day: { projectId, day: dayStart } },
            create: { projectId, day: dayStart, events: remaining.length, visitors: visitors.count, signups, revenue },
            update: { events: remaining.length, visitors: visitors.count, signups, revenue },
          });
        }
      }
      await transaction.auditLog.create({
        data: {
          organizationId: request.analyticsProject!.organizationId,
          actorId: request.authUser.id,
          action: "user.data_deleted",
          targetType: "analytics_identity",
          details: { deletedEventCount: deleted.count },
        },
      });
      return { deletedEvents: deleted.count };
    });
    return outcome;
  }
}

@Controller("analytics/projects/:projectId/queue")
@UseGuards(AuthSessionGuard, ProjectMembershipGuard)
export class ProjectQueueOperationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestionQueue: IngestionQueueService,
  ) {}

  @Get("failed")
  async listFailedJobs(
    @Param("projectId") projectId: string,
    @Req() request: ProjectRequest,
    @Query("limit") limitValue = "100",
  ) {
    await this.ensureAdmin(projectId, request.authUser.id);
    const limit = Math.max(1, Math.min(500, Number.parseInt(limitValue, 10) || 100));
    return this.ingestionQueue.listFailedJobs(projectId, limit);
  }

  @Post("failed/:jobId/retry")
  async retryFailedJob(
    @Param("projectId") projectId: string,
    @Param("jobId") jobId: string,
    @Req() request: ProjectRequest,
  ) {
    await this.ensureAdmin(projectId, request.authUser.id);
    return this.ingestionQueue.retryFailedJob(projectId, jobId);
  }

  private async ensureAdmin(projectId: string, userId: string) {
    const membership = await this.prisma.membership.findFirst({
      where: { userId, organization: { projects: { some: { id: projectId } } } },
      select: { role: true },
    });
    if (membership?.role !== MembershipRole.OWNER && membership?.role !== MembershipRole.ADMIN) {
      throw new ForbiddenException("Workspace admin access is required for queue operations");
    }
  }
}
