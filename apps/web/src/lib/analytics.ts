import type { AnalyticsOverview } from "@pulse/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface WorkspaceOrganization {
  id: string;
  name: string;
  slug: string;
  members: Array<{ role: "OWNER" | "ADMIN" | "ANALYST" | "VIEWER" }>;
  _count: { projects: number };
}

export interface WorkspaceProject {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    cache: "no-store",
    credentials: "include",
  });
  if (!response.ok) {
    throw new Error(`Analytics API request failed with HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export function getDemoOverview() {
  return getJson<AnalyticsOverview>("/analytics/overview");
}

export function getOrganizations() {
  return getJson<WorkspaceOrganization[]>("/organizations");
}

export function getProjects(organizationId: string) {
  return getJson<WorkspaceProject[]>(
    `/organizations/${encodeURIComponent(organizationId)}/projects`,
  );
}

export function getProjectOverview(projectId: string) {
  return getJson<AnalyticsOverview>(
    `/analytics/projects/${encodeURIComponent(projectId)}/overview`,
  );
}

export async function createProject(
  organizationId: string,
  input: { name: string; slug: string },
) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}/projects`,
    {
      method: "POST",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) {
    throw new Error(`Project creation failed with HTTP ${response.status}`);
  }
  return (await response.json()) as WorkspaceProject;
}
