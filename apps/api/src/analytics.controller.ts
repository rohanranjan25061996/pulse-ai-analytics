import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  ForbiddenException,
  Inject,
  Optional,
  UseGuards,
} from "@nestjs/common";
import { MembershipRole, Prisma } from "@prisma/client";
import type { AuthenticatedRequest } from "./auth/session.guard";
import type {
  AnalyticsOverview,
  AnalyticsPoint,
  EventDetail,
  EventExplorerOverview,
  EventSummary,
  LiveEvent,
  TopEvent,
  RealtimeSnapshot,
  UserDetail,
  UserExplorerOverview,
  UserActivitySummary,
  AnalyticsAnswer,
  FunnelResult,
  RetentionCohort,
} from "@pulse/shared";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsObject,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { AuthSessionGuard } from "./auth/session.guard";
import { ProjectMembershipGuard } from "./analytics/project-membership.guard";
import { PrismaService } from "./prisma.service";
import { IngestionQueueService } from "./ingestion/ingestion-queue.service";
import {
  ANALYTICS_INTENT_RESOLVER,
  type AnalyticsIntentResolver,
  type AnalyticsQuestionIntent,
} from "./analytics/openai-intent";

type RangeSelection = {
  from: Date;
  to: Date;
  bucketStart: Date;
  bucket: "hour" | "day";
  bucketCount: number;
  label: string;
};

type WindowMetrics = {
  events: number;
  activeUsers: number;
  signups: number;
  revenue: number;
  newUsers: number;
};

type RawBucket = {
  bucket: Date;
  events: number;
  visitors: number;
  signups: number;
  revenue: number;
  newUsers: number;
};

type RawTopEvent = {
  eventName: string;
  occurrences: number;
  uniqueUsers: number;
};

type RawEventOverview = {
  totalEventTypes: number;
  totalOccurrences: number;
  eventsTrackedToday: number;
  inactiveEventTypes: number;
};

type RawUser = {
  userId: string;
  name: string | null;
  email: string | null;
  events: number;
  firstSeen: Date;
  lastActive: Date;
};

type RawEventDetail = {
  eventName: string;
  occurrences: number;
  uniqueUsers: number;
  lastSeen: Date;
};

type RawEventTrend = {
  bucket: Date;
  occurrences: number;
  uniqueUsers: number;
};

type RawEventProperty = {
  name: string;
  occurrences: number;
};

type RawRecentEvent = {
  occurredAt: Date;
  userId: string | null;
  platform: string | null;
  browser: string | null;
  deviceType: string | null;
  country: string | null;
  properties: Prisma.JsonValue;
};

type RawUserDetail = {
  totalEvents: number;
  sessions: number;
  revenue: number;
  platforms: string[] | null;
  browsers: string[] | null;
  deviceTypes: string[] | null;
  countries: string[] | null;
  firstSeen: Date;
  lastActive: Date;
};

type RawUserEvent = {
  eventName: string;
  occurredAt: Date;
  platform: string | null;
  browser: string | null;
  deviceType: string | null;
  country: string | null;
  properties: Prisma.JsonValue;
};

type RawEventDimension = {
  dimension: "platform" | "browser" | "deviceType" | "country";
  value: string;
  occurrences: number;
  uniqueUsers: number;
};

type RawRealtimeMetrics = {
  activeUsers: number;
  eventsPerMinute: number;
  signupsToday: number;
  activeSessions: number;
  sessionEvents: number;
};

type RawLiveEvent = {
  eventId: string;
  eventName: string;
  occurredAt: Date;
  userId: string | null;
  sessionId: string | null;
  platform: string | null;
  browser: string | null;
  deviceType: string | null;
  country: string | null;
  properties: Prisma.JsonValue;
};

type RawFunnelStep = {
  step: number;
  users: number;
  averageSecondsFromPrevious: number | null;
};

type RawRetentionCohort = Omit<RetentionCohort, "cohortWeek" | "day1Rate" | "day7Rate" | "day30Rate"> & {
  cohortWeek: Date;
};

export class SaveFunnelDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  steps!: string[];
}

export class AskAnalyticsDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  question!: string;
}

export class SaveUserSegmentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsObject()
  criteria!: Record<string, unknown>;
}

export class SaveReportDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsIn(["24h", "7d", "30d", "90d"])
  range!: "24h" | "7d" | "30d" | "90d";

  @IsIn(["overview", "events", "users", "retention"])
  reportType!: "overview" | "events" | "users" | "retention";
}

type UserSegmentCriteria = {
  eventName?: string;
  country?: string;
  platform?: "web" | "ios" | "android" | "server";
  deviceType?: string;
  minEvents?: number;
  inactiveDays?: number;
};

function validateUserSegmentCriteria(value: Record<string, unknown>): UserSegmentCriteria {
  const allowed = new Set(["eventName", "country", "platform", "deviceType", "minEvents", "inactiveDays"]);
  if (Object.keys(value).some((key) => !allowed.has(key))) {
    throw new BadRequestException("Segment criteria contains unsupported fields");
  }
  if (
    value.eventName !== undefined &&
    (typeof value.eventName !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(value.eventName))
  ) {
    throw new BadRequestException("Segment eventName must be a valid tracked event name");
  }
  if (value.country !== undefined && (typeof value.country !== "string" || !/^[A-Z]{2}$/.test(value.country))) {
    throw new BadRequestException("Segment country must be an uppercase two-letter code");
  }
  if (value.platform !== undefined && !["web", "ios", "android", "server"].includes(String(value.platform))) {
    throw new BadRequestException("Segment platform is unsupported");
  }
  if (
    value.deviceType !== undefined &&
    (typeof value.deviceType !== "string" || value.deviceType.length < 1 || value.deviceType.length > 80)
  ) {
    throw new BadRequestException("Segment deviceType must be 1 to 80 characters");
  }
  for (const key of ["minEvents", "inactiveDays"] as const) {
    const item = value[key];
    if (item !== undefined && (typeof item !== "number" || !Number.isInteger(item) || item < 1 || item > 3650)) {
      throw new BadRequestException(`Segment ${key} must be an integer from 1 to 3650`);
    }
  }
  if (value.minEvents !== undefined && value.inactiveDays !== undefined) {
    throw new BadRequestException("A segment can define minEvents or inactiveDays, not both");
  }
  return {
    ...(typeof value.eventName === "string" ? { eventName: value.eventName } : {}),
    ...(typeof value.country === "string" ? { country: value.country } : {}),
    ...(typeof value.platform === "string" ? { platform: value.platform as UserSegmentCriteria["platform"] } : {}),
    ...(typeof value.deviceType === "string" ? { deviceType: value.deviceType } : {}),
    ...(typeof value.minEvents === "number" ? { minEvents: value.minEvents } : {}),
    ...(typeof value.inactiveDays === "number" ? { inactiveDays: value.inactiveDays } : {}),
  };
}

const demoOverview: AnalyticsOverview = {
  dataMode: "demo",
  updatedAt: new Date().toISOString(),
  metrics: [
    { id: "events", label: "Total events", value: 38104, formattedValue: "38,104", change: 8.4, delta: "up", description: "Compared with previous period" },
    { id: "visitors", label: "Active users", value: 24892, formattedValue: "24,892", change: 12.8, delta: "up", description: "Compared with previous period" },
    { id: "new-users", label: "New users", value: 3482, formattedValue: "3,482", change: 10.1, delta: "up", description: "First seen in this period" },
    { id: "conversion", label: "Conversion rate", value: 4.82, formattedValue: "4.82%", change: 0.6, delta: "up", description: "Sign-ups per active user" },
    { id: "revenue", label: "Revenue", value: 48290, formattedValue: "$48,290", change: 8.2, delta: "up", description: "Revenue events in this period" },
  ],
  series: [
    { date: "Mon", visitors: 3200, signups: 180, revenue: 5200, events: 4200, conversions: 180, newUsers: 120 },
    { date: "Tue", visitors: 4100, signups: 220, revenue: 6100, events: 5100, conversions: 220, newUsers: 140 },
    { date: "Wed", visitors: 3700, signups: 205, revenue: 5800, events: 4800, conversions: 205, newUsers: 130 },
    { date: "Thu", visitors: 5100, signups: 290, revenue: 7900, events: 6400, conversions: 290, newUsers: 180 },
    { date: "Fri", visitors: 4600, signups: 260, revenue: 7200, events: 5900, conversions: 260, newUsers: 160 },
    { date: "Sat", visitors: 5800, signups: 330, revenue: 9100, events: 6800, conversions: 330, newUsers: 200 },
    { date: "Sun", visitors: 4900, signups: 280, revenue: 6990, events: 4904, conversions: 280, newUsers: 150 },
  ],
  userActivity: {
    newUsers: 3482,
    returningUsers: 21410,
    dailyActiveUsers: 8420,
    weeklyActiveUsers: 24892,
    monthlyActiveUsers: 50138,
  },
  topEvents: [
    { eventName: "page_view", occurrences: 18492, uniqueUsers: 14280, change: 14.2 },
    { eventName: "signup_completed", occurrences: 2841, uniqueUsers: 2790, change: 8.6 },
    { eventName: "checkout_started", occurrences: 1204, uniqueUsers: 980, change: 3.1 },
    { eventName: "purchase_completed", occurrences: 842, uniqueUsers: 796, change: 11.4 },
  ],
  insights: [
    "Demo data is shown here. Connect a project to see insights calculated from your events.",
  ],
};

function parseDate(value: string | undefined, field: string): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(`${field} must use YYYY-MM-DD format`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException(`${field} must be a valid calendar date`);
  }
  return parsed;
}

function selectRange(
  range: string,
  fromValue?: string,
  toValue?: string,
  now = new Date(),
): RangeSelection {
  if (range === "custom") {
    const from = parseDate(fromValue, "from");
    const toDate = parseDate(toValue, "to");
    if (toDate < from) throw new BadRequestException("to must be on or after from");
    const dayCount = Math.floor((toDate.getTime() - from.getTime()) / 86_400_000) + 1;
    if (dayCount > 90) throw new BadRequestException("Custom ranges cannot exceed 90 days");
    const to = new Date(toDate);
    to.setUTCDate(to.getUTCDate() + 1);
    return { from, to, bucketStart: from, bucket: "day", bucketCount: dayCount, label: `${fromValue} – ${toValue}` };
  }

  if (range === "24h") {
    const to = new Date(now);
    const from = new Date(to.getTime() - 24 * 60 * 60 * 1000);
    const bucketStart = new Date(from);
    bucketStart.setUTCMinutes(0, 0, 0);
    const bucketCount = Math.ceil((to.getTime() - bucketStart.getTime()) / (60 * 60 * 1000));
    return { from, to, bucketStart, bucket: "hour", bucketCount, label: "Last 24 hours" };
  }

  const daysByRange: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };
  const days = daysByRange[range];
  if (!days) throw new BadRequestException("range must be 24h, 7d, 30d, 90d, or custom");
  const to = new Date(now);
  to.setUTCHours(0, 0, 0, 0);
  to.setUTCDate(to.getUTCDate() + 1);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - days);
  return { from, to, bucketStart: from, bucket: "day", bucketCount: days, label: `Last ${days} days` };
}

function percentChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function metric(
  id: string,
  label: string,
  value: number,
  formattedValue: string,
  change: number,
  description: string,
) {
  return {
    id,
    label,
    value,
    formattedValue,
    change: Math.abs(change),
    delta: change > 0 ? "up" as const : change < 0 ? "down" as const : "flat" as const,
    description,
  };
}

function zeroWindow(): WindowMetrics {
  return { events: 0, activeUsers: 0, signups: 0, revenue: 0, newUsers: 0 };
}

function normalizeFunnel(input: SaveFunnelDto) {
  const name = input.name.trim();
  const steps = input.steps.map((step) => step.trim());
  if (!name || steps.some((step) => !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(step))) {
    throw new BadRequestException("Funnel steps must be valid tracked event names");
  }
  return { name, steps };
}

@Controller("analytics")
export class AnalyticsController {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(ANALYTICS_INTENT_RESOLVER)
    private readonly resolveIntent: AnalyticsIntentResolver = async () => null,
    @Optional()
    @Inject(IngestionQueueService)
    private readonly ingestionQueue?: IngestionQueueService,
  ) {}

  @Get("overview")
  getDemoOverview(): AnalyticsOverview {
    return demoOverview;
  }

  @Get("projects/:projectId/overview")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectOverview(
    @Param("projectId") projectId: string,
    @Query("range") range = "7d",
    @Query("from") fromValue?: string,
    @Query("to") toValue?: string,
  ): Promise<AnalyticsOverview> {
    const selection = selectRange(range, fromValue, toValue);
    const duration = selection.to.getTime() - selection.from.getTime();
    const previousFrom = new Date(selection.from.getTime() - duration);
    const previousTo = selection.from;

    const [current, previous, buckets, currentTop, previousTop, activityRows] = await Promise.all([
      this.getWindowMetrics(projectId, selection.from, selection.to),
      this.getWindowMetrics(projectId, previousFrom, previousTo),
      this.getBuckets(projectId, selection),
      this.getTopEvents(projectId, selection.from, selection.to),
      this.getTopEvents(projectId, previousFrom, previousTo),
      this.getRollingActivity(projectId),
    ]);

    const previousEvents = new Map(previousTop.map((event) => [event.eventName, event]));
    const topEvents: TopEvent[] = currentTop.map((event) => ({
      ...event,
      change: percentChange(event.occurrences, previousEvents.get(event.eventName)?.occurrences ?? 0),
    }));
    const userActivity: UserActivitySummary = {
      newUsers: current.newUsers,
      returningUsers: Math.max(0, current.activeUsers - current.newUsers),
      dailyActiveUsers: activityRows.dailyActiveUsers,
      weeklyActiveUsers: activityRows.weeklyActiveUsers,
      monthlyActiveUsers: activityRows.monthlyActiveUsers,
    };
    const conversion = current.activeUsers
      ? (current.signups / current.activeUsers) * 100
      : 0;
    const previousConversion = previous.activeUsers
      ? (previous.signups / previous.activeUsers) * 100
      : 0;
    const conversionChange = previousConversion === 0
      ? (conversion === 0 ? 0 : 100)
      : ((conversion - previousConversion) / previousConversion) * 100;
    const seriesByBucket = new Map(
      buckets.map((row) => [row.bucket.toISOString(), row]),
    );
    const series: AnalyticsPoint[] = Array.from({ length: selection.bucketCount }, (_, index) => {
      const bucket = new Date(selection.bucketStart);
      if (selection.bucket === "hour") bucket.setUTCHours(bucket.getUTCHours() + index);
      else bucket.setUTCDate(bucket.getUTCDate() + index);
      const row = seriesByBucket.get(bucket.toISOString());
      return {
        date: selection.bucket === "hour"
          ? bucket.toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" })
          : bucket.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        events: row?.events ?? 0,
        visitors: row?.visitors ?? 0,
        signups: row?.signups ?? 0,
        conversions: row?.signups ?? 0,
        revenue: row?.revenue ?? 0,
        newUsers: row?.newUsers ?? 0,
      };
    });

    const insights: string[] = [];
    for (const [label, value] of [
      ["Events", percentChange(current.events, previous.events)],
      ["Active users", percentChange(current.activeUsers, previous.activeUsers)],
      ["Revenue", percentChange(current.revenue, previous.revenue)],
    ] as const) {
      if (value !== 0) {
        insights.push(`${label} ${value > 0 ? "increased" : "decreased"} ${Math.abs(value)}% compared with the previous period.`);
      }
    }

    return {
      dataMode: "live",
      updatedAt: new Date().toISOString(),
      metrics: [
        metric("events", "Total events", current.events, current.events.toLocaleString("en-US"), percentChange(current.events, previous.events), selection.label),
        metric("visitors", "Active users", current.activeUsers, current.activeUsers.toLocaleString("en-US"), percentChange(current.activeUsers, previous.activeUsers), selection.label),
        metric("new-users", "New users", current.newUsers, current.newUsers.toLocaleString("en-US"), percentChange(current.newUsers, previous.newUsers), "First seen in this period"),
        metric("conversion", "Conversion rate", conversion, `${conversion.toFixed(2)}%`, conversionChange, "Sign-ups per active user"),
        metric("revenue", "Revenue", current.revenue, `$${current.revenue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, percentChange(current.revenue, previous.revenue), selection.label),
      ],
      series,
      userActivity,
      topEvents,
      insights: insights.length ? insights : ["No significant changes from the previous period."],
    };
  }

  @Get("projects/:projectId/events")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectEvents(
    @Param("projectId") projectId: string,
    @Query("range") range = "7d",
    @Query("from") fromValue?: string,
    @Query("to") toValue?: string,
  ): Promise<EventExplorerOverview> {
    const selection = selectRange(range, fromValue, toValue);
    const [overviewRows, eventRows] = await Promise.all([
      this.prisma.$queryRaw<RawEventOverview[]>(
        Prisma.sql`
          WITH event_types AS (
            SELECT "eventName", MAX("occurredAt") AS last_seen
            FROM "AnalyticsEvent"
            WHERE "projectId" = ${projectId}
            GROUP BY "eventName"
          )
          SELECT
            (SELECT COUNT(*)::int FROM event_types) AS "totalEventTypes",
            (SELECT COUNT(*)::int FROM "AnalyticsEvent"
              WHERE "projectId" = ${projectId}
                AND "occurredAt" >= ${selection.from}
                AND "occurredAt" < ${selection.to}) AS "totalOccurrences",
            (SELECT COUNT(*)::int FROM "AnalyticsEvent"
              WHERE "projectId" = ${projectId}
                AND "occurredAt" >= date_trunc('day', NOW())) AS "eventsTrackedToday",
            (SELECT COUNT(*)::int FROM event_types
              WHERE last_seen < NOW() - INTERVAL '7 days') AS "inactiveEventTypes"
        `,
      ),
      this.prisma.$queryRaw<EventSummary[]>(
        Prisma.sql`
          SELECT
            e."eventName" AS "eventName",
            COUNT(*)::int AS occurrences,
            COUNT(DISTINCT COALESCE(NULLIF(e."userId", ''), e."anonymousId"))
              FILTER (WHERE COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL)::int AS "uniqueUsers",
            MAX(e."occurredAt") AS "lastSeen"
          FROM "AnalyticsEvent" e
          WHERE e."projectId" = ${projectId}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
          GROUP BY e."eventName"
          ORDER BY occurrences DESC
          LIMIT 100
        `,
      ),
    ]);

    const overview = overviewRows[0] ?? {
      totalEventTypes: 0,
      totalOccurrences: 0,
      eventsTrackedToday: 0,
      inactiveEventTypes: 0,
    };
    return {
      ...overview,
      events: eventRows.map((event) => ({
        ...event,
        lastSeen: new Date(event.lastSeen).toISOString(),
      })),
    };
  }

  @Get("projects/:projectId/events/:eventName")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectEventDetail(
    @Param("projectId") projectId: string,
    @Param("eventName") eventName: string,
    @Query("range") range = "7d",
    @Query("from") fromValue?: string,
    @Query("to") toValue?: string,
  ): Promise<EventDetail> {
    const selection = selectRange(range, fromValue, toValue);
    const [detailRows, trendRows, propertyRows, dimensionRows, recentRows] = await Promise.all([
      this.prisma.$queryRaw<RawEventDetail[]>(
        Prisma.sql`
          SELECT
            e."eventName" AS "eventName",
            COUNT(*)::int AS occurrences,
            COUNT(DISTINCT COALESCE(NULLIF(e."userId", ''), e."anonymousId"))
              FILTER (WHERE COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL)::int AS "uniqueUsers",
            MAX(e."occurredAt") AS "lastSeen"
          FROM "AnalyticsEvent" e
          WHERE e."projectId" = ${projectId}
            AND e."eventName" = ${eventName}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
          GROUP BY e."eventName"
        `,
      ),
      this.prisma.$queryRaw<RawEventTrend[]>(
        Prisma.sql`
          SELECT
            date_trunc(${selection.bucket}, e."occurredAt") AS bucket,
            COUNT(*)::int AS occurrences,
            COUNT(DISTINCT COALESCE(NULLIF(e."userId", ''), e."anonymousId"))
              FILTER (WHERE COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL)::int AS "uniqueUsers"
          FROM "AnalyticsEvent" e
          WHERE e."projectId" = ${projectId}
            AND e."eventName" = ${eventName}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
          GROUP BY bucket
          ORDER BY bucket
        `,
      ),
      this.prisma.$queryRaw<RawEventProperty[]>(
        Prisma.sql`
          SELECT property.key AS name, COUNT(*)::int AS occurrences
          FROM "AnalyticsEvent" e
          CROSS JOIN LATERAL jsonb_object_keys(e."properties") AS property(key)
          WHERE e."projectId" = ${projectId}
            AND e."eventName" = ${eventName}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
          GROUP BY property.key
          ORDER BY occurrences DESC
          LIMIT 50
        `,
      ),
      this.prisma.$queryRaw<RawEventDimension[]>(
        Prisma.sql`
          SELECT
            dimension.dimension,
            dimension.value,
            COUNT(*)::int AS occurrences,
            COUNT(DISTINCT COALESCE(NULLIF(e."userId", ''), e."anonymousId"))
              FILTER (WHERE COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL)::int AS "uniqueUsers"
          FROM "AnalyticsEvent" e
          CROSS JOIN LATERAL (VALUES
            ('platform', e."platform"),
            ('browser', e."browser"),
            ('deviceType', e."deviceType"),
            ('country', e."country")
          ) AS dimension(dimension, value)
          WHERE e."projectId" = ${projectId}
            AND e."eventName" = ${eventName}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
            AND dimension.value IS NOT NULL
          GROUP BY dimension.dimension, dimension.value
          ORDER BY dimension.dimension, occurrences DESC
        `,
      ),
      this.prisma.$queryRaw<RawRecentEvent[]>(
        Prisma.sql`
          SELECT
            e."occurredAt" AS "occurredAt",
            COALESCE(NULLIF(e."userId", ''), e."anonymousId") AS "userId",
            e."platform",
            e."browser",
            e."deviceType",
            e."country",
            e."properties" AS properties
          FROM "AnalyticsEvent" e
          WHERE e."projectId" = ${projectId}
            AND e."eventName" = ${eventName}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
          ORDER BY e."occurredAt" DESC
          LIMIT 50
        `,
      ),
    ]);

    const detail = detailRows[0];
    if (!detail) {
      throw new BadRequestException("Event was not found in the selected date range");
    }
    const trendByBucket = new Map(trendRows.map((row) => [row.bucket.toISOString(), row]));
    const trend = Array.from({ length: selection.bucketCount }, (_, index) => {
      const bucket = new Date(selection.bucketStart);
      if (selection.bucket === "hour") bucket.setUTCHours(bucket.getUTCHours() + index);
      else bucket.setUTCDate(bucket.getUTCDate() + index);
      const row = trendByBucket.get(bucket.toISOString());
      return {
        date: selection.bucket === "hour"
          ? bucket.toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" })
          : bucket.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        occurrences: row?.occurrences ?? 0,
        uniqueUsers: row?.uniqueUsers ?? 0,
      };
    });

    return {
      ...detail,
      lastSeen: new Date(detail.lastSeen).toISOString(),
      trend,
      properties: propertyRows,
      breakdowns: {
        platform: dimensionRows.filter((row) => row.dimension === "platform").map(({ value, occurrences, uniqueUsers }) => ({ value, occurrences, uniqueUsers })),
        browser: dimensionRows.filter((row) => row.dimension === "browser").map(({ value, occurrences, uniqueUsers }) => ({ value, occurrences, uniqueUsers })),
        deviceType: dimensionRows.filter((row) => row.dimension === "deviceType").map(({ value, occurrences, uniqueUsers }) => ({ value, occurrences, uniqueUsers })),
        country: dimensionRows.filter((row) => row.dimension === "country").map(({ value, occurrences, uniqueUsers }) => ({ value, occurrences, uniqueUsers })),
      },
      recentEvents: recentRows.map((event) => ({
        occurredAt: new Date(event.occurredAt).toISOString(),
        userId: event.userId,
        platform: event.platform,
        browser: event.browser,
        deviceType: event.deviceType,
        country: event.country,
        properties: event.properties && typeof event.properties === "object" && !Array.isArray(event.properties)
          ? Object.fromEntries(Object.entries(event.properties))
          : {},
      })),
    };
  }

  @Get("projects/:projectId/users")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectUsers(
    @Param("projectId") projectId: string,
    @Query("range") range = "7d",
    @Query("from") fromValue?: string,
    @Query("to") toValue?: string,
    @Query("search") search = "",
    @Query("segment") segment = "all",
    @Query("page") pageValue = "1",
    @Query("pageSize") pageSizeValue = "100",
  ): Promise<UserExplorerOverview> {
    const selection = selectRange(range, fromValue, toValue);
    const normalizedSearch = search.trim();
    const page = Math.max(1, Math.min(10_000, Number.parseInt(pageValue, 10) || 1));
    const pageSize = Math.max(1, Math.min(500, Number.parseInt(pageSizeValue, 10) || 100));
    const criteriaConditions: Prisma.Sql[] = [];
    if (!["all", "signup-no-purchase", "repeat-purchaser", "inactive-30d"].includes(segment)) {
      const savedSegment = await this.prisma.userSegment.findFirst({
        where: { id: segment, projectId },
        select: { criteria: true },
      });
      if (!savedSegment || !savedSegment.criteria || typeof savedSegment.criteria !== "object" || Array.isArray(savedSegment.criteria)) {
        throw new BadRequestException("Unsupported user segment");
      }
      const criteria = validateUserSegmentCriteria(Object.fromEntries(Object.entries(savedSegment.criteria)));
      if (criteria.eventName) criteriaConditions.push(Prisma.sql`e."eventName" = ${criteria.eventName}`);
      if (criteria.country) criteriaConditions.push(Prisma.sql`e."country" = ${criteria.country}`);
      if (criteria.platform) criteriaConditions.push(Prisma.sql`e."platform" = ${criteria.platform}`);
      if (criteria.deviceType) criteriaConditions.push(Prisma.sql`e."deviceType" = ${criteria.deviceType}`);
      if (criteria.minEvents) {
        criteriaConditions.push(Prisma.sql`(
          SELECT COUNT(*) FROM "AnalyticsEvent" matching
          WHERE matching."projectId" = e."projectId"
            AND COALESCE(NULLIF(matching."userId", ''), matching."anonymousId")
              = COALESCE(NULLIF(e."userId", ''), e."anonymousId")
        ) >= ${criteria.minEvents}`);
      }
      if (criteria.inactiveDays) {
        criteriaConditions.push(Prisma.sql`NOT EXISTS (
          SELECT 1 FROM "AnalyticsEvent" recent
          WHERE recent."projectId" = e."projectId"
            AND COALESCE(NULLIF(recent."userId", ''), recent."anonymousId")
              = COALESCE(NULLIF(e."userId", ''), e."anonymousId")
            AND recent."occurredAt" >= NOW() - (${criteria.inactiveDays} * INTERVAL '1 day')
        )`);
      }
    }
    const customSegmentFilter = criteriaConditions.length
      ? Prisma.sql`AND ${Prisma.join(criteriaConditions, " AND ")}`
      : Prisma.empty;
    const segmentFilter = segment === "signup-no-purchase"
      ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM "AnalyticsEvent" signup
          WHERE signup."projectId" = e."projectId"
            AND COALESCE(NULLIF(signup."userId", ''), signup."anonymousId")
              = COALESCE(NULLIF(e."userId", ''), e."anonymousId")
            AND signup."occurredAt" >= ${selection.from}
            AND signup."occurredAt" < ${selection.to}
            AND regexp_replace(LOWER(signup."eventName"), '[^a-z0-9]', '', 'g')
              IN ('signup', 'signupcompleted', 'usercreated')
        )
        AND NOT EXISTS (
          SELECT 1 FROM "AnalyticsEvent" purchase
          WHERE purchase."projectId" = e."projectId"
            AND COALESCE(NULLIF(purchase."userId", ''), purchase."anonymousId")
              = COALESCE(NULLIF(e."userId", ''), e."anonymousId")
            AND purchase."occurredAt" >= ${selection.from}
            AND purchase."occurredAt" < ${selection.to}
            AND LOWER(purchase."eventName") LIKE '%purchase%'
        )`
      : segment === "repeat-purchaser"
        ? Prisma.sql`AND (
            SELECT COUNT(*) FROM "AnalyticsEvent" purchase
            WHERE purchase."projectId" = e."projectId"
              AND COALESCE(NULLIF(purchase."userId", ''), purchase."anonymousId")
                = COALESCE(NULLIF(e."userId", ''), e."anonymousId")
              AND purchase."occurredAt" >= ${selection.from}
              AND purchase."occurredAt" < ${selection.to}
              AND LOWER(purchase."eventName") LIKE '%purchase%'
          ) > 3`
        : segment === "inactive-30d"
          ? Prisma.sql`AND NOT EXISTS (
              SELECT 1 FROM "AnalyticsEvent" recent
              WHERE recent."projectId" = e."projectId"
                AND COALESCE(NULLIF(recent."userId", ''), recent."anonymousId")
                  = COALESCE(NULLIF(e."userId", ''), e."anonymousId")
                AND recent."occurredAt" >= NOW() - INTERVAL '30 days'
            )`
          : Prisma.empty;
    const searchFilter = normalizedSearch
      ? Prisma.sql`AND (
          COALESCE(NULLIF(e."userId", ''), e."anonymousId") ILIKE ${`%${normalizedSearch}%`}
          OR u."name" ILIKE ${`%${normalizedSearch}%`}
          OR u."email" ILIKE ${`%${normalizedSearch}%`}
        )`
      : Prisma.empty;
    const [metrics, totalUserRows, matchedUserRows, userRows] = await Promise.all([
      this.getWindowMetrics(projectId, selection.from, selection.to),
      this.prisma.$queryRaw<Array<{ totalUsers: number }>>(
        Prisma.sql`
          SELECT COUNT(DISTINCT COALESCE(NULLIF("userId", ''), "anonymousId"))::int AS "totalUsers"
          FROM "AnalyticsEvent"
          WHERE "projectId" = ${projectId}
            AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL
        `,
      ),
      this.prisma.$queryRaw<Array<{ totalUsers: number }>>(
        Prisma.sql`
          SELECT COUNT(DISTINCT COALESCE(NULLIF(e."userId", ''), e."anonymousId"))::int AS "totalUsers"
          FROM "AnalyticsEvent" e
          LEFT JOIN "User" u ON u."id" = NULLIF(e."userId", '')
          WHERE e."projectId" = ${projectId}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
            AND COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL
            ${segmentFilter}
            ${customSegmentFilter}
            ${searchFilter}
        `,
      ),
      this.prisma.$queryRaw<RawUser[]>(
        Prisma.sql`
          WITH first_seen AS (
            SELECT
              COALESCE(NULLIF("userId", ''), "anonymousId") AS identity,
              MIN("occurredAt") AS first_at
            FROM "AnalyticsEvent"
            WHERE "projectId" = ${projectId}
              AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL
            GROUP BY identity
          )
          SELECT
            COALESCE(NULLIF(e."userId", ''), e."anonymousId") AS "userId",
            MAX(u."name") AS name,
            MAX(u."email") AS email,
            COUNT(*)::int AS events,
            MIN(fs.first_at) AS "firstSeen",
            MAX(e."occurredAt") AS "lastActive"
          FROM "AnalyticsEvent" e
          LEFT JOIN "User" u ON u."id" = NULLIF(e."userId", '')
          LEFT JOIN first_seen fs
            ON fs.identity = COALESCE(NULLIF(e."userId", ''), e."anonymousId")
          WHERE e."projectId" = ${projectId}
            AND e."occurredAt" >= ${selection.from}
            AND e."occurredAt" < ${selection.to}
            AND COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL
            ${segmentFilter}
            ${customSegmentFilter}
            ${searchFilter}
          GROUP BY COALESCE(NULLIF(e."userId", ''), e."anonymousId")
          ORDER BY MAX(e."occurredAt") DESC
          LIMIT ${pageSize}
          OFFSET ${(page - 1) * pageSize}
        `,
      ),
    ]);

    return {
      totalUsers: totalUserRows[0]?.totalUsers ?? 0,
      totalMatchingUsers: matchedUserRows[0]?.totalUsers ?? 0,
      page,
      pageSize,
      activeUsers: metrics.activeUsers,
      newUsers: metrics.newUsers,
      returningUsers: Math.max(0, metrics.activeUsers - metrics.newUsers),
      users: userRows.map((user) => ({
        ...user,
        firstSeen: new Date(user.firstSeen).toISOString(),
        lastActive: new Date(user.lastActive).toISOString(),
      })),
    };
  }

  @Get("projects/:projectId/segments")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  listUserSegments(@Param("projectId") projectId: string) {
    return this.prisma.userSegment.findMany({
      where: { projectId },
      select: { id: true, name: true, criteria: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
  }

  @Post("projects/:projectId/segments")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async createUserSegment(
    @Param("projectId") projectId: string,
    @Body() input: SaveUserSegmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const criteria = validateUserSegmentCriteria(input.criteria);
    return this.prisma.userSegment.create({
      data: { projectId, name: input.name.trim(), criteria },
      select: { id: true, name: true, criteria: true, createdAt: true, updatedAt: true },
    });
  }

  @Patch("projects/:projectId/segments/:segmentId")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async updateUserSegment(
    @Param("projectId") projectId: string,
    @Param("segmentId") segmentId: string,
    @Body() input: SaveUserSegmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const result = await this.prisma.userSegment.updateMany({
      where: { id: segmentId, projectId },
      data: { name: input.name.trim(), criteria: validateUserSegmentCriteria(input.criteria) },
    });
    if (result.count !== 1) throw new NotFoundException("User segment not found");
    return this.prisma.userSegment.findUniqueOrThrow({
      where: { id: segmentId },
      select: { id: true, name: true, criteria: true, createdAt: true, updatedAt: true },
    });
  }

  @Delete("projects/:projectId/segments/:segmentId")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async deleteUserSegment(
    @Param("projectId") projectId: string,
    @Param("segmentId") segmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const result = await this.prisma.userSegment.deleteMany({ where: { id: segmentId, projectId } });
    if (result.count !== 1) throw new NotFoundException("User segment not found");
    return { deleted: true };
  }

  @Get("projects/:projectId/reports")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  listReports(@Param("projectId") projectId: string) {
    return this.prisma.savedReport.findMany({
      where: { projectId },
      select: { id: true, name: true, config: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
  }

  @Post("projects/:projectId/reports")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async createReport(
    @Param("projectId") projectId: string,
    @Body() input: SaveReportDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    return this.prisma.savedReport.create({
      data: {
        projectId,
        name: input.name.trim(),
        config: { range: input.range, reportType: input.reportType },
      },
      select: { id: true, name: true, config: true, createdAt: true, updatedAt: true },
    });
  }

  @Patch("projects/:projectId/reports/:reportId")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async updateReport(
    @Param("projectId") projectId: string,
    @Param("reportId") reportId: string,
    @Body() input: SaveReportDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const result = await this.prisma.savedReport.updateMany({
      where: { id: reportId, projectId },
      data: { name: input.name.trim(), config: { range: input.range, reportType: input.reportType } },
    });
    if (result.count !== 1) throw new NotFoundException("Saved report not found");
    return this.prisma.savedReport.findUniqueOrThrow({
      where: { id: reportId },
      select: { id: true, name: true, config: true, createdAt: true, updatedAt: true },
    });
  }

  @Delete("projects/:projectId/reports/:reportId")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async deleteReport(
    @Param("projectId") projectId: string,
    @Param("reportId") reportId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const result = await this.prisma.savedReport.deleteMany({ where: { id: reportId, projectId } });
    if (result.count !== 1) throw new NotFoundException("Saved report not found");
    return { deleted: true };
  }

  @Get("projects/:projectId/reports/:reportId/results")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getReportResults(
    @Param("projectId") projectId: string,
    @Param("reportId") reportId: string,
  ) {
    const report = await this.prisma.savedReport.findFirst({
      where: { id: reportId, projectId },
      select: { id: true, name: true, config: true },
    });
    if (!report || !report.config || typeof report.config !== "object" || Array.isArray(report.config)) {
      throw new NotFoundException("Saved report not found");
    }
    const config = Object.fromEntries(Object.entries(report.config));
    const range = ["24h", "7d", "30d", "90d"].includes(String(config.range))
      ? String(config.range)
      : "7d";
    const reportType = ["overview", "events", "users", "retention"].includes(String(config.reportType))
      ? String(config.reportType)
      : "overview";
    if (reportType === "overview") return { report, data: await this.getProjectOverview(projectId, range) };
    if (reportType === "events") return { report, data: await this.getProjectEvents(projectId, range) };
    if (reportType === "users") return { report, data: await this.getProjectUsers(projectId, range) };
    return { report, data: await this.getProjectRetention(projectId) };
  }

  @Get("projects/:projectId/retention")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectRetention(
    @Param("projectId") projectId: string,
  ): Promise<RetentionCohort[]> {
    const rows = await this.prisma.$queryRaw<RawRetentionCohort[]>(
      Prisma.sql`
        WITH retained AS (
          SELECT
            COALESCE(NULLIF("userId", ''), "anonymousId") AS identity,
            "occurredAt"
          FROM "AnalyticsEvent"
          WHERE "projectId" = ${projectId}
            AND "occurredAt" >= NOW() - INTERVAL '90 days'
            AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL
        ),
        first_seen AS (
          SELECT identity, MIN("occurredAt") AS first_at
          FROM retained
          GROUP BY identity
        ),
        user_cohorts AS (
          SELECT
            first_seen.identity,
            first_seen.first_at,
            date_trunc('week', first_seen.first_at)::date AS cohort_week,
            BOOL_OR(retained."occurredAt" >= first_seen.first_at + INTERVAL '1 day'
              AND retained."occurredAt" < first_seen.first_at + INTERVAL '2 days') AS day1_retained,
            BOOL_OR(retained."occurredAt" >= first_seen.first_at + INTERVAL '7 days'
              AND retained."occurredAt" < first_seen.first_at + INTERVAL '8 days') AS day7_retained,
            BOOL_OR(retained."occurredAt" >= first_seen.first_at + INTERVAL '30 days'
              AND retained."occurredAt" < first_seen.first_at + INTERVAL '31 days') AS day30_retained
          FROM first_seen
          JOIN retained USING (identity)
          GROUP BY first_seen.identity, first_seen.first_at
        )
        SELECT
          cohort_week AS "cohortWeek",
          COUNT(*)::int AS users,
          COUNT(*) FILTER (WHERE first_at + INTERVAL '2 days' <= NOW())::int AS "day1Eligible",
          COUNT(*) FILTER (WHERE first_at + INTERVAL '2 days' <= NOW() AND day1_retained)::int AS "day1Retained",
          COUNT(*) FILTER (WHERE first_at + INTERVAL '8 days' <= NOW())::int AS "day7Eligible",
          COUNT(*) FILTER (WHERE first_at + INTERVAL '8 days' <= NOW() AND day7_retained)::int AS "day7Retained",
          COUNT(*) FILTER (WHERE first_at + INTERVAL '31 days' <= NOW())::int AS "day30Eligible",
          COUNT(*) FILTER (WHERE first_at + INTERVAL '31 days' <= NOW() AND day30_retained)::int AS "day30Retained"
        FROM user_cohorts
        GROUP BY cohort_week
        ORDER BY cohort_week DESC
        LIMIT 13
      `,
    );
    return rows.map((row) => ({
      ...row,
      cohortWeek: new Date(row.cohortWeek).toISOString().slice(0, 10),
      day1Rate: row.day1Eligible ? Number(((row.day1Retained / row.day1Eligible) * 100).toFixed(1)) : 0,
      day7Rate: row.day7Eligible ? Number(((row.day7Retained / row.day7Eligible) * 100).toFixed(1)) : 0,
      day30Rate: row.day30Eligible ? Number(((row.day30Retained / row.day30Eligible) * 100).toFixed(1)) : 0,
    }));
  }

  @Get("projects/:projectId/users/:userId")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectUserDetail(
    @Param("projectId") projectId: string,
    @Param("userId") userId: string,
  ): Promise<UserDetail> {
    const [detailRows, eventRows] = await Promise.all([
      this.prisma.$queryRaw<RawUserDetail[]>(
        Prisma.sql`
          SELECT
            COUNT(*)::int AS "totalEvents",
            COUNT(DISTINCT NULLIF("sessionId", ''))::int AS sessions,
            COALESCE(SUM(
              CASE WHEN jsonb_typeof("properties"->'revenue') = 'number'
                THEN ("properties"->>'revenue')::numeric ELSE 0 END
            ), 0)::float8 AS revenue,
            ARRAY_AGG(DISTINCT "platform") FILTER (WHERE "platform" IS NOT NULL) AS platforms,
            ARRAY_AGG(DISTINCT "browser") FILTER (WHERE "browser" IS NOT NULL) AS browsers,
            ARRAY_AGG(DISTINCT "deviceType") FILTER (WHERE "deviceType" IS NOT NULL) AS "deviceTypes",
            ARRAY_AGG(DISTINCT "country") FILTER (WHERE "country" IS NOT NULL) AS countries,
            MIN("occurredAt") AS "firstSeen",
            MAX("occurredAt") AS "lastActive"
          FROM "AnalyticsEvent"
          WHERE "projectId" = ${projectId}
            AND COALESCE(NULLIF("userId", ''), "anonymousId") = ${userId}
        `,
      ),
      this.prisma.$queryRaw<RawUserEvent[]>(
        Prisma.sql`
          SELECT "eventName", "occurredAt", "platform", "browser", "deviceType", "country", "properties"
          FROM "AnalyticsEvent"
          WHERE "projectId" = ${projectId}
            AND COALESCE(NULLIF("userId", ''), "anonymousId") = ${userId}
          ORDER BY "occurredAt" DESC
          LIMIT 50
        `,
      ),
    ]);
    const detail = detailRows[0];
    if (!detail || detail.totalEvents === 0) {
      throw new BadRequestException("User was not found in this project");
    }
    return {
      totalEvents: detail.totalEvents,
      sessions: detail.sessions,
      revenue: detail.revenue,
      platforms: detail.platforms ?? [],
      browsers: detail.browsers ?? [],
      deviceTypes: detail.deviceTypes ?? [],
      countries: detail.countries ?? [],
      firstSeen: new Date(detail.firstSeen).toISOString(),
      lastActive: new Date(detail.lastActive).toISOString(),
      recentEvents: eventRows.map((event) => ({
        eventName: event.eventName,
        occurredAt: new Date(event.occurredAt).toISOString(),
        platform: event.platform,
        browser: event.browser,
        deviceType: event.deviceType,
        country: event.country,
        properties: event.properties && typeof event.properties === "object" && !Array.isArray(event.properties)
          ? Object.fromEntries(Object.entries(event.properties))
          : {},
      })),
    };
  }

  @Get("projects/:projectId/realtime")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectRealtime(
    @Param("projectId") projectId: string,
  ): Promise<RealtimeSnapshot> {
    const [metricsRows, eventRows] = await Promise.all([
      this.prisma.$queryRaw<RawRealtimeMetrics[]>(
        Prisma.sql`
          SELECT
            COUNT(DISTINCT COALESCE(NULLIF("userId", ''), "anonymousId"))
              FILTER (
                WHERE "occurredAt" >= NOW() - INTERVAL '5 minutes'
                  AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL
              )::int AS "activeUsers",
            COUNT(*) FILTER (
              WHERE "occurredAt" >= NOW() - INTERVAL '1 minute'
            )::int AS "eventsPerMinute",
            COUNT(*) FILTER (
              WHERE "occurredAt" >= date_trunc('day', NOW())
                AND regexp_replace(LOWER("eventName"), '[^a-z0-9]', '', 'g')
                  IN ('signup', 'signupcompleted', 'usercreated')
            )::int AS "signupsToday",
            COUNT(DISTINCT NULLIF("sessionId", '')) FILTER (
              WHERE "occurredAt" >= NOW() - INTERVAL '5 minutes'
            )::int AS "activeSessions",
            COUNT(*) FILTER (WHERE NULLIF("sessionId", '') IS NOT NULL)::int AS "sessionEvents"
          FROM "AnalyticsEvent"
          WHERE "projectId" = ${projectId}
        `,
      ),
      this.prisma.$queryRaw<RawLiveEvent[]>(
        Prisma.sql`
          SELECT
            "idempotencyKey" AS "eventId",
            "eventName",
            "occurredAt",
            COALESCE(NULLIF("userId", ''), "anonymousId") AS "userId",
            "sessionId",
            "platform",
            "browser",
            "deviceType",
            "country",
            "properties"
          FROM "AnalyticsEvent"
          WHERE "projectId" = ${projectId}
          ORDER BY "occurredAt" DESC
          LIMIT 100
        `,
      ),
    ]);
    const metrics = metricsRows[0] ?? {
      activeUsers: 0,
      eventsPerMinute: 0,
      signupsToday: 0,
      activeSessions: 0,
      sessionEvents: 0,
    };
    const events: LiveEvent[] = eventRows.map((event) => ({
      eventId: event.eventId,
      eventName: event.eventName,
      occurredAt: new Date(event.occurredAt).toISOString(),
      userId: event.userId,
      sessionId: event.sessionId,
      platform: event.platform,
      browser: event.browser,
      deviceType: event.deviceType,
      country: event.country,
      properties: event.properties && typeof event.properties === "object" && !Array.isArray(event.properties)
        ? Object.fromEntries(Object.entries(event.properties))
        : {},
    }));
    const { sessionEvents, ...counts } = metrics;
    return {
      ...counts,
      activeSessions: sessionEvents > 0 ? metrics.activeSessions : null,
      sessionsAvailable: sessionEvents > 0,
      events,
    };
  }

  @Post("projects/:projectId/ask")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async askProjectAnalytics(
    @Param("projectId") projectId: string,
    @Body() input: AskAnalyticsDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<AnalyticsAnswer> {
    if (
      this.ingestionQueue &&
      !(await this.ingestionQueue.consumeRateLimit(
        `analytics-ask:${projectId}:${request.authUser.id}`,
        10,
        60,
      ))
    ) {
      throw new HttpException(
        "Analytics question limit reached; try again in one minute",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const question = input.question.trim().toLowerCase();
    const intent = await this.resolveIntent(input.question.trim());
    const selection = intent
      ? this.rangeFromIntent(intent.period)
      : this.rangeFromQuestion(question);
    if (!selection) {
      return {
        supported: false,
        answer: "I can answer questions about event counts, active users, new users, sign-ups, revenue, comparisons, and top events.",
        explanation: "This question could not be mapped to a supported metric. Try asking about a metric and a period, such as “How many active users in the last 7 days?”",
        range: "Not identified",
      };
    }

    const metricName = intent
      ? this.metricFromIntent(intent.metric)
      : this.metricFromQuestion(question);
    const wantsTopEvents = intent
      ? intent.metric === "top_events"
      : /\b(top|most popular|highest|best performing)\b/.test(question) && /\bevent/.test(question);
    if (wantsTopEvents) {
      const topEvents = await this.getTopEvents(projectId, selection.from, selection.to);
      return {
        supported: true,
        answer: topEvents.length
          ? `The top event was ${topEvents[0]!.eventName} with ${topEvents[0]!.occurrences.toLocaleString()} occurrences.`
          : "No events were recorded in that period.",
        explanation: `Events were grouped by exact event name and sorted by occurrence count for ${selection.label}.`,
        range: selection.label,
        metric: "top events",
        topEvents: topEvents.slice(0, 5).map((event) => ({ ...event, change: 0 })),
      };
    }

    if (!metricName) {
      return {
        supported: false,
        answer: "I couldn't identify a supported metric in that question.",
        explanation: "Supported metrics are events, active users, new users, sign-ups/conversions, revenue, and top events.",
        range: selection.label,
      };
    }
    const duration = selection.to.getTime() - selection.from.getTime();
    const previousFrom = new Date(selection.from.getTime() - duration);
    const [current, previous] = await Promise.all([
      this.getWindowMetrics(projectId, selection.from, selection.to),
      this.getWindowMetrics(projectId, previousFrom, selection.from),
    ]);
    const metricNames: Record<string, keyof WindowMetrics> = {
      events: "events",
      "active users": "activeUsers",
      "new users": "newUsers",
      signups: "signups",
      revenue: "revenue",
    };
    const isConversionRate = metricName === "conversion rate";
    const field = metricNames[metricName];
    const value = isConversionRate
      ? current.activeUsers ? Number(((current.signups / current.activeUsers) * 100).toFixed(2)) : 0
      : current[field!];
    const previousValue = isConversionRate
      ? previous.activeUsers ? Number(((previous.signups / previous.activeUsers) * 100).toFixed(2)) : 0
      : previous[field!];
    const changePercent = percentChange(value, previousValue);
    const formatter = isConversionRate
      ? (amount: number) => `${amount.toFixed(2)}%`
      : metricName === "revenue"
      ? (amount: number) => `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : (amount: number) => amount.toLocaleString("en-US");
    const compared = intent
      ? intent.compare
      : /\b(compare|compared|change|changed|trend|versus|vs\.?)\b/.test(question);
    const answer = compared
      ? `${metricName[0]!.toUpperCase()}${metricName.slice(1)} were ${formatter(value)} in ${selection.label}, ${changePercent === 0 ? "unchanged" : `${Math.abs(changePercent)}% ${changePercent > 0 ? "higher" : "lower"}`} than the preceding period (${formatter(previousValue)}).`
      : `${metricName[0]!.toUpperCase()}${metricName.slice(1)} were ${formatter(value)} in ${selection.label}.`;
    return {
      supported: true,
      answer,
      explanation: `Calculated directly from persisted project events. ${isConversionRate ? "Conversion rate is normalized sign-up events divided by distinct active identities." : metricName === "active users" ? "Users are distinct non-empty userId/anonymousId identities." : metricName === "new users" ? "New users are identities first seen in retained event history." : metricName === "signups" ? "Sign-ups are events named signup, signup_completed, or user_created (normalized)." : metricName === "revenue" ? "Revenue is the sum of numeric properties.revenue values." : "Events are counted by occurredAt within the selected UTC window."}${compared ? ` The comparison uses the immediately preceding window of equal duration (${previousFrom.toISOString()} to ${selection.from.toISOString()}).` : ""}`,
      range: selection.label,
      metric: metricName,
      value,
      ...(compared ? { previousValue, changePercent } : {}),
    };
  }

  private rangeFromIntent(period: AnalyticsQuestionIntent["period"]): RangeSelection | null {
    if (period === "24h") return selectRange("24h");
    if (period === "7d" || period === "30d" || period === "90d") {
      return selectRange(period);
    }
    if (period === "today") {
      const today = new Date().toISOString().slice(0, 10);
      return selectRange("custom", today, today);
    }
    if (period === "yesterday") {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      return selectRange("custom", yesterday, yesterday);
    }
    return null;
  }

  private metricFromIntent(metric: AnalyticsQuestionIntent["metric"]) {
    const metricNames: Partial<Record<AnalyticsQuestionIntent["metric"], string>> = {
      events: "events",
      active_users: "active users",
      new_users: "new users",
      signups: "signups",
      conversion_rate: "conversion rate",
      revenue: "revenue",
    };
    return metricNames[metric] ?? null;
  }

  @Get("projects/:projectId/funnels")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  listFunnels(@Param("projectId") projectId: string) {
    return this.prisma.savedFunnel.findMany({
      where: { projectId },
      select: { id: true, name: true, steps: true, createdAt: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
  }

  @Post("projects/:projectId/funnels")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async saveFunnel(
    @Param("projectId") projectId: string,
    @Body() input: SaveFunnelDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const funnel = normalizeFunnel(input);
    return this.prisma.savedFunnel.create({
      data: {
        projectId,
        ...funnel,
      },
    });
  }

  @Patch("projects/:projectId/funnels/:funnelId")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async updateFunnel(
    @Param("projectId") projectId: string,
    @Param("funnelId") funnelId: string,
    @Body() input: SaveFunnelDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const funnel = normalizeFunnel(input);
    const result = await this.prisma.savedFunnel.updateMany({
      where: { id: funnelId, projectId },
      data: funnel,
    });
    if (result.count !== 1) throw new NotFoundException("Saved funnel not found");
    return this.prisma.savedFunnel.findUniqueOrThrow({ where: { id: funnelId } });
  }

  @Delete("projects/:projectId/funnels/:funnelId")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async deleteFunnel(
    @Param("projectId") projectId: string,
    @Param("funnelId") funnelId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.ensureFunnelWriteAccess(projectId, request.authUser.id);
    const result = await this.prisma.savedFunnel.deleteMany({ where: { id: funnelId, projectId } });
    if (result.count !== 1) throw new NotFoundException("Saved funnel not found");
    return { deleted: true };
  }

  @Get("projects/:projectId/funnels/:funnelId/results")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getFunnelResults(
    @Param("projectId") projectId: string,
    @Param("funnelId") funnelId: string,
    @Query("range") range = "7d",
    @Query("from") fromValue?: string,
    @Query("to") toValue?: string,
  ): Promise<FunnelResult> {
    const selection = selectRange(range, fromValue, toValue);
    const funnel = await this.prisma.savedFunnel.findFirst({
      where: { id: funnelId, projectId },
      select: { id: true, name: true, steps: true },
    });
    if (!funnel) throw new NotFoundException("Saved funnel not found");
    const duration = selection.to.getTime() - selection.from.getTime();
    const previousFrom = new Date(selection.from.getTime() - duration);
    const [rows, previousRows] = await Promise.all([
      this.getFunnelStepCounts(projectId, funnel.steps, selection.from, selection.to),
      this.getFunnelStepCounts(projectId, funnel.steps, previousFrom, selection.from),
    ]);
    const stepRows = funnel.steps.map((eventName, index) => {
      const users = rows.find((row) => row.step === index + 1)?.users ?? 0;
      const previousUsers = index === 0 ? users : rows.find((row) => row.step === index)?.users ?? 0;
      const average = rows.find((row) => row.step === index + 1)?.averageSecondsFromPrevious;
      return {
        eventName,
        users,
        conversionRate: index === 0 || previousUsers === 0 ? (index === 0 && users ? 100 : 0) : Number(((users / previousUsers) * 100).toFixed(1)),
        dropOff: index === 0 ? 0 : Math.max(0, previousUsers - users),
        averageSecondsFromPrevious: average === null || average === undefined ? null : Number(average.toFixed(1)),
      };
    });
    const firstUsers = stepRows[0]?.users ?? 0;
    const lastUsers = stepRows.at(-1)?.users ?? 0;
    const previousFirstUsers = previousRows.find((row) => row.step === 1)?.users ?? 0;
    const previousLastUsers = previousRows.find((row) => row.step === funnel.steps.length)?.users ?? 0;
    const largestDrop = stepRows.slice(1).reduce<{ from: string; to: string; users: number } | null>((largest, step, index) => {
      if (!largest || step.dropOff > largest.users) {
        return { from: stepRows[index]?.eventName ?? "", to: step.eventName, users: step.dropOff };
      }
      return largest;
    }, null);
    return {
      id: funnel.id,
      name: funnel.name,
      steps: stepRows,
      overallConversionRate: firstUsers ? Number(((lastUsers / firstUsers) * 100).toFixed(1)) : 0,
      previousOverallConversionRate: previousFirstUsers ? Number(((previousLastUsers / previousFirstUsers) * 100).toFixed(1)) : 0,
      largestDropOff: largestDrop,
      range: selection.label,
    };
  }

  private getFunnelStepCounts(
    projectId: string,
    steps: string[],
    from: Date,
    to: Date,
  ) {
    return this.prisma.$queryRaw<RawFunnelStep[]>(
      Prisma.sql`
        WITH RECURSIVE config AS (
          SELECT ${steps}::text[] AS steps
        ),
        selected_events AS (
          SELECT
            COALESCE(NULLIF(e."userId", ''), e."anonymousId") AS identity,
            e."eventName",
            e."occurredAt"
          FROM "AnalyticsEvent" e
          WHERE e."projectId" = ${projectId}
            AND e."occurredAt" >= ${from}
            AND e."occurredAt" < ${to}
            AND e."eventName" = ANY(${steps}::text[])
            AND COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL
        ),
        funnel_walk(identity, step, occurred_at, previous_at) AS (
          SELECT se.identity, 1, MIN(se."occurredAt"), NULL::timestamptz
          FROM selected_events se
          WHERE se."eventName" = ${steps[0]}
          GROUP BY se.identity
          UNION ALL
          SELECT walk.identity, walk.step + 1, next_step.occurred_at, walk.occurred_at
          FROM funnel_walk walk
          CROSS JOIN config
          CROSS JOIN LATERAL (
            SELECT MIN(se."occurredAt") AS occurred_at
            FROM selected_events se
            WHERE se.identity = walk.identity
              AND se."eventName" = config.steps[walk.step + 1]
              AND se."occurredAt" > walk.occurred_at
          ) next_step
          WHERE walk.step < cardinality(config.steps)
            AND next_step.occurred_at IS NOT NULL
        )
        SELECT
          walk.step,
          COUNT(DISTINCT walk.identity)::int AS users,
          AVG(EXTRACT(EPOCH FROM (walk.occurred_at - walk.previous_at)))
            FILTER (WHERE walk.step > 1)::float8 AS "averageSecondsFromPrevious"
        FROM funnel_walk walk
        GROUP BY walk.step
        ORDER BY walk.step
      `,
    );
  }

  private async ensureFunnelWriteAccess(projectId: string, userId: string) {
    const membership = await this.prisma.membership.findFirst({
      where: {
        userId,
        organization: { projects: { some: { id: projectId } } },
      },
      select: { role: true },
    });
    if (
      !membership ||
      (membership.role !== MembershipRole.OWNER &&
        membership.role !== MembershipRole.ADMIN &&
        membership.role !== MembershipRole.ANALYST)
    ) {
      throw new ForbiddenException("Analyst or workspace admin access is required to manage funnels");
    }
  }

  private rangeFromQuestion(question: string): RangeSelection | null {
    const rangeMatch = question.match(/\b(?:last|past)\s+(24\s*hours?|day|week|month|(\d+)\s*days?)\b/);
    if (!rangeMatch) {
      const today = new Date().toISOString().slice(0, 10);
      if (/\btoday\b/.test(question)) return selectRange("custom", today, today);
      if (/\byesterday\b/.test(question)) {
        const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
        return selectRange("custom", yesterday, yesterday);
      }
      return selectRange("7d");
    }
    const normalized = rangeMatch[1]!.replace(/\s+/g, " ");
    if (normalized.startsWith("24")) return selectRange("24h");
    if (normalized === "day") {
      const today = new Date().toISOString().slice(0, 10);
      return selectRange("custom", today, today);
    }
    if (normalized === "week") return selectRange("7d");
    if (normalized === "month") return selectRange("30d");
    const days = Number(rangeMatch[2]);
    if (days === 7 || days === 30 || days === 90) return selectRange(`${days}d`);
    return null;
  }

  private metricFromQuestion(question: string) {
    if (/\b(revenue|sales|income)\b/.test(question)) return "revenue";
    if (/\b(new users?|first[- ]time users?)\b/.test(question)) return "new users";
    if (/\b(conversion rate)\b/.test(question)) return "conversion rate";
    if (/\b(sign[- ]?ups?|conversions?)\b/.test(question)) return "signups";
    if (/\b(active users?|visitors?|people|users?)\b/.test(question)) return "active users";
    if (/\b(events?|event count|occurrences?)\b/.test(question)) return "events";
    return null;
  }

  private async getWindowMetrics(projectId: string, from: Date, to: Date): Promise<WindowMetrics> {
    const rows = await this.prisma.$queryRaw<Array<WindowMetrics>>(
      Prisma.sql`
        WITH retained_events AS (
          SELECT
            e."occurredAt",
            e."eventName",
            e."properties",
            COALESCE(NULLIF(e."userId", ''), e."anonymousId") AS identity
          FROM "AnalyticsEvent" e
          WHERE e."projectId" = ${projectId}
            AND e."occurredAt" >= ${new Date(from.getTime() - 90 * 86_400_000)}
            AND e."occurredAt" < ${to}
        ),
        first_seen AS (
          SELECT identity, MIN("occurredAt") AS first_at
          FROM retained_events
          WHERE identity IS NOT NULL
          GROUP BY identity
        )
        SELECT
          COUNT(*) FILTER (WHERE e."occurredAt" >= ${from} AND e."occurredAt" < ${to})::int AS events,
          COUNT(DISTINCT e.identity) FILTER (
            WHERE e."occurredAt" >= ${from} AND e."occurredAt" < ${to} AND e.identity IS NOT NULL
          )::int AS "activeUsers",
          COUNT(*) FILTER (
            WHERE e."occurredAt" >= ${from} AND e."occurredAt" < ${to}
              AND regexp_replace(LOWER(e."eventName"), '[^a-z0-9]', '', 'g') IN ('signup', 'signupcompleted', 'usercreated')
          )::int AS signups,
          COALESCE(SUM(
            CASE WHEN e."occurredAt" >= ${from} AND e."occurredAt" < ${to}
              AND jsonb_typeof(e."properties"->'revenue') = 'number'
            THEN (e."properties"->>'revenue')::numeric ELSE 0 END
          ), 0)::float8 AS revenue,
          COUNT(DISTINCT e.identity) FILTER (
            WHERE e."occurredAt" >= ${from} AND e."occurredAt" < ${to}
              AND e.identity IS NOT NULL AND fs.first_at >= ${from}
          )::int AS "newUsers"
        FROM retained_events e
        LEFT JOIN first_seen fs ON fs.identity = e.identity
      `,
    );
    return rows[0] ?? zeroWindow();
  }

  private getBuckets(projectId: string, selection: RangeSelection) {
    return this.prisma.$queryRaw<RawBucket[]>(
      Prisma.sql`
        WITH first_seen AS (
          SELECT
            COALESCE(NULLIF("userId", ''), "anonymousId") AS identity,
            MIN("occurredAt") AS first_at
          FROM "AnalyticsEvent"
          WHERE "projectId" = ${projectId}
            AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL
          GROUP BY identity
        )
        SELECT
          date_trunc(${selection.bucket}, e."occurredAt") AS bucket,
          COUNT(*)::int AS events,
          COUNT(DISTINCT COALESCE(NULLIF(e."userId", ''), e."anonymousId"))
            FILTER (WHERE COALESCE(NULLIF(e."userId", ''), e."anonymousId") IS NOT NULL)::int AS visitors,
          COUNT(*) FILTER (
            WHERE regexp_replace(LOWER(e."eventName"), '[^a-z0-9]', '', 'g') IN ('signup', 'signupcompleted', 'usercreated')
          )::int AS signups,
          COUNT(DISTINCT identities.identity)
            FILTER (WHERE fs.first_at >= date_trunc(${selection.bucket}, e."occurredAt"))::int AS "newUsers",
          COALESCE(SUM(
            CASE WHEN jsonb_typeof(e."properties"->'revenue') = 'number'
            THEN (e."properties"->>'revenue')::numeric ELSE 0 END
          ), 0)::float8 AS revenue
        FROM "AnalyticsEvent" e
        LEFT JOIN LATERAL (
          SELECT COALESCE(NULLIF(e."userId", ''), e."anonymousId") AS identity
        ) identities ON true
        LEFT JOIN first_seen fs ON fs.identity = identities.identity
        WHERE e."projectId" = ${projectId}
          AND e."occurredAt" >= ${selection.from}
          AND e."occurredAt" < ${selection.to}
        GROUP BY bucket
        ORDER BY bucket ASC
      `,
    );
  }

  private getTopEvents(projectId: string, from: Date, to: Date) {
    return this.prisma.$queryRaw<RawTopEvent[]>(
      Prisma.sql`
        SELECT
          e."eventName" AS "eventName",
          COUNT(*)::int AS occurrences,
          COUNT(DISTINCT COALESCE(NULLIF(e."userId", ''), e."anonymousId"))::int AS "uniqueUsers"
        FROM "AnalyticsEvent" e
        WHERE e."projectId" = ${projectId}
          AND e."occurredAt" >= ${from}
          AND e."occurredAt" < ${to}
        GROUP BY e."eventName"
        ORDER BY occurrences DESC
        LIMIT 20
      `,
    );
  }

  private async getRollingActivity(projectId: string): Promise<Pick<UserActivitySummary, "dailyActiveUsers" | "weeklyActiveUsers" | "monthlyActiveUsers">> {
    const rows = await this.prisma.$queryRaw<Array<{
      dailyActiveUsers: number;
      weeklyActiveUsers: number;
      monthlyActiveUsers: number;
    }>>(
      Prisma.sql`
        SELECT
          COUNT(DISTINCT COALESCE(NULLIF("userId", ''), "anonymousId"))
            FILTER (WHERE "occurredAt" >= NOW() - INTERVAL '1 day' AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL)::int AS "dailyActiveUsers",
          COUNT(DISTINCT COALESCE(NULLIF("userId", ''), "anonymousId"))
            FILTER (WHERE "occurredAt" >= NOW() - INTERVAL '7 days' AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL)::int AS "weeklyActiveUsers",
          COUNT(DISTINCT COALESCE(NULLIF("userId", ''), "anonymousId"))
            FILTER (WHERE "occurredAt" >= NOW() - INTERVAL '30 days' AND COALESCE(NULLIF("userId", ''), "anonymousId") IS NOT NULL)::int AS "monthlyActiveUsers"
        FROM "AnalyticsEvent"
        WHERE "projectId" = ${projectId}
      `,
    );
    return rows[0] ?? { dailyActiveUsers: 0, weeklyActiveUsers: 0, monthlyActiveUsers: 0 };
  }
}
