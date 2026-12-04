import type { AnalyticsOverview } from "@pulse/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function getOverview(): Promise<AnalyticsOverview | null> {
  try {
    const response = await fetch(`${API_URL}/analytics/overview`, {
      cache: "no-store",
      credentials: "include",
    });
    if (!response.ok) return null;
    return (await response.json()) as AnalyticsOverview;
  } catch {
    return null;
  }
}
