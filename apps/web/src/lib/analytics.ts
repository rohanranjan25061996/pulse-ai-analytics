import type {
  AnalyticsOverview,
  FunnelResult,
  RetentionCohort,
  EventDetail,
  EventExplorerOverview,
  AnalyticsAnswer,
  RealtimeSnapshot,
  UserDetail,
  UserExplorerOverview,
} from "@pulse/shared";
import { io } from "socket.io-client";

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

export type AnalyticsRange = "24h" | "7d" | "30d" | "90d" | "custom";
export type ProjectApiKey = {
  id: string;
  name: string;
  prefix: string;
  lastFour: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export type OrganizationMember = {
  role: "OWNER" | "ADMIN" | "ANALYST" | "VIEWER";
  createdAt: string;
  user: { id: string; name: string | null; email: string };
};

export type OrganizationInvitation = {
  id: string;
  email: string;
  role: "ADMIN" | "ANALYST" | "VIEWER";
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
};

export type SavedFunnel = {
  id: string;
  name: string;
  steps: string[];
  createdAt: string;
  updatedAt: string;
};

export async function updateOrganization(
  organizationId: string,
  input: { name: string },
) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}`,
    {
      method: "PATCH",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) {
    throw new Error(`Workspace update failed with HTTP ${response.status}`);
  }
  return (await response.json()) as Pick<WorkspaceOrganization, "id" | "name" | "slug">;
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

export function getOrganizationMembers(organizationId: string) {
  return getJson<OrganizationMember[]>(
    `/organizations/${encodeURIComponent(organizationId)}/members`,
  );
}

export function getOrganizationInvitations(organizationId: string) {
  return getJson<OrganizationInvitation[]>(
    `/organizations/${encodeURIComponent(organizationId)}/invitations`,
  );
}

export async function inviteOrganizationMember(
  organizationId: string,
  input: { email: string; role: "ADMIN" | "ANALYST" | "VIEWER" },
) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}/invitations`,
    {
      method: "POST",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) throw new Error(`Member invitation failed with HTTP ${response.status}`);
  return response.json() as Promise<{ alreadyMember: boolean; invitationUrl?: string; expiresAt?: string }>;
}

export function getProjects(organizationId: string) {
  return getJson<WorkspaceProject[]>(
    `/organizations/${encodeURIComponent(organizationId)}/projects`,
  );
}

export function getProjectOverview(
  projectId: string,
  range: AnalyticsRange = "7d",
  from?: string,
  to?: string,
) {
  const query = new URLSearchParams({ range });
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  return getJson<AnalyticsOverview>(
    `/analytics/projects/${encodeURIComponent(projectId)}/overview?${query.toString()}`,
  );
}

function rangeQuery(range: AnalyticsRange, from?: string, to?: string) {
  const query = new URLSearchParams({ range });
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  return query.toString();
}

export function getProjectEvents(projectId: string, range: AnalyticsRange, from?: string, to?: string) {
  return getJson<EventExplorerOverview>(
    `/analytics/projects/${encodeURIComponent(projectId)}/events?${rangeQuery(range, from, to)}`,
  );
}

export function getProjectEventDetail(
  projectId: string,
  eventName: string,
  range: AnalyticsRange,
  from?: string,
  to?: string,
) {
  return getJson<EventDetail>(
    `/analytics/projects/${encodeURIComponent(projectId)}/events/${encodeURIComponent(eventName)}?${rangeQuery(range, from, to)}`,
  );
}

export function getProjectUsers(
  projectId: string,
  range: AnalyticsRange,
  from?: string,
  to?: string,
  search?: string,
  segment?: "all" | "signup-no-purchase" | "repeat-purchaser" | "inactive-30d",
) {
  const query = new URLSearchParams(rangeQuery(range, from, to));
  if (search?.trim()) query.set("search", search.trim());
  if (segment && segment !== "all") query.set("segment", segment);
  return getJson<UserExplorerOverview>(
    `/analytics/projects/${encodeURIComponent(projectId)}/users?${query.toString()}`,
  );
}

export function getProjectRetention(projectId: string) {
  return getJson<RetentionCohort[]>(
    `/analytics/projects/${encodeURIComponent(projectId)}/retention`,
  );
}

export function getProjectUserDetail(projectId: string, userId: string) {
  return getJson<UserDetail>(
    `/analytics/projects/${encodeURIComponent(projectId)}/users/${encodeURIComponent(userId)}`,
  );
}

export function getProjectRealtime(projectId: string) {
  return getJson<RealtimeSnapshot>(
    `/analytics/projects/${encodeURIComponent(projectId)}/realtime`,
  );
}

export function getProjectFunnels(projectId: string) {
  return getJson<SavedFunnel[]>(
    `/analytics/projects/${encodeURIComponent(projectId)}/funnels`,
  );
}

export async function saveProjectFunnel(
  projectId: string,
  input: { name: string; steps: string[] },
  funnelId?: string,
) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/funnels${funnelId ? `/${encodeURIComponent(funnelId)}` : ""}`,
    {
      method: funnelId ? "PATCH" : "POST",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) throw new Error(`Funnel save failed with HTTP ${response.status}`);
  return response.json() as Promise<SavedFunnel>;
}

export async function deleteProjectFunnel(projectId: string, funnelId: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/funnels/${encodeURIComponent(funnelId)}`,
    { method: "DELETE", cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`Funnel delete failed with HTTP ${response.status}`);
}

export function getProjectFunnelResults(
  projectId: string,
  funnelId: string,
  range: AnalyticsRange,
) {
  return getJson<FunnelResult>(
    `/analytics/projects/${encodeURIComponent(projectId)}/funnels/${encodeURIComponent(funnelId)}/results?${new URLSearchParams({ range })}`,
  );
}

export async function askProjectAnalytics(projectId: string, question: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/ask`,
    {
      method: "POST",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question }),
    },
  );
  if (!response.ok) throw new Error(`Analytics question failed with HTTP ${response.status}`);
  return response.json() as Promise<AnalyticsAnswer>;
}

export function connectRealtime() {
  return io(API_URL, { withCredentials: true, transports: ["websocket", "polling"] });
}

export async function listProjectKeys(organizationId: string, projectId: string) {
  return getJson<ProjectApiKey[]>(
    `/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/keys`,
  );
}

export async function createProjectKey(organizationId: string, projectId: string, name: string) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/keys`,
    {
      method: "POST",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    },
  );
  if (!response.ok) throw new Error(`API key creation failed with HTTP ${response.status}`);
  return response.json() as Promise<ProjectApiKey & { key: string }>;
}

export async function revokeProjectKey(organizationId: string, projectId: string, keyId: string) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/keys/${encodeURIComponent(keyId)}`,
    { method: "DELETE", cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`API key revocation failed with HTTP ${response.status}`);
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
