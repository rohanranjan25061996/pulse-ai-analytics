import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AnalyticsOverview } from "@pulse/shared";
import { AuthSessionGuard } from "./auth/session.guard";
import { ProjectMembershipGuard } from "./analytics/project-membership.guard";
import { PrismaService } from "./prisma.service";

const demoOverview: AnalyticsOverview = {
  dataMode: "demo",
  updatedAt: new Date().toISOString(),
  metrics: [
    { id: "visitors", label: "Unique visitors", value: 24892, formattedValue: "24,892", change: 12.8, delta: "up", description: "Compared with previous period" },
    { id: "conversion", label: "Conversion rate", value: 4.82, formattedValue: "4.82%", change: 0.6, delta: "up", description: "Compared with previous period" },
    { id: "revenue", label: "Total revenue", value: 48290, formattedValue: "$48,290", change: 8.2, delta: "up", description: "Compared with previous period" },
    { id: "events", label: "Total events", value: 38104, formattedValue: "38,104", change: -2.4, delta: "down", description: "Compared with previous period" },
  ],
  series: [
    { date: "Mon", visitors: 3200, signups: 180, revenue: 5200 },
    { date: "Tue", visitors: 4100, signups: 220, revenue: 6100 },
    { date: "Wed", visitors: 3700, signups: 205, revenue: 5800 },
    { date: "Thu", visitors: 5100, signups: 290, revenue: 7900 },
    { date: "Fri", visitors: 4600, signups: 260, revenue: 7200 },
    { date: "Sat", visitors: 5800, signups: 330, revenue: 9100 },
    { date: "Sun", visitors: 4900, signups: 280, revenue: 6990 },
  ],
};

const emptyOverview = (): AnalyticsOverview => ({
  dataMode: "live",
  updatedAt: new Date().toISOString(),
  metrics: [
    { id: "visitors", label: "Unique visitors", value: 0, formattedValue: "0", change: 0, delta: "flat", description: "Last 7 days" },
    { id: "conversion", label: "Conversion rate", value: 0, formattedValue: "0%", change: 0, delta: "flat", description: "Last 7 days" },
    { id: "revenue", label: "Total revenue", value: 0, formattedValue: "$0.00", change: 0, delta: "flat", description: "Last 7 days" },
    { id: "events", label: "Total events", value: 0, formattedValue: "0", change: 0, delta: "flat", description: "Last 7 days" },
  ],
  series: [],
});

@Controller("analytics")
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("overview")
  getDemoOverview(): AnalyticsOverview {
    return demoOverview;
  }

  @Get("projects/:projectId/overview")
  @UseGuards(AuthSessionGuard, ProjectMembershipGuard)
  async getProjectOverview(@Param("projectId") projectId: string): Promise<AnalyticsOverview> {
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - 6);

    const aggregates = await this.prisma.analyticsDailyAggregate.findMany({
      where: { projectId, day: { gte: since } },
      orderBy: { day: "asc" },
      select: { day: true, events: true, visitors: true, signups: true, revenue: true },
    });
    const visitorRows = await this.prisma.$queryRaw<Array<{ visitors: number }>>(
      Prisma.sql`
        SELECT COUNT(DISTINCT COALESCE("userId", "anonymousId"))::int AS visitors
        FROM "AnalyticsEvent"
        WHERE "projectId" = ${projectId} AND "occurredAt" >= ${since}
      `,
    );
    const uniqueVisitors = visitorRows[0]?.visitors ?? 0;
    if (!aggregates.length) return emptyOverview();

    const totals = aggregates.reduce(
      (sum, day) => ({
        events: sum.events + day.events,
        visitors: sum.visitors + day.visitors,
        signups: sum.signups + day.signups,
        revenue: sum.revenue + day.revenue.toNumber(),
      }),
      { events: 0, visitors: 0, signups: 0, revenue: 0 },
    );
    const conversion = uniqueVisitors
      ? (totals.signups / uniqueVisitors) * 100
      : 0;
    const seriesByDay = new Map(
      aggregates.map((row) => [
        row.day.toISOString().slice(0, 10),
        {
          date: row.day.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
          visitors: row.visitors,
          signups: row.signups,
          revenue: row.revenue.toNumber(),
        },
      ]),
    );
    const series = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(since);
      day.setUTCDate(since.getUTCDate() + index);
      return (
        seriesByDay.get(day.toISOString().slice(0, 10)) ?? {
          date: day.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
          visitors: 0,
          signups: 0,
          revenue: 0,
        }
      );
    });

    return {
      dataMode: "live",
      updatedAt: new Date().toISOString(),
      metrics: [
        { id: "visitors", label: "Unique visitors", value: uniqueVisitors, formattedValue: uniqueVisitors.toLocaleString("en-US"), change: 0, delta: "flat", description: "Last 7 days" },
        { id: "conversion", label: "Conversion rate", value: conversion, formattedValue: `${conversion.toFixed(2)}%`, change: 0, delta: "flat", description: "Sign-ups per visitor" },
        { id: "revenue", label: "Total revenue", value: totals.revenue, formattedValue: `$${totals.revenue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, change: 0, delta: "flat", description: "Last 7 days" },
        { id: "events", label: "Total events", value: totals.events, formattedValue: totals.events.toLocaleString("en-US"), change: 0, delta: "flat", description: "Last 7 days" },
      ],
      series,
    };
  }
}
