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
}

export interface AnalyticsOverview {
  metrics: Metric[];
  series: AnalyticsPoint[];
  updatedAt: string;
  dataMode: "demo" | "live";
}
