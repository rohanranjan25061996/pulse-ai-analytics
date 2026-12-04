import { Controller, Get } from "@nestjs/common";
import type { AnalyticsOverview } from "@pulse/shared";

const overview: AnalyticsOverview = {
  dataMode: "demo",
  updatedAt: new Date().toISOString(),
  metrics: [
    { id: "visitors", label: "Unique visitors", value: 24892, formattedValue: "24,892", change: 12.8, delta: "up", description: "Compared with previous period" },
    { id: "conversion", label: "Conversion rate", value: 4.82, formattedValue: "4.82%", change: 0.6, delta: "up", description: "Compared with previous period" },
    { id: "revenue", label: "Total revenue", value: 48290, formattedValue: "$48,290", change: 8.2, delta: "up", description: "Compared with previous period" },
    { id: "sessions", label: "Total sessions", value: 38104, formattedValue: "38,104", change: -2.4, delta: "down", description: "Compared with previous period" }
  ],
  series: [
    { date: "Mon", visitors: 3200, signups: 180, revenue: 5200 },
    { date: "Tue", visitors: 4100, signups: 220, revenue: 6100 },
    { date: "Wed", visitors: 3700, signups: 205, revenue: 5800 },
    { date: "Thu", visitors: 5100, signups: 290, revenue: 7900 },
    { date: "Fri", visitors: 4600, signups: 260, revenue: 7200 },
    { date: "Sat", visitors: 5800, signups: 330, revenue: 9100 },
    { date: "Sun", visitors: 4900, signups: 280, revenue: 6990 }
  ]
};

@Controller("analytics")
export class AnalyticsController {
  @Get("overview")
  getOverview(): AnalyticsOverview {
    return overview;
  }
}
