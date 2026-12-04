import type {
  AnalyticsOverview,
  FunnelResult,
  RetentionCohort,
  EventDetail,
  EventExplorerOverview,
  AnalyticsAnswer,
  CountryActivity,
  SavedReport,
  SavedUserSegment,
  RealtimeSnapshot,
  UserDetail,
  UserExplorerOverview,
} from "@pulse/shared";
import { io } from "socket.io-client";

const API_URL = "/api/pulse";
const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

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

export type NotificationPreferences = {
  emailProductUpdates: boolean;
  emailWeeklySummary: boolean;
  inAppAnalyticsAlerts: boolean;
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

export async function updateOrganizationMemberRole(
  organizationId: string,
  userId: string,
  role: "ADMIN" | "ANALYST" | "VIEWER",
) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role }),
    },
  );
  if (!response.ok) throw new Error(`Member role update failed with HTTP ${response.status}`);
}

export async function removeOrganizationMember(organizationId: string, userId: string) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(userId)}`,
    { method: "DELETE", cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`Member removal failed with HTTP ${response.status}`);
}

export function getOrganizationAuditLogs(organizationId: string) {
  return getJson<Array<{
    id: string;
    action: string;
    targetType: string;
    targetId: string | null;
    details: Record<string, unknown>;
    createdAt: string;
    actor: { name: string | null; email: string } | null;
  }>>(`/organizations/${encodeURIComponent(organizationId)}/audit-logs`);
}

export function getNotificationPreferences(organizationId: string) {
  return getJson<NotificationPreferences>(
    `/organizations/${encodeURIComponent(organizationId)}/notification-preferences`,
  );
}

export async function updateNotificationPreferences(
  organizationId: string,
  preferences: NotificationPreferences,
) {
  const response = await fetch(
    `${API_URL}/organizations/${encodeURIComponent(organizationId)}/notification-preferences`,
    {
      method: "PUT",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(preferences),
    },
  );
  if (!response.ok) throw new Error(`Notification preferences update failed with HTTP ${response.status}`);
  return response.json() as Promise<NotificationPreferences>;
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
  segment?: string,
  page = 1,
  pageSize = 100,
) {
  const query = new URLSearchParams(rangeQuery(range, from, to));
  if (search?.trim()) query.set("search", search.trim());
  if (segment && segment !== "all") query.set("segment", segment);
  query.set("page", String(page));
  query.set("pageSize", String(pageSize));
  return getJson<UserExplorerOverview>(
    `/analytics/projects/${encodeURIComponent(projectId)}/users?${query.toString()}`,
  );
}

export function getProjectSegments(projectId: string) {
  return getJson<SavedUserSegment[]>(`/analytics/projects/${encodeURIComponent(projectId)}/segments`);
}

export async function saveProjectSegment(
  projectId: string,
  input: { name: string; criteria: Record<string, unknown> },
  segmentId?: string,
) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/segments${segmentId ? `/${encodeURIComponent(segmentId)}` : ""}`,
    {
      method: segmentId ? "PATCH" : "POST",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) throw new Error(`Segment save failed with HTTP ${response.status}`);
  return response.json() as Promise<SavedUserSegment>;
}

export async function deleteProjectSegment(projectId: string, segmentId: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/segments/${encodeURIComponent(segmentId)}`,
    { method: "DELETE", cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`Segment delete failed with HTTP ${response.status}`);
}

export function getProjectReports(projectId: string) {
  return getJson<SavedReport[]>(`/analytics/projects/${encodeURIComponent(projectId)}/reports`);
}

export function getProjectReportResults(projectId: string, reportId: string) {
  return getJson<{ report: Pick<SavedReport, "id" | "name">; data: unknown }>(
    `/analytics/projects/${encodeURIComponent(projectId)}/reports/${encodeURIComponent(reportId)}/results`,
  );
}

export async function saveProjectReport(
  projectId: string,
  input: { name: string; range: SavedReport["config"]["range"]; reportType: SavedReport["config"]["reportType"] },
  reportId?: string,
) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/reports${reportId ? `/${encodeURIComponent(reportId)}` : ""}`,
    {
      method: reportId ? "PATCH" : "POST",
      cache: "no-store",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) throw new Error(`Report save failed with HTTP ${response.status}`);
  return response.json() as Promise<SavedReport>;
}

export async function deleteProjectReport(projectId: string, reportId: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/reports/${encodeURIComponent(reportId)}`,
    { method: "DELETE", cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`Report delete failed with HTTP ${response.status}`);
}

export function getProjectGeography(projectId: string) {
  return getJson<CountryActivity[]>(`/analytics/projects/${encodeURIComponent(projectId)}/geography`);
}

export async function downloadProjectEventsCsv(projectId: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/export/events.csv`,
    { cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`CSV export failed with HTTP ${response.status}`);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "pulse-events.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function downloadProjectUserCsv(projectId: string, userId: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/users/${encodeURIComponent(userId)}/export.csv`,
    { cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`User data export failed with HTTP ${response.status}`);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pulse-user-${userId}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function getProjectFailedJobs(projectId: string) {
  return getJson<Array<{ id: string; name: string; failedAt: string | null; attemptsMade: number; maxAttempts: number }>>(
    `/analytics/projects/${encodeURIComponent(projectId)}/queue/failed`,
  );
}

export async function retryProjectFailedJob(projectId: string, jobId: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/queue/failed/${encodeURIComponent(jobId)}/retry`,
    { method: "POST", cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`Queue replay failed with HTTP ${response.status}`);
}

export function getApiReadiness() {
  return getJson<{
    status: string;
    checks: Record<string, string>;
    workerHeartbeat: string;
    queue: Record<string, number>;
    timestamp: string;
  }>("/health/ready");
}

export async function deleteProjectUserData(projectId: string, userId: string) {
  const response = await fetch(
    `${API_URL}/analytics/projects/${encodeURIComponent(projectId)}/users/${encodeURIComponent(userId)}/data`,
    { method: "DELETE", cache: "no-store", credentials: "include" },
  );
  if (!response.ok) throw new Error(`User data deletion failed with HTTP ${response.status}`);
  return response.json() as Promise<{ deletedEvents: number }>;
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
  return io(SOCKET_URL, { withCredentials: true, transports: ["websocket", "polling"] });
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
