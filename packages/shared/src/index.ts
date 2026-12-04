export type MetricDelta = "up" | "down" | "flat";

export interface Metric {
  id: string;
  label: string;
  value: number;
  formattedValue: string;
  change: number;
  delta: MetricDelta;
  description: string;
}

export interface AnalyticsPoint {
  date: string;
  visitors: number;
  signups: number;
  revenue: number;
  events: number;
  conversions: number;
  newUsers: number;
}

export interface TopEvent {
  eventName: string;
  occurrences: number;
  uniqueUsers: number;
  change: number;
}

export interface UserActivitySummary {
  newUsers: number;
  returningUsers: number;
  dailyActiveUsers: number;
  weeklyActiveUsers: number;
  monthlyActiveUsers: number;
}

export interface AnalyticsOverview {
  metrics: Metric[];
  series: AnalyticsPoint[];
  updatedAt: string;
  dataMode: "demo" | "live";
  userActivity: UserActivitySummary;
  topEvents: TopEvent[];
  insights: string[];
}

export interface EventSummary {
  eventName: string;
  occurrences: number;
  uniqueUsers: number;
  lastSeen: string;
}

export interface EventExplorerOverview {
  totalEventTypes: number;
  totalOccurrences: number;
  eventsTrackedToday: number;
  inactiveEventTypes: number;
  events: EventSummary[];
}

export interface EventDetail {
  eventName: string;
  occurrences: number;
  uniqueUsers: number;
  lastSeen: string;
  trend: Array<{ date: string; occurrences: number; uniqueUsers: number }>;
  properties: Array<{ name: string; occurrences: number }>;
  breakdowns: Record<"platform" | "browser" | "deviceType" | "country", Array<{ value: string; occurrences: number; uniqueUsers: number }>>;
  recentEvents: Array<{
    occurredAt: string;
    userId: string | null;
    platform: string | null;
    browser: string | null;
    deviceType: string | null;
    country: string | null;
    properties: Record<string, unknown>;
  }>;
}

export interface UserSummary {
  userId: string;
  name: string | null;
  email: string | null;
  events: number;
  firstSeen: string;
  lastActive: string;
}

export interface UserExplorerOverview {
  totalUsers: number;
  totalMatchingUsers: number;
  page: number;
  pageSize: number;
  activeUsers: number;
  newUsers: number;
  returningUsers: number;
  users: UserSummary[];
}

export interface CountryActivity {
  country: string;
  occurrences: number;
  users: number;
}

export interface SavedUserSegment {
  id: string;
  name: string;
  criteria: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface SavedReport {
  id: string;
  name: string;
  config: { range: "24h" | "7d" | "30d" | "90d"; reportType: "overview" | "events" | "users" | "retention" };
  createdAt: string;
  updatedAt: string;
}

export interface UserDetail {
  totalEvents: number;
  sessions: number;
  revenue: number;
  platforms: string[];
  browsers: string[];
  deviceTypes: string[];
  countries: string[];
  firstSeen: string;
  lastActive: string;
  recentEvents: Array<{
    eventName: string;
    occurredAt: string;
    platform: string | null;
    browser: string | null;
    deviceType: string | null;
    country: string | null;
    properties: Record<string, unknown>;
  }>;
}

export interface LiveEvent {
  eventId: string;
  eventName: string;
  occurredAt: string;
  userId: string | null;
  sessionId?: string | null;
  platform?: string | null;
  browser?: string | null;
  deviceType?: string | null;
  country?: string | null;
  properties: Record<string, unknown>;
}

export interface RealtimeSnapshot {
  activeUsers: number;
  eventsPerMinute: number;
  signupsToday: number;
  activeSessions: number | null;
  sessionsAvailable: boolean;
  events: LiveEvent[];
}

export interface AnalyticsAnswer {
  supported: boolean;
  answer: string;
  explanation: string;
  range: string;
  metric?: string;
  value?: number;
  previousValue?: number;
  changePercent?: number;
  topEvents?: TopEvent[];
}

export interface FunnelStepResult {
  eventName: string;
  users: number;
  conversionRate: number;
  dropOff: number;
  averageSecondsFromPrevious: number | null;
}

export interface FunnelResult {
  id: string;
  name: string;
  steps: FunnelStepResult[];
  overallConversionRate: number;
  previousOverallConversionRate: number;
  largestDropOff: { from: string; to: string; users: number } | null;
  range: string;
}

export interface RetentionCohort {
  cohortWeek: string;
  users: number;
  day1Eligible: number;
  day1Retained: number;
  day1Rate: number;
  day7Eligible: number;
  day7Retained: number;
  day7Rate: number;
  day30Eligible: number;
  day30Retained: number;
  day30Rate: number;
}
