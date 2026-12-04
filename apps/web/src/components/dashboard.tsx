"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, ChevronDown,
  Command, Download, LayoutDashboard, LifeBuoy, Search, Settings2, Sparkles,
  Users, Zap, BarChart3, MousePointerClick, CircleHelp, Plus, FolderKanban,
  Check, X, ExternalLink, Save, Code2, Copy, KeyRound, UserPlus, Trash2,
  Globe2, FileText, ChevronLeft, ChevronRight, ShieldCheck
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";
import type {
  AnalyticsOverview,
  AnalyticsAnswer,
  FunnelResult,
  EventDetail,
  EventExplorerOverview,
  LiveEvent,
  RealtimeSnapshot,
  RetentionCohort,
  UserDetail,
  UserExplorerOverview,
  UserSummary,
  CountryActivity,
  SavedReport,
  SavedUserSegment,
} from "@pulse/shared";
import {
  createProject,
  askProjectAnalytics,
  connectRealtime,
  createProjectKey,
  getProjectRealtime,
  getProjectRetention,
  getProjectEventDetail,
  getProjectFunnelResults,
  getProjectEvents,
  getProjectFunnels,
  getProjectUserDetail,
  getDemoOverview,
  getOrganizations,
  getProjectOverview,
  getProjectUsers,
  getProjects,
  getOrganizationInvitations,
  getOrganizationMembers,
  inviteOrganizationMember,
  listProjectKeys,
  revokeProjectKey,
  saveProjectFunnel,
  deleteProjectFunnel,
  getProjectSegments,
  saveProjectSegment,
  deleteProjectSegment,
  getProjectReports,
  saveProjectReport,
  deleteProjectReport,
  getProjectReportResults,
  getProjectGeography,
  downloadProjectEventsCsv,
  downloadProjectUserCsv,
  deleteProjectUserData,
  getOrganizationAuditLogs,
  getNotificationPreferences,
  updateNotificationPreferences,
  updateOrganizationMemberRole,
  removeOrganizationMember,
  getProjectFailedJobs,
  retryProjectFailedJob,
  getApiReadiness,
  updateOrganization,
  type AnalyticsRange,
  type WorkspaceOrganization,
  type WorkspaceProject,
  type ProjectApiKey,
  type SavedFunnel,
  type OrganizationInvitation,
  type OrganizationMember,
  type NotificationPreferences,
} from "@/lib/analytics";

const GeographyMap = dynamic(() => import("./geography-map"), {
  ssr: false,
  loading: () => <div className="geography-map-loading" role="status">Loading interactive map…</div>,
});

const fallback: AnalyticsOverview = {
  dataMode: "demo",
  updatedAt: "2026-12-04T00:00:00.000Z",
  metrics: [
    { id: "events", label: "Total events", value: 38104, formattedValue: "38,104", change: 8.4, delta: "up", description: "Compared with previous period" },
    { id: "visitors", label: "Active users", value: 24892, formattedValue: "24,892", change: 12.8, delta: "up", description: "Compared with previous period" },
    { id: "new-users", label: "New users", value: 3482, formattedValue: "3,482", change: 10.1, delta: "up", description: "First seen in this period" },
    { id: "conversion", label: "Conversion rate", value: 4.82, formattedValue: "4.82%", change: 0.6, delta: "up", description: "Sign-ups per active user" },
    { id: "revenue", label: "Revenue", value: 48290, formattedValue: "$48,290", change: 8.2, delta: "up", description: "Revenue events in this period" }
  ],
  series: [
    { date: "Mon", visitors: 3200, signups: 180, revenue: 5200, events: 4200, conversions: 180, newUsers: 120 },
    { date: "Tue", visitors: 4100, signups: 220, revenue: 6100, events: 5100, conversions: 220, newUsers: 140 },
    { date: "Wed", visitors: 3700, signups: 205, revenue: 5800, events: 4800, conversions: 205, newUsers: 130 },
    { date: "Thu", visitors: 5100, signups: 290, revenue: 7900, events: 6400, conversions: 290, newUsers: 180 },
    { date: "Fri", visitors: 4600, signups: 260, revenue: 7200, events: 5900, conversions: 260, newUsers: 160 },
    { date: "Sat", visitors: 5800, signups: 330, revenue: 9100, events: 6800, conversions: 330, newUsers: 200 },
    { date: "Sun", visitors: 4900, signups: 280, revenue: 6990, events: 4904, conversions: 280, newUsers: 150 }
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
  insights: ["Demo data is shown here. Connect a project to see insights calculated from your events."],
};

const nav = [
  { label: "Overview", icon: LayoutDashboard, active: true },
  { label: "Analytics", icon: BarChart3 },
  { label: "Real-time", icon: Activity, badge: "LIVE" },
  { label: "Events", icon: Zap },
  { label: "Users", icon: Users },
  { label: "Funnels", icon: MousePointerClick },
  { label: "Retention", icon: Activity },
  { label: "Reports", icon: FileText },
  { label: "Geography", icon: Globe2 },
  { label: "Setup", icon: Code2 }
];

function formatLocalDateInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const countryDisplayNames = new Intl.DisplayNames(["en"], { type: "region" });
const recommendedEventNames = [
  "signup_completed",
  "onboarding_completed",
  "feature_used",
  "checkout_started",
  "purchase_completed",
] as const;
const recommendedEventNameSet = new Set<string>(recommendedEventNames);

function getCountryDisplayName(countryCode: string) {
  const normalizedCode = countryCode.toUpperCase();
  return /^[A-Z]{2}$/.test(normalizedCode)
    ? countryDisplayNames.of(normalizedCode) ?? normalizedCode
    : normalizedCode;
}

type IpLocation = {
  countryCode: string;
  latitude: number;
  longitude: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getCurrentIpLocation(signal: AbortSignal): Promise<IpLocation> {
  const response = await fetch("https://ipapi.co/json/", { cache: "no-store", signal });
  if (!response.ok) throw new Error(`Location lookup failed (HTTP ${response.status})`);
  const data: unknown = await response.json();
  if (!isRecord(data)) throw new Error("Location lookup returned invalid data");

  const result = data;
  const countryCode = typeof result.country_code === "string" ? result.country_code.toUpperCase() : "";
  const latitude = typeof result.latitude === "number" ? result.latitude : Number.NaN;
  const longitude = typeof result.longitude === "number" ? result.longitude : Number.NaN;
  if (!/^[A-Z]{2}$/.test(countryCode) || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error("Location lookup did not return a valid country and map position");
  }
  return { countryCode, latitude, longitude };
}

function GeographyExplorerView({ projectId }: { projectId: string }) {
  const [countries, setCountries] = useState<CountryActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentLocation, setCurrentLocation] = useState<IpLocation | null>(null);
  const [locationLoading, setLocationLoading] = useState(true);
  const [locationError, setLocationError] = useState("");
  const [locationAttempt, setLocationAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getProjectGeography(projectId).then((result) => {
      if (active) setCountries(result);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Unable to load country activity");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [projectId]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setLocationError("Location lookup timed out. Check your connection and retry.");
      setLocationLoading(false);
      controller.abort();
    }, 10_000);
    getCurrentIpLocation(controller.signal)
      .then(setCurrentLocation)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setLocationError(cause instanceof Error ? cause.message : "Unable to detect your approximate country");
        }
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!controller.signal.aborted) setLocationLoading(false);
      });
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [locationAttempt]);

  const rankedCountries = [...countries].sort((left, right) => right.occurrences - left.occurrences);
  const maximum = Math.max(1, ...rankedCountries.map(({ occurrences }) => occurrences));
  const currentCountry = currentLocation ? getCountryDisplayName(currentLocation.countryCode) : null;
  return <>
    <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> YOUR APPROXIMATE LOCATION</div><h1>Geography</h1><p>{currentCountry ? `Your current country is ${currentCountry}.` : "Detecting your current country from your IP address…"}</p><p className="geography-privacy-note">Approximate IP lookup uses <a href="https://ipapi.co/" target="_blank" rel="noreferrer">ipapi.co</a>, which receives your IP address. It is not GPS and is separate from project event data.</p></div></section>
    {error && <p className="projects-error" role="alert">{error}</p>}
    <section className="panel geography-panel" aria-busy={loading}>
      <div className="panel-heading"><div><h2>{currentCountry ?? "Current location"}</h2><p>{locationLoading ? "Detecting approximate IP location…" : currentCountry ? "Approximate location from your network IP" : "Current country could not be detected"}</p></div>{currentCountry && <span className="country-code">{currentLocation?.countryCode}</span>}</div>
      {locationError && <p className="projects-error location-error" role="alert">{locationError} <button type="button" className="text-button" onClick={() => { setLocationLoading(true); setLocationError(""); setLocationAttempt((attempt) => attempt + 1); }}>Retry</button></p>}
      <div className="geography-map"><GeographyMap latitude={currentLocation?.latitude ?? null} longitude={currentLocation?.longitude ?? null} countryName={currentCountry} /></div>
      <p className="settings-hint geography-map-attribution">Map tiles © OpenStreetMap contributors.</p>
      <div className="country-activity-heading"><div><h3>Project activity by country</h3><p>Based only on country codes included in your project events.</p></div></div>
      {!loading && countries.length === 0 && <p className="explorer-empty">No country context has been captured yet. Send an ISO 3166-1 alpha-2 country code with your events.</p>}
      {rankedCountries.length > 0 && <div className="country-rankings">{rankedCountries.map((country) => <div className="country-ranking" key={country.country}><span className="country-code">{country.country.toUpperCase()}</span><strong>{getCountryDisplayName(country.country)}</strong><span className="country-events">{country.occurrences.toLocaleString()} events</span><small>{country.users.toLocaleString()} users</small><i><b style={{ width: `${Math.max(3, (country.occurrences / maximum) * 100)}%` }} /></i></div>)}</div>}
    </section>
  </>;
}

function FunnelEventSelect({
  step,
  index,
  eventNames,
  disabled,
  onChange,
}: {
  step: string;
  index: number;
  eventNames: string[];
  disabled: boolean;
  onChange: (eventName: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const observedEvents = eventNames;
  const suggestedEvents = useMemo(
    () => recommendedEventNames.filter((eventName) => !observedEvents.includes(eventName)),
    [observedEvents],
  );
  const eventIsUnobserved = step && !observedEvents.includes(step) && !recommendedEventNameSet.has(step);
  const options = useMemo(
    () => [...(eventIsUnobserved ? [step] : []), ...observedEvents, ...suggestedEvents],
    [eventIsUnobserved, observedEvents, step, suggestedEvents],
  );

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    const selectedIndex = Math.max(0, options.indexOf(step));
    optionRefs.current[selectedIndex]?.focus();
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [open, options, step]);

  function focusOption(currentIndex: number, direction: -1 | 1) {
    const nextIndex = (currentIndex + direction + options.length) % options.length;
    optionRefs.current[nextIndex]?.focus();
  }

  function renderOption(eventName: string, optionIndex: number) {
    return (
      <button
        key={`${optionIndex}-${eventName}`}
        type="button"
        role="option"
        aria-selected={step === eventName}
        className="funnel-event-option"
        ref={(element) => { optionRefs.current[optionIndex] = element; }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            focusOption(optionIndex, event.key === "ArrowDown" ? 1 : -1);
          } else if (event.key === "Escape") {
            setOpen(false);
            triggerRef.current?.focus();
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            optionRefs.current[event.key === "Home" ? 0 : options.length - 1]?.focus();
          }
        }}
        onClick={() => { onChange(eventName); setOpen(false); triggerRef.current?.focus(); }}
      >
        {eventName}{step === eventName && <Check size={14} />}
      </button>
    );
  }

  return (
    <div className="funnel-event-picker" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="funnel-event-trigger"
        aria-label={`Funnel step ${index + 1}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `funnel-event-listbox-${index}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((isOpen) => !isOpen)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            setOpen(false);
          }
        }}
      >
        <span className={step ? "funnel-event-value" : "funnel-event-placeholder"}>
          {step || "Choose event…"}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div id={`funnel-event-listbox-${index}`} className="funnel-event-menu" role="listbox" aria-label={`Events for funnel step ${index + 1}`} onBlur={(event) => {
          const nextTarget = event.relatedTarget;
          if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) setOpen(false);
        }}>
          {eventIsUnobserved && (
            <div className="funnel-event-group" role="group" aria-label="Saved event not recently observed">
              <span className="funnel-event-group-label">Saved event · not recently observed</span>
              {renderOption(step, 0)}
            </div>
          )}
          {observedEvents.length > 0 && (
            <div className="funnel-event-group" role="group" aria-label="Observed events">
              <span className="funnel-event-group-label">Observed events</span>
              {observedEvents.map((eventName, optionIndex) => {
                const refIndex = (eventIsUnobserved ? 1 : 0) + optionIndex;
                return renderOption(eventName, refIndex);
              })}
            </div>
          )}
          {suggestedEvents.length > 0 && (
            <div className="funnel-event-group" role="group" aria-label="Suggested events">
              <span className="funnel-event-group-label">Suggested events · track these first</span>
              {suggestedEvents.map((eventName, optionIndex) => {
                const refIndex = (eventIsUnobserved ? 1 : 0) + observedEvents.length + optionIndex;
                return renderOption(eventName, refIndex);
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SavedReportsView({
  projectId,
  canManage,
}: {
  projectId: string;
  canManage: boolean;
}) {
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [name, setName] = useState("");
  const [range, setRange] = useState<SavedReport["config"]["range"]>("7d");
  const [reportType, setReportType] = useState<SavedReport["config"]["reportType"]>("overview");
  const [result, setResult] = useState<string>("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getProjectReports(projectId).then((items) => {
      if (active) setReports(items);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Unable to load saved reports");
    });
    return () => { active = false; };
  }, [projectId]);

  async function saveReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = await saveProjectReport(projectId, { name: name.trim(), range, reportType });
      setReports((current) => [saved, ...current.filter(({ id }) => id !== saved.id)]);
      setName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save report");
    } finally {
      setBusy(false);
    }
  }

  async function runReport(reportId: string) {
    setBusy(true);
    setError("");
    setResult("");
    try {
      const response = await getProjectReportResults(projectId, reportId);
      setResult(JSON.stringify(response.data, null, 2));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to run report");
    } finally {
      setBusy(false);
    }
  }

  async function removeReport(reportId: string) {
    setBusy(true);
    setError("");
    try {
      await deleteProjectReport(projectId, reportId);
      setReports((current) => current.filter(({ id }) => id !== reportId));
      setResult("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete report");
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv() {
    setBusy(true);
    setError("");
    try {
      await downloadProjectEventsCsv(projectId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to export events");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> REUSABLE ANALYTICS</div><h1>Reports</h1><p>Save a report definition, rerun it against current project data, or export retained events as CSV.</p></div><button className="secondary-button" type="button" disabled={busy} onClick={() => void exportCsv()}><Download size={14} />Export events CSV</button></section>
    {error && <p className="projects-error" role="alert">{error}</p>}
    {canManage && <form className="report-builder panel" onSubmit={(event) => void saveReport(event)}>
      <label className="settings-field"><span>Report name</span><input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={100} required /></label>
      <label className="settings-field select-field"><span>Data view</span><select value={reportType} onChange={(event) => setReportType(event.target.value as SavedReport["config"]["reportType"])}><option value="overview">Overview</option><option value="events">Events</option><option value="users">Users</option><option value="retention">Retention</option></select><ChevronDown size={14} aria-hidden="true" /></label>
      <label className="settings-field select-field"><span>Period</span><select value={range} onChange={(event) => setRange(event.target.value as SavedReport["config"]["range"])}><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option></select><ChevronDown size={14} aria-hidden="true" /></label>
      <button className="primary-button" type="submit" disabled={busy || !name.trim()}><Save size={14} />Save report</button>
    </form>}
    <section className="panel explorer-panel">
      <div className="panel-heading"><div><h2>Saved reports</h2><p>Reports rerun from persisted data, not cached samples.</p></div></div>
      {reports.length ? <div className="settings-list">{reports.map((report) => <div className="settings-list-row" key={report.id}><span className="settings-list-icon"><FileText size={15} /></span><div><strong>{report.name}</strong><small>{report.config.reportType} · last {report.config.range} · updated {new Date(report.updatedAt).toLocaleDateString()}</small></div><button className="secondary-button" type="button" disabled={busy} onClick={() => void runReport(report.id)}>Run</button>{canManage && <button className="icon-button danger-button" type="button" aria-label={`Delete ${report.name}`} disabled={busy} onClick={() => void removeReport(report.id)}><Trash2 size={14} /></button>}</div>)}</div> : <p className="explorer-empty">No saved reports yet.</p>}
    </section>
    {result && <section className="panel report-results"><div className="panel-heading"><div><h2>Report results</h2><p>Current calculation from your selected report.</p></div><button type="button" className="icon-button" aria-label="Close report results" onClick={() => setResult("")}><X size={15} /></button></div><pre>{result}</pre></section>}
  </>;
}

function isValidCustomRange(from: string, to: string) {
  if (!from || !to || from > to) return false;
  const dayCount = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  return dayCount <= 90 && to <= formatLocalDateInput(new Date());
}

function MetricCard({
  metric,
  series,
}: {
  metric: AnalyticsOverview["metrics"][number];
  series: AnalyticsOverview["series"];
}) {
  const positive = metric.delta === "up";
  const seriesKeyByMetric: Record<
    string,
    keyof Pick<AnalyticsOverview["series"][number], "events" | "visitors" | "newUsers" | "conversions" | "revenue">
  > = {
    events: "events",
    visitors: "visitors",
    "new-users": "newUsers",
    conversion: "conversions",
    revenue: "revenue",
  };
  const seriesKey = seriesKeyByMetric[metric.id];
  const points: number[] = seriesKey ? series.map((point) => point[seriesKey]) : [];
  const max = Math.max(...points, 1);
  const polyline = points.map((point, index) => {
    const x = points.length > 1 ? (index / (points.length - 1)) * 100 : 50;
    const y = 28 - (point / max) * 24;
    return `${x},${y}`;
  }).join(" ");
  return <article className="metric-card">
    <div className="metric-top"><span>{metric.label}</span><span className="metric-icon"><Activity size={16} /></span></div>
    <div className="metric-value">{metric.formattedValue}</div>
    <svg className="metric-sparkline" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      {points.length > 0 && <polyline points={polyline} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
    <div className="metric-foot">
      <span className={positive ? "change positive" : "change negative"}>
        {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
        {Math.abs(metric.change)}%
      </span>
      <span className="muted">{metric.description}</span>
    </div>
  </article>;
}

function EventExplorerView({
  liveMode,
  projectSelected,
  data,
  detail,
  loading,
  error,
  selectedEventName,
  onSelectEvent,
  onCloseDetail,
}: {
  liveMode: boolean;
  projectSelected: boolean;
  data: EventExplorerOverview | null;
  detail: EventDetail | null;
  loading: boolean;
  error: string;
  selectedEventName: string;
  onSelectEvent: (eventName: string) => void;
  onCloseDetail: () => void;
}) {
  if (!liveMode || !projectSelected) return <section className="demo-banner"><div className="demo-banner-icon"><Zap size={17} /></div><div><strong>Connect a project to explore events</strong><span>Event tables are populated from events received by your project.</span></div></section>;
  return <>
    {error && <p className="projects-error" role="alert">{error}</p>}
    <section className="explorer-stats" aria-busy={loading}>
      <article className="metric-card"><span>Total event types</span><strong>{data?.totalEventTypes ?? 0}</strong></article>
      <article className="metric-card"><span>Occurrences in period</span><strong>{data?.totalOccurrences.toLocaleString() ?? "0"}</strong></article>
      <article className="metric-card"><span>Events tracked today</span><strong>{data?.eventsTrackedToday.toLocaleString() ?? "0"}</strong></article>
      <article className="metric-card"><span>Inactive event types</span><strong>{data?.inactiveEventTypes ?? 0}</strong></article>
    </section>
    <section className="panel explorer-panel">
      <div className="panel-heading"><div><h2>Event explorer</h2><p>Events recorded for the selected date range.</p></div><span className="muted">{data?.events.length ?? 0} event types shown</span></div>
      {loading && !data ? <p className="explorer-empty">Loading events…</p> : data?.events.length ? (
        <div className="explorer-table-wrap"><table className="explorer-table"><thead><tr><th>Event</th><th>Occurrences</th><th>Unique users</th><th>Last seen</th></tr></thead><tbody>
          {data.events.map((event) => <tr key={event.eventName} className={event.eventName === selectedEventName ? "selected-row" : ""}>
            <td><button className="event-name-button" type="button" onClick={() => onSelectEvent(event.eventName)}>{event.eventName}</button></td>
            <td>{event.occurrences.toLocaleString()}</td><td>{event.uniqueUsers.toLocaleString()}</td><td>{new Date(event.lastSeen).toLocaleString()}</td>
          </tr>)}
        </tbody></table></div>
      ) : <p className="explorer-empty">{loading ? "Loading events…" : "No events have been recorded for this period."}</p>}
    </section>
    {selectedEventName && detail && <section className="panel explorer-panel event-detail-panel">
      <div className="panel-heading"><div><span className="eyebrow">EVENT DETAILS</span><h2>{detail.eventName}</h2><p>{detail.occurrences.toLocaleString()} occurrences · {detail.uniqueUsers.toLocaleString()} unique users · last seen {new Date(detail.lastSeen).toLocaleString()}</p></div><button className="secondary-button" type="button" onClick={onCloseDetail}>Close details</button></div>
      <div className="event-dimension-grid">{(["platform", "browser", "deviceType", "country"] as const).map((dimension) => <div key={dimension}><h3>{dimension === "deviceType" ? "Device" : dimension}</h3>{detail.breakdowns[dimension].length ? detail.breakdowns[dimension].slice(0, 5).map((item) => <div className="dimension-row" key={item.value}><span>{item.value}</span><b>{item.occurrences.toLocaleString()}</b><small>{item.uniqueUsers.toLocaleString()} users</small></div>) : <p className="explorer-empty">Not captured</p>}</div>)}</div>
      <div className="event-detail-grid">
        <div><h3>Event trend</h3><div className="chart-wrap event-detail-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={detail.trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 10 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 10 }} /><Tooltip /><Area dataKey="occurrences" isAnimationActive={false} stroke="#6d5dfc" fill="#6d5dfc22" /></AreaChart></ResponsiveContainer></div></div>
        <div><h3>Properties</h3>{detail.properties.length ? <ul className="property-list">{detail.properties.map((property) => <li key={property.name}><code>{property.name}</code><span>{property.occurrences} events</span></li>)}</ul> : <p className="explorer-empty">No properties were recorded.</p>}</div>
      </div>
      <h3>Recent occurrences</h3>
      <div className="explorer-table-wrap"><table className="explorer-table"><thead><tr><th>Time</th><th>User</th><th>Platform</th><th>Device</th><th>Country</th><th>Properties</th></tr></thead><tbody>{detail.recentEvents.map((event, index) => <tr key={`${event.occurredAt}-${index}`}><td>{new Date(event.occurredAt).toLocaleString()}</td><td>{event.userId ?? "Unknown"}</td><td>{event.platform ?? "—"}</td><td>{event.deviceType ?? "—"}</td><td>{event.country ?? "—"}</td><td><code>{JSON.stringify(event.properties)}</code></td></tr>)}</tbody></table></div>
    </section>}
    {selectedEventName && !detail && !error && <p className="explorer-empty">Loading event details…</p>}
  </>;
}

function VirtualizedUsersTable({
  users,
  onSelectUser,
}: {
  users: UserSummary[];
  onSelectUser: (user: UserSummary) => void;
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const rowHeight = 48;
  const viewportHeight = 480;
  const overscan = 6;
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
  const visibleUsers = users.slice(first, first + visibleCount);
  const topSpace = first * rowHeight;
  const bottomSpace = Math.max(0, (users.length - first - visibleUsers.length) * rowHeight);
  return <div
    className="explorer-table-wrap virtual-table-viewport"
    style={{ height: viewportHeight, overflowY: "auto" }}
    onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
  >
    <table className="explorer-table">
      <thead><tr><th>User</th><th>Email</th><th>Events</th><th>First seen</th><th>Last active</th></tr></thead>
      <tbody>
        {topSpace > 0 && <tr aria-hidden="true" className="virtual-spacer-row"><td colSpan={5} style={{ height: topSpace }} /></tr>}
        {visibleUsers.map((user) => <tr key={user.userId} style={{ height: rowHeight }}>
          <td><button className="event-name-button" type="button" onClick={() => onSelectUser(user)}>{user.name || user.userId}</button></td>
          <td>{user.email ?? "—"}</td>
          <td>{user.events.toLocaleString()}</td>
          <td>{new Date(user.firstSeen).toLocaleString()}</td>
          <td>{new Date(user.lastActive).toLocaleString()}</td>
        </tr>)}
        {bottomSpace > 0 && <tr aria-hidden="true" className="virtual-spacer-row"><td colSpan={5} style={{ height: bottomSpace }} /></tr>}
      </tbody>
    </table>
  </div>;
}

function UserExplorerView({
  liveMode,
  projectSelected,
  projectId,
  canManage,
  data,
  loading,
  error,
  search,
  segment,
  page,
  selectedUser,
  profile,
  profileLoading,
  profileError,
  onSearchChange,
  onSegmentChange,
  onPageChange,
  onDataDeleted,
  onSelectUser,
  onCloseProfile,
}: {
  liveMode: boolean;
  projectSelected: boolean;
  projectId: string;
  canManage: boolean;
  data: UserExplorerOverview | null;
  loading: boolean;
  error: string;
  search: string;
  segment: string;
  page: number;
  selectedUser: UserSummary | null;
  profile: UserDetail | null;
  profileLoading: boolean;
  profileError: string;
  onSearchChange: (value: string) => void;
  onSegmentChange: (value: string) => void;
  onPageChange: (value: number) => void;
  onDataDeleted: () => void;
  onSelectUser: (user: UserSummary) => void;
  onCloseProfile: () => void;
}) {
  const [savedSegments, setSavedSegments] = useState<SavedUserSegment[]>([]);
  const [manageSegments, setManageSegments] = useState(false);
  const [segmentName, setSegmentName] = useState("");
  const [segmentEventName, setSegmentEventName] = useState("");
  const [segmentCountry, setSegmentCountry] = useState("");
  const [segmentPlatform, setSegmentPlatform] = useState("");
  const [segmentMinEvents, setSegmentMinEvents] = useState("");
  const [segmentInactiveDays, setSegmentInactiveDays] = useState("");
  const [segmentBusy, setSegmentBusy] = useState(false);
  const [segmentError, setSegmentError] = useState("");

  useEffect(() => {
    if (!projectId || !liveMode) {
      setSavedSegments([]);
      return;
    }
    let active = true;
    getProjectSegments(projectId).then((segments) => {
      if (active) setSavedSegments(segments);
    }).catch((cause: unknown) => {
      if (active) setSegmentError(cause instanceof Error ? cause.message : "Unable to load saved segments");
    });
    return () => { active = false; };
  }, [liveMode, projectId]);

  async function createSegment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || segmentBusy) return;
    setSegmentBusy(true);
    setSegmentError("");
    const criteria: Record<string, unknown> = {};
    if (segmentEventName.trim()) criteria.eventName = segmentEventName.trim();
    if (segmentCountry.trim()) criteria.country = segmentCountry.trim().toUpperCase();
    if (segmentPlatform) criteria.platform = segmentPlatform;
    if (segmentMinEvents) criteria.minEvents = Number(segmentMinEvents);
    if (segmentInactiveDays) criteria.inactiveDays = Number(segmentInactiveDays);
    try {
      const saved = await saveProjectSegment(projectId, { name: segmentName.trim(), criteria });
      setSavedSegments((current) => [saved, ...current.filter(({ id }) => id !== saved.id)]);
      setSegmentName("");
      setSegmentEventName("");
      setSegmentCountry("");
      setSegmentPlatform("");
      setSegmentMinEvents("");
      setSegmentInactiveDays("");
      setManageSegments(false);
      onSegmentChange(saved.id);
      onPageChange(1);
    } catch (cause) {
      setSegmentError(cause instanceof Error ? cause.message : "Unable to save segment");
    } finally {
      setSegmentBusy(false);
    }
  }

  async function removeSegment(segmentId: string) {
    if (!canManage || segmentBusy) return;
    setSegmentBusy(true);
    setSegmentError("");
    try {
      await deleteProjectSegment(projectId, segmentId);
      setSavedSegments((current) => current.filter(({ id }) => id !== segmentId));
      if (segment === segmentId) onSegmentChange("all");
    } catch (cause) {
      setSegmentError(cause instanceof Error ? cause.message : "Unable to delete segment");
    } finally {
      setSegmentBusy(false);
    }
  }

  async function exportUser(user: UserSummary) {
    try {
      await downloadProjectUserCsv(projectId, user.userId);
    } catch (cause) {
      setSegmentError(cause instanceof Error ? cause.message : "Unable to export user data");
    }
  }

  async function eraseUser(user: UserSummary) {
    if (!canManage || !window.confirm(`Permanently delete retained event data for ${user.name || user.userId}?`)) return;
    setSegmentBusy(true);
    setSegmentError("");
    try {
      await deleteProjectUserData(projectId, user.userId);
      onCloseProfile();
      onPageChange(1);
      onDataDeleted();
    } catch (cause) {
      setSegmentError(cause instanceof Error ? cause.message : "Unable to delete user data");
    } finally {
      setSegmentBusy(false);
    }
  }

  if (!liveMode || !projectSelected) return <section className="demo-banner"><div className="demo-banner-icon"><Users size={17} /></div><div><strong>Connect a project to explore users</strong><span>User profiles are based on identities present in your project event stream.</span></div></section>;
  return <>
    {error && <p className="projects-error" role="alert">{error}</p>}
    <section className="explorer-stats" aria-busy={loading}>
      <article className="metric-card"><span>Total users in retained events</span><strong>{data?.totalUsers.toLocaleString() ?? "0"}</strong></article>
      <article className="metric-card"><span>Active in period</span><strong>{data?.activeUsers.toLocaleString() ?? "0"}</strong></article>
      <article className="metric-card"><span>New users</span><strong>{data?.newUsers.toLocaleString() ?? "0"}</strong></article>
      <article className="metric-card"><span>Returning users</span><strong>{data?.returningUsers.toLocaleString() ?? "0"}</strong></article>
    </section>
    <section className="panel explorer-panel">
      <div className="panel-heading user-explorer-heading"><div><h2>User directory</h2><p>Identities inferred from tracked events.</p></div><div className="user-explorer-filters"><label className="select-button"><span className="sr-only">User segment</span><select value={segment} onChange={(event) => { onSegmentChange(event.target.value); onPageChange(1); }} aria-label="User segment"><option value="all">All users</option><option value="signup-no-purchase">Signed up, no purchase</option><option value="repeat-purchaser">More than 3 purchases</option><option value="inactive-30d">Inactive for 30 days</option>{savedSegments.map((saved) => <option key={saved.id} value={saved.id}>{saved.name}</option>)}</select><ChevronDown size={14} /></label><label className="user-search"><Search size={15} /><input value={search} onChange={(event) => { onSearchChange(event.target.value); onPageChange(1); }} placeholder="Search ID, name, or email" aria-label="Search users" /></label>{canManage && <button className="secondary-button" type="button" onClick={() => setManageSegments((open) => !open)}><Plus size={14} />Segments</button>}</div></div>
      {segmentError && <p className="projects-error" role="alert">{segmentError}</p>}
      {manageSegments && canManage && <form className="segment-builder" onSubmit={(event) => void createSegment(event)}>
        <label className="settings-field"><span>Name</span><input value={segmentName} onChange={(event) => setSegmentName(event.target.value)} minLength={2} maxLength={100} required /></label>
        <label className="settings-field"><span>Event name</span><input value={segmentEventName} onChange={(event) => setSegmentEventName(event.target.value)} placeholder="signup_completed" maxLength={100} /></label>
        <label className="settings-field"><span>Country code</span><input value={segmentCountry} onChange={(event) => setSegmentCountry(event.target.value.toUpperCase())} placeholder="IN" maxLength={2} /></label>
        <label className="settings-field"><span>Platform</span><select value={segmentPlatform} onChange={(event) => setSegmentPlatform(event.target.value)}><option value="">Any</option><option value="web">Web</option><option value="ios">iOS</option><option value="android">Android</option><option value="server">Server</option></select></label>
        <label className="settings-field"><span>Minimum events</span><input type="number" min="1" max="3650" value={segmentMinEvents} onChange={(event) => setSegmentMinEvents(event.target.value)} disabled={Boolean(segmentInactiveDays)} /></label>
        <label className="settings-field"><span>Inactive days</span><input type="number" min="1" max="3650" value={segmentInactiveDays} onChange={(event) => setSegmentInactiveDays(event.target.value)} disabled={Boolean(segmentMinEvents)} /></label>
        <button className="primary-button" type="submit" disabled={segmentBusy || !segmentName.trim()}>{segmentBusy ? "Saving…" : "Save segment"}</button>
        {savedSegments.map((saved) => <div className="saved-segment-chip" key={saved.id}><span>{saved.name}</span><button type="button" disabled={segmentBusy} aria-label={`Delete ${saved.name}`} onClick={() => void removeSegment(saved.id)}><X size={13} /></button></div>)}
      </form>}
      {data?.users.length ? <VirtualizedUsersTable users={data.users} onSelectUser={onSelectUser} /> : <p className="explorer-empty">{loading ? "Loading users…" : "No users match this period or search."}</p>}
      {data && <div className="table-pagination"><span>{data.totalMatchingUsers.toLocaleString()} matching users · page {page}</span><div><button className="secondary-button" type="button" disabled={page <= 1 || loading} onClick={() => onPageChange(page - 1)}><ChevronLeft size={14} />Previous</button><button className="secondary-button" type="button" disabled={page * data.pageSize >= data.totalMatchingUsers || loading} onClick={() => onPageChange(page + 1)}>Next<ChevronRight size={14} /></button></div></div>}
    </section>
    {selectedUser && <div className="utility-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCloseProfile();
    }}>
      <section className="utility-modal user-profile-modal" role="dialog" aria-modal="true" aria-labelledby="user-profile-title">
        <button className="utility-modal-close" type="button" aria-label="Close user profile" onClick={onCloseProfile}><X size={18} /></button>
        <span className="utility-modal-icon"><Users size={20} /></span><span className="eyebrow">USER PROFILE</span>
        <h2 id="user-profile-title">{selectedUser.name || selectedUser.userId}</h2>
        <p className="utility-modal-description">{selectedUser.email ?? selectedUser.userId}</p>
        <div className="profile-facts"><div><span>Total events in retained history</span><strong>{profile?.totalEvents.toLocaleString() ?? selectedUser.events.toLocaleString()}</strong></div><div><span>Sessions captured</span><strong>{profile ? profile.sessions.toLocaleString() : "Loading"}</strong></div><div><span>Revenue captured</span><strong>{profile ? `$${profile.revenue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Loading"}</strong></div><div><span>First seen</span><strong>{new Date(profile?.firstSeen ?? selectedUser.firstSeen).toLocaleString()}</strong></div><div><span>Last active</span><strong>{new Date(profile?.lastActive ?? selectedUser.lastActive).toLocaleString()}</strong></div><div><span>Platforms / devices / countries</span><strong>{profile ? [...profile.platforms, ...profile.deviceTypes, ...profile.countries].join(" · ") || "Not captured" : "Loading"}</strong></div></div>
        {profileLoading && <p className="explorer-empty">Loading recent activity…</p>}
        {profileError && <p className="projects-error" role="alert">{profileError}</p>}
        {profile && <><h3>Recent events</h3><div className="user-timeline">{profile.recentEvents.map((event, index) => <div key={`${event.occurredAt}-${index}`}><span className="timeline-dot" /><div><strong>{event.eventName}</strong><time>{new Date(event.occurredAt).toLocaleString()}</time><code>{JSON.stringify(event.properties)}</code></div></div>)}</div></>}
        <p className="settings-hint">These breakdowns are populated only when the SDK sends those optional context fields. Country is supplied by the integrator; Pulse does not store raw IP addresses or infer location.</p>
        <div className="utility-modal-actions"><button className="secondary-button" type="button" onClick={() => void exportUser(selectedUser)}><Download size={14} />Export data</button>{canManage && <button className="secondary-button danger-button" type="button" disabled={segmentBusy} onClick={() => void eraseUser(selectedUser)}><Trash2 size={14} />Delete data</button>}<button className="secondary-button" type="button" onClick={onCloseProfile}>Close</button></div>
      </section>
    </div>}
  </>;
}

function RealtimeExplorerView({ projectId }: { projectId: string }) {
  const [snapshot, setSnapshot] = useState<RealtimeSnapshot | null>(null);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [status, setStatus] = useState<"connecting" | "live" | "disconnected" | "error">("connecting");
  const [error, setError] = useState("");
  const [filterDimension, setFilterDimension] = useState<"eventName" | "platform" | "country" | "deviceType">("eventName");
  const [eventFilter, setEventFilter] = useState("all");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let active = true;
    const fetchSnapshot = () => getProjectRealtime(projectId)
      .then((result) => {
        if (!active) return;
        setSnapshot(result);
        setEvents((current) => {
          const seen = new Set(current.map((event) => event.eventId));
          return [...current, ...result.events.filter((event) => !seen.has(event.eventId))]
            .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
            .slice(0, 2000);
        });
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load realtime activity");
      });
    void fetchSnapshot();
    const refresh = window.setInterval(fetchSnapshot, 15_000);
    const socket = connectRealtime();
    socket.on("connect", () => {
      setStatus("connecting");
      socket.emit("project:subscribe", projectId, (result: { ok: boolean; message?: string }) => {
        if (!active) return;
        if (result?.ok) {
          setStatus("live");
          setError("");
        } else {
          setStatus("error");
          setError(result?.message ?? "Could not subscribe to project activity");
        }
      });
    });
    socket.on("disconnect", () => {
      if (active) setStatus("disconnected");
    });
    socket.on("connect_error", (cause: Error) => {
      if (!active) return;
      setStatus("error");
      setError(cause.message || "Realtime connection failed");
    });
    socket.on("events:batch", (batch: LiveEvent[]) => {
      if (!active || !Array.isArray(batch)) return;
      setEvents((current) => {
        const seen = new Set(current.map((event) => event.eventId));
        const additions = batch.filter((event) => event?.eventId && !seen.has(event.eventId));
        return [...additions, ...current].slice(0, 2000);
      });
    });
    const clock = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => {
      active = false;
      window.clearInterval(refresh);
      window.clearInterval(clock);
      socket.disconnect();
    };
  }, [projectId]);

  const filterValues = useMemo(() => [...new Set(events.map((event) => filterDimension === "eventName" ? event.eventName : event[filterDimension]).filter((value): value is string => Boolean(value)))].sort(), [events, filterDimension]);
  const recentEvents = useMemo(
    () => events.filter((event) => now - Date.parse(event.occurredAt) <= 60_000),
    [events, now],
  );
  const chartSeries = useMemo(() => {
    const start = new Date(now);
    start.setSeconds(0, 0);
    start.setMinutes(start.getMinutes() - 29);
    const counts = new Map<number, number>();
    for (const event of events) {
      const occurredAt = Date.parse(event.occurredAt);
      const bucket = Math.floor(occurredAt / 60_000) * 60_000;
      if (bucket >= start.getTime() && bucket <= now) counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
    }
    return Array.from({ length: 30 }, (_, index) => {
      const bucket = start.getTime() + index * 60_000;
      return { time: new Date(bucket).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), events: counts.get(bucket) ?? 0 };
    });
  }, [events, now]);
  const displayedEvents = eventFilter === "all" ? events : events.filter((event) => (filterDimension === "eventName" ? event.eventName : event[filterDimension]) === eventFilter);

  return <>
    <div className="realtime-status"><span className={status === "live" ? "status-dot" : "status-dot status-dot-muted"} />{status === "live" ? "Live stream connected" : status === "connecting" ? "Connecting to live stream…" : status === "disconnected" ? "Stream disconnected; reconnecting…" : "Stream unavailable"}{error && <span role="alert">{error}</span>}</div>
    <section className="realtime-stats">
      <article className="metric-card"><span>Active users · last 5 min</span><strong>{snapshot?.activeUsers.toLocaleString() ?? "—"}</strong></article>
      <article className="metric-card"><span>Events · last minute</span><strong>{recentEvents.length.toLocaleString()}</strong></article>
      <article className="metric-card"><span>Sign-ups today</span><strong>{snapshot?.signupsToday.toLocaleString() ?? "—"}</strong></article>
      <article className="metric-card"><span>Active sessions · last 5 min</span><strong>{snapshot?.sessionsAvailable ? snapshot.activeSessions?.toLocaleString() : "Not tracked"}</strong></article>
    </section>
    <section className="content-grid realtime-grid">
      <article className="panel"><div className="panel-heading"><div><h2>Live event activity</h2><p>Events received and persisted over the last 30 minutes.</p></div></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartSeries} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="time" interval={4} axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 10 }} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 10 }} /><Tooltip /><Area dataKey="events" isAnimationActive={false} stroke="#6d5dfc" fill="#6d5dfc22" /></AreaChart></ResponsiveContainer></div></article>
      <article className="panel live-map-panel"><div className="panel-heading"><div><h2>Geographical activity</h2><p>Approximate country/region data</p></div></div><div className="unsupported-panel"><span><Activity size={20} /></span><strong>Location isn’t collected yet</strong><p>Pulse doesn’t store IP-derived location. No map data is available.</p></div></article>
    </section>
    <section className="panel explorer-panel">
      <div className="panel-heading user-explorer-heading"><div><h2>Live event stream</h2><p>Newest persisted events appear first; updates are batched to keep the interface responsive.</p></div><div className="user-explorer-filters"><label className="select-button"><span className="sr-only">Filter dimension</span><select value={filterDimension} onChange={(event) => { if (event.target.value === "eventName" || event.target.value === "platform" || event.target.value === "country" || event.target.value === "deviceType") { setFilterDimension(event.target.value); setEventFilter("all"); } }} aria-label="Filter dimension"><option value="eventName">Event type</option><option value="platform">Platform</option><option value="country">Country</option><option value="deviceType">Device</option></select><ChevronDown size={14} /></label><label className="select-button"><span className="sr-only">Filter value</span><select value={eventFilter} onChange={(event) => setEventFilter(event.target.value)} aria-label="Filter value"><option value="all">All values</option>{filterValues.map((value) => <option key={value} value={value}>{value}</option>)}</select><ChevronDown size={14} /></label></div></div>
      {displayedEvents.length ? <div className="explorer-table-wrap"><table className="explorer-table"><thead><tr><th>Time</th><th>User</th><th>Event</th><th>Platform</th><th>Device</th><th>Country</th><th>Properties</th></tr></thead><tbody>{displayedEvents.slice(0, 100).map((event) => <tr key={event.eventId}><td>{new Date(event.occurredAt).toLocaleTimeString()}</td><td>{event.userId ?? "Anonymous"}</td><td><strong>{event.eventName}</strong></td><td>{event.platform ?? "—"}</td><td>{event.deviceType ?? "—"}</td><td>{event.country ?? "—"}</td><td><code>{JSON.stringify(event.properties)}</code></td></tr>)}</tbody></table></div> : <p className="explorer-empty">{status === "live" ? "Waiting for events…" : "No recent events found."}</p>}
    </section>
    <p className="settings-hint">Only the optional context fields supplied by your SDK are populated. Country is sent by the integrator; Pulse does not store raw IP addresses or infer location.</p>
  </>;
}

function AskAnalyticsPanel({ projectId, insights }: { projectId: string | null; insights: string[] }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AnalyticsAnswer | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const suggestions = ["How many active users in the last 7 days?", "Compare revenue in the last 30 days", "What was the top event last week?"];

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!projectId || !question.trim() || loading) return;
    setLoading(true);
    setError("");
    setAnswer(null);
    try {
      setAnswer(await askProjectAnalytics(projectId, question.trim()));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to answer this analytics question");
    } finally {
      setLoading(false);
    }
  }

  return <article className="panel ai-panel">
    <div className="ai-heading"><div className="ai-spark"><Sparkles size={17} /></div><div><h2>Ask Pulse</h2><p>Ask naturally; Pulse calculates answers from your project events and explains the result.</p></div></div>
    <div className="ai-prompt"><span className="prompt-label">EXAMPLES</span>{suggestions.map((suggestion) => <button key={suggestion} type="button" disabled={!projectId} onClick={() => setQuestion(suggestion)}>{suggestion}<ArrowUpRight size={13} /></button>)}</div>
    <form className="ask-form" onSubmit={submit}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={projectId ? "Ask about users, events, sign-ups, revenue…" : "Select a project to ask about its data"} aria-label="Ask Pulse analytics" disabled={!projectId || loading} /><button disabled={!projectId || loading || !question.trim()} aria-label="Ask question"><ArrowUpRight size={17} /></button></form>
    <p className="settings-hint">When an OpenAI key is configured, your question is sent to OpenAI after common email, UUID, IP, and phone-like patterns are redacted. Avoid including personal or sensitive details. Event records and analytics results stay in Pulse.</p>
    {loading && <p className="explorer-empty">Calculating from project events…</p>}
    {error && <p className="projects-error" role="alert">{error}</p>}
    {answer && <div className={answer.supported ? "assistant-answer" : "assistant-answer unsupported-answer"}><strong>{answer.answer}</strong><p>{answer.explanation}</p>{answer.topEvents?.map((event) => <div className="assistant-result-row" key={event.eventName}><span>{event.eventName}</span><b>{event.occurrences.toLocaleString()}</b><small>{event.uniqueUsers.toLocaleString()} unique users</small></div>)}</div>}
    {!answer && !projectId && <p className="explorer-empty">Connect or select a project to run questions against real data.</p>}
    {insights.length > 0 && <div className="dashboard-insights"><span className="prompt-label">DATA OBSERVATIONS</span>{insights.map((insight) => <p key={insight}>{insight}</p>)}</div>}
  </article>;
}

function ProjectKeysPanel({
  organizationId,
  projectId,
  canManage,
}: {
  organizationId: string;
  projectId: string;
  canManage: boolean;
}) {
  const [keys, setKeys] = useState<ProjectApiKey[]>([]);
  const [keyName, setKeyName] = useState("Server ingestion key");
  const [newKey, setNewKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    listProjectKeys(organizationId, projectId)
      .then((result) => {
        if (active) setKeys(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load project keys");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [organizationId, projectId]);

  async function createKey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || !keyName.trim() || busy) return;
    setBusy(true);
    setError("");
    setNewKey("");
    try {
      const created = await createProjectKey(organizationId, projectId, keyName.trim());
      setNewKey(created.key);
      setKeys((current) => [created, ...current]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create project key");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(keyId: string) {
    if (!canManage || busy) return;
    setBusy(true);
    setError("");
    try {
      await revokeProjectKey(organizationId, projectId, keyId);
      setKeys((current) => current.map((key) => key.id === keyId ? { ...key, revokedAt: new Date().toISOString() } : key));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to revoke project key");
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setError("Clipboard access was denied. Select and copy the key manually.");
    }
  }

  if (!projectId || !organizationId) return <p className="explorer-empty">Select a project to manage its ingestion keys.</p>;
  return <div className="settings-section-content">
    <div className="panel-heading"><div><h3>Project API keys</h3><p>Keys are shown only once at creation. Keep ingestion keys on your server.</p></div></div>
    {!canManage && <p className="settings-hint">Only workspace owners and admins can create or revoke project keys.</p>}
    {error && <p className="projects-error" role="alert">{error}</p>}
    {newKey && <div className="created-key" role="status"><div><strong>Copy this key now</strong><code>{newKey}</code><small>It will not be shown again after you leave this page.</small></div><button className="secondary-button" type="button" onClick={() => void copy(newKey)}><Copy size={14} />{copied ? "Copied" : "Copy"}</button></div>}
    {canManage && <form className="key-create-form" onSubmit={createKey}><input aria-label="API key name" value={keyName} onChange={(event) => setKeyName(event.target.value)} minLength={2} maxLength={100} required /><button className="primary-button" type="submit" disabled={busy || !keyName.trim()}><Plus size={14} />{busy ? "Working…" : "Create key"}</button></form>}
    {loading ? <p className="explorer-empty">Loading keys…</p> : keys.length ? <div className="settings-list">{keys.map((key) => <div className="settings-list-row" key={key.id}><span className="settings-list-icon"><KeyRound size={15} /></span><div><strong>{key.name}</strong><small>{key.prefix}…{key.lastFour} · created {new Date(key.createdAt).toLocaleDateString()}{key.lastUsedAt ? ` · last used ${new Date(key.lastUsedAt).toLocaleDateString()}` : ""}</small></div><span className={key.revokedAt ? "key-status revoked" : "key-status"}>{key.revokedAt ? "Revoked" : "Active"}</span>{canManage && !key.revokedAt && <button className="icon-button danger-button" type="button" aria-label={`Revoke ${key.name}`} disabled={busy} onClick={() => void revoke(key.id)}><Trash2 size={15} /></button>}</div>)}</div> : <p className="explorer-empty">No project keys yet.</p>}
  </div>;
}

function OrganizationTeamPanel({
  organizationId,
  canManage,
  currentRole,
}: {
  organizationId: string;
  canManage: boolean;
  currentRole: string | null;
}) {
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "ANALYST" | "VIEWER">("ANALYST");
  const [invitationUrl, setInvitationUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([getOrganizationMembers(organizationId), canManage ? getOrganizationInvitations(organizationId) : Promise.resolve([])])
      .then(([nextMembers, nextInvitations]) => {
        if (!active) return;
        setMembers(nextMembers);
        setInvitations(nextInvitations);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load workspace members");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [organizationId, canManage]);

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy || !email.trim()) return;
    setBusy(true);
    setError("");
    setInvitationUrl("");
    try {
      const result = await inviteOrganizationMember(organizationId, { email: email.trim(), role });
      if (result.alreadyMember) {
        setError("That account is already a member of this workspace.");
      } else {
        setInvitationUrl(result.invitationUrl ?? "");
        setEmail("");
        setInvitations(await getOrganizationInvitations(organizationId));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send invitation");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(userId: string, nextRole: "ADMIN" | "ANALYST" | "VIEWER") {
    setBusy(true);
    setError("");
    try {
      await updateOrganizationMemberRole(organizationId, userId, nextRole);
      setMembers(await getOrganizationMembers(organizationId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update member role");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(userId: string, label: string) {
    if (!window.confirm(`Remove ${label} from this workspace?`)) return;
    setBusy(true);
    setError("");
    try {
      await removeOrganizationMember(organizationId, userId);
      setMembers(await getOrganizationMembers(organizationId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to remove workspace member");
    } finally {
      setBusy(false);
    }
  }

  return <div className="settings-section-content">
    <div className="panel-heading"><div><h3>Team members</h3><p>Workspace roles are enforced by the API.</p></div></div>
    {error && <p className="projects-error" role="alert">{error}</p>}
    {invitationUrl && <div className="created-key"><div><strong>Invitation link created</strong><code>{invitationUrl}</code><small>Share this link with the invited account before it expires.</small></div><button className="secondary-button" type="button" onClick={() => void navigator.clipboard.writeText(invitationUrl).catch(() => setError("Clipboard access was denied."))}><Copy size={14} />Copy</button></div>}
    {canManage && <form className="team-invite-form" onSubmit={invite}><input type="email" placeholder="teammate@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /><select aria-label="Invitation role" value={role} onChange={(event) => setRole(event.target.value as typeof role)}><option value="ADMIN">Admin</option><option value="ANALYST">Analyst</option><option value="VIEWER">Viewer</option></select><button className="primary-button" disabled={busy || !email.trim()}><UserPlus size={14} />{busy ? "Inviting…" : "Invite"}</button></form>}
    {loading ? <p className="explorer-empty">Loading team…</p> : <div className="settings-list">{members.map((member) => {
      const ownerCanManageThisMember = currentRole === "OWNER" || (member.role !== "OWNER" && member.role !== "ADMIN");
      const canChange = canManage && member.role !== "OWNER" && ownerCanManageThisMember;
      const canRemove = canManage && ownerCanManageThisMember;
      return <div className="settings-list-row" key={member.user.id}><span className="settings-list-icon"><Users size={15} /></span><div><strong>{member.user.name || member.user.email}</strong><small>{member.user.email}</small></div>{canChange ? <select aria-label={`Role for ${member.user.email}`} value={member.role} disabled={busy} onChange={(event) => {
        const nextRole = event.target.value;
        if (nextRole === "ADMIN" || nextRole === "ANALYST" || nextRole === "VIEWER") void changeRole(member.user.id, nextRole);
      }}><option value="ADMIN" disabled={currentRole !== "OWNER"}>Admin</option><option value="ANALYST">Analyst</option><option value="VIEWER">Viewer</option></select> : <span className="key-status">{member.role}</span>}{canRemove && <button className="icon-button danger-button" type="button" disabled={busy} aria-label={`Remove ${member.user.email}`} onClick={() => void removeMember(member.user.id, member.user.name || member.user.email)}><Trash2 size={14} /></button>}</div>;
    })}</div>}
    {canManage && invitations.length > 0 && <><h3 className="settings-subheading">Invitations</h3><div className="settings-list">{invitations.map((invitation) => <div className="settings-list-row" key={invitation.id}><span className="settings-list-icon"><UserPlus size={15} /></span><div><strong>{invitation.email}</strong><small>{invitation.role} · {invitation.acceptedAt ? "Accepted" : `Expires ${new Date(invitation.expiresAt).toLocaleDateString()}`}</small></div></div>)}</div></>}
  </div>;
}

function NotificationPreferencesPanel({ organizationId }: { organizationId: string }) {
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    getNotificationPreferences(organizationId).then((value) => {
      if (active) setPreferences(value);
    }).catch((cause: unknown) => {
      if (active) setMessage(cause instanceof Error ? cause.message : "Unable to load preferences");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [organizationId]);

  async function save(next: NotificationPreferences) {
    setPreferences(next);
    setSaving(true);
    setMessage("");
    try {
      setPreferences(await updateNotificationPreferences(organizationId, next));
      setMessage("Preferences saved.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Unable to save preferences");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="explorer-empty">Loading notification preferences…</p>;
  if (!preferences) return <p className="projects-error" role="alert">{message || "Notification preferences are unavailable."}</p>;
  return <div className="settings-section-content">
    <div className="panel-heading"><div><h3>Notification preferences</h3><p>These preferences are saved per member and workspace. Delivery channels require notification integrations.</p></div></div>
    {([
      ["emailProductUpdates", "Product updates by email"],
      ["emailWeeklySummary", "Weekly analytics summary by email"],
      ["inAppAnalyticsAlerts", "In-app analytics alerts"],
    ] as const).map(([key, label]) => <label className="preference-row" key={key}><span>{label}</span><input type="checkbox" checked={preferences[key]} disabled={saving} onChange={(event) => void save({ ...preferences, [key]: event.target.checked })} /></label>)}
    {message && <p className={message === "Preferences saved." ? "settings-success" : "projects-error"} role="status">{message}</p>}
  </div>;
}

function AuditLogPanel({ organizationId }: { organizationId: string }) {
  const [entries, setEntries] = useState<Awaited<ReturnType<typeof getOrganizationAuditLogs>>>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    getOrganizationAuditLogs(organizationId).then((result) => {
      if (active) setEntries(result);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Unable to load audit log");
    });
    return () => { active = false; };
  }, [organizationId]);
  return <div className="settings-section-content">
    <div className="panel-heading"><div><h3>Workspace audit log</h3><p>Recent administrative actions, with sensitive values excluded.</p></div><ShieldCheck size={18} /></div>
    {error && <p className="projects-error" role="alert">{error}</p>}
    {entries.length ? <div className="settings-list">{entries.map((entry) => <div className="settings-list-row audit-row" key={entry.id}><span className="settings-list-icon"><ShieldCheck size={15} /></span><div><strong>{entry.action.replaceAll(".", " ")}</strong><small>{entry.actor?.name || entry.actor?.email || "Former member"} · {entry.targetType}{entry.targetId ? ` · ${entry.targetId}` : ""}</small></div><time>{new Date(entry.createdAt).toLocaleString()}</time></div>)}</div> : !error && <p className="explorer-empty">No audit entries recorded yet.</p>}
  </div>;
}

function OperationsPanel({ projectId }: { projectId: string }) {
  const [failedJobs, setFailedJobs] = useState<Awaited<ReturnType<typeof getProjectFailedJobs>>>([]);
  const [readiness, setReadiness] = useState<Awaited<ReturnType<typeof getApiReadiness>> | null>(null);
  const [error, setError] = useState("");
  const [busyJob, setBusyJob] = useState("");

  async function refresh() {
    const [healthResult, jobsResult] = await Promise.allSettled([
      getApiReadiness(),
      getProjectFailedJobs(projectId),
    ]);
    if (healthResult.status === "fulfilled") setReadiness(healthResult.value);
    if (jobsResult.status === "fulfilled") setFailedJobs(jobsResult.value);
    const failures = [healthResult, jobsResult].filter((result) => result.status === "rejected");
    if (failures.length) {
      setError(failures.map((result) => result.status === "rejected" && result.reason instanceof Error ? result.reason.message : "Operational status unavailable").join("; "));
    } else {
      setError("");
    }
  }

  useEffect(() => {
    if (projectId) void refresh();
  }, [projectId]);

  async function retry(jobId: string) {
    setBusyJob(jobId);
    setError("");
    try {
      await retryProjectFailedJob(projectId, jobId);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to replay failed job");
    } finally {
      setBusyJob("");
    }
  }

  return <div className="settings-section-content">
    <div className="panel-heading"><div><h3>Ingestion operations</h3><p>Queue readiness, backlog, and retained failed jobs.</p></div><button className="secondary-button" type="button" onClick={() => void refresh()}>Refresh</button></div>
    {!projectId && <p className="explorer-empty">Select a project to inspect its queue jobs.</p>}
    {readiness && <div className="operations-status"><span>API dependencies: {Object.entries(readiness.checks).map(([name, value]) => `${name} ${value}`).join(" · ")}</span><span>Waiting {readiness.queue.waiting ?? 0} · Active {readiness.queue.active ?? 0} · Failed {readiness.queue.failed ?? 0}</span></div>}
    {error && <p className="projects-error" role="alert">{error}</p>}
    {projectId && (failedJobs.length ? <div className="settings-list">{failedJobs.map((job) => <div className="settings-list-row" key={job.id}><span className="settings-list-icon"><Zap size={15} /></span><div><strong>{job.name}</strong><small>{job.id} · attempts {job.attemptsMade}/{job.maxAttempts}{job.failedAt ? ` · ${new Date(job.failedAt).toLocaleString()}` : ""}</small></div><button className="secondary-button" type="button" disabled={Boolean(busyJob)} onClick={() => void retry(job.id)}>{busyJob === job.id ? "Retrying…" : "Replay"}</button></div>)}</div> : !error && <p className="explorer-empty">No failed jobs for this project.</p>)}
    <p className="settings-hint">Failed jobs are retained for up to 30 days. Replaying a job reuses the event idempotency key and does not create duplicate stored events.</p>
  </div>;
}

function DeveloperSetupView({
  organizationId,
  projectId,
  canManage,
}: {
  organizationId: string;
  projectId: string;
  canManage: boolean;
}) {
  const [guide, setGuide] = useState<"server" | "next" | "debug">("server");
  const [copied, setCopied] = useState(false);
  const snippets = {
    server: `npm install @pulse/sdk\n\nimport { PulseClient } from "@pulse/sdk";\n\nconst pulse = new PulseClient(\n  process.env.PULSE_API_KEY!,\n  process.env.PULSE_API_URL,\n);\n\nawait pulse.track({\n  eventName: "signup_completed",\n  userId: "user_123",\n  properties: { plan: "starter" },\n});`,
    next: `// app/api/track/route.ts\nimport { PulseClient } from "@pulse/sdk";\nimport { NextResponse } from "next/server";\n\nconst pulse = new PulseClient(\n  process.env.PULSE_API_KEY!,\n  process.env.PULSE_API_URL,\n);\n\nexport async function POST(request: Request) {\n  const { eventName, userId, properties } = await request.json();\n  await pulse.track({ eventName, userId, properties });\n  return NextResponse.json({ accepted: true }, { status: 202 });\n}`,
    debug: `curl -X POST "$PULSE_API_URL/ingest/events" \\\n  -H "Authorization: Bearer $PULSE_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: $EVENT_ID" \\\n  -d '{\n    "eventId": "'$EVENT_ID'",\n    "eventName": "page_view",\n    "occurredAt": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",\n    "anonymousId": "visitor_123",\n    "properties": { "path": "/" }\n  }'`,
  };
  const currentSnippet = snippets[guide];

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(currentSnippet);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return <>
    <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> DEVELOPER EXPERIENCE</div><h1>Connect your application</h1><p>Install the SDK, send your first event, and debug ingestion using your project key.</p></div></section>
    {!projectId ? <section className="demo-banner"><div className="demo-banner-icon"><Code2 size={17} /></div><div><strong>Select or create a project first</strong><span>Each project has its own server-side ingestion keys.</span></div></section> : <>
      <section className="panel setup-guide">
        <div className="setup-steps"><div className="setup-step active"><span>1</span><strong>Create a key</strong></div><div className="setup-step"><span>2</span><strong>Install SDK</strong></div><div className="setup-step"><span>3</span><strong>Send event</strong></div></div>
        <div className="setup-key-callout"><KeyRound size={17} /><div><strong>Project key for {projectId}</strong><p>Use a key below. Store it as a server environment variable; never expose it to browser JavaScript.</p></div></div>
      </section>
      <section className="content-grid setup-grid">
        <article className="panel"><div className="panel-heading"><div><h2>Quick start</h2><p>Choose your integration path.</p></div></div><div className="setup-guide-tabs">{(["server", "next", "debug"] as const).map((tab) => <button key={tab} type="button" className={guide === tab ? "setup-guide-tab active" : "setup-guide-tab"} onClick={() => { setGuide(tab); setCopied(false); }}>{tab === "server" ? "Node.js SDK" : tab === "next" ? "Next.js" : "Debug with curl"}</button>)}</div><div className="code-block"><button type="button" className="code-copy" onClick={() => void copySnippet()}><Copy size={13} />{copied ? "Copied" : "Copy"}</button><pre><code>{currentSnippet}</code></pre></div><p className="settings-hint">The SDK sends stable event IDs for idempotency. The ingestion API validates event names, timestamps, payload size, and revenue values.</p></article>
        <article className="panel"><div className="panel-heading"><div><h2>Event checklist</h2><p>Keep events consistent and useful.</p></div></div><ul className="setup-checklist"><li>Recommended product events: <code>signup_completed</code>, <code>onboarding_completed</code>, <code>feature_used</code>, <code>checkout_started</code>, and <code>purchase_completed</code>.</li><li>Send a stable <code>userId</code> after authentication or <code>anonymousId</code> before it.</li><li>Keep properties small, structured, and free of sensitive personal data.</li><li>Send revenue only as a non-negative numeric <code>properties.revenue</code>.</li><li>Inspect successful ingestion in Events and Real-time. Suggested events are not collected until your app sends them.</li></ul></article>
      </section>
      <section className="panel setup-keys"><ProjectKeysPanel organizationId={organizationId} projectId={projectId} canManage={canManage} /></section>
    </>}
  </>;
}

function FunnelExplorerView({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [funnels, setFunnels] = useState<SavedFunnel[]>([]);
  const [eventNames, setEventNames] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [result, setResult] = useState<FunnelResult | null>(null);
  const [range, setRange] = useState<"7d" | "30d" | "90d">("7d");
  const [name, setName] = useState("");
  const [steps, setSteps] = useState(["", ""]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setSelectedId("");
    setResult(null);
    Promise.all([getProjectFunnels(projectId), getProjectEvents(projectId, "90d")])
      .then(([saved, eventOverview]) => {
        if (!active) return;
        setFunnels(saved);
        setEventNames(eventOverview.events.map(({ eventName }) => eventName));
        if (saved[0]) {
          setSelectedId(saved[0].id);
          setName(saved[0].name);
          setSteps(saved[0].steps);
        } else {
          setName("");
          setSteps(["", ""]);
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load funnel builder");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [projectId]);

  useEffect(() => {
    if (!selectedId) {
      setResult(null);
      return;
    }
    let active = true;
    getProjectFunnelResults(projectId, selectedId, range)
      .then((response) => {
        if (active) setResult(response);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to calculate funnel");
      });
    return () => { active = false; };
  }, [projectId, selectedId, range]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || saving || steps.length < 2 || steps.some((step) => !step)) return;
    setSaving(true);
    setError("");
    try {
      const saved = await saveProjectFunnel(projectId, { name: name.trim(), steps }, selectedId || undefined);
      setFunnels((current) => selectedId
        ? current.map((funnel) => funnel.id === saved.id ? saved : funnel)
        : [saved, ...current]);
      setSelectedId(saved.id);
      setName(saved.name);
      setSteps(saved.steps);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save funnel");
    } finally {
      setSaving(false);
    }
  }

  async function duplicate(funnel: SavedFunnel) {
    if (!canManage || saving) return;
    setSaving(true);
    setError("");
    try {
      const copy = await saveProjectFunnel(projectId, { name: `${funnel.name} copy`, steps: funnel.steps });
      setFunnels((current) => [copy, ...current]);
      setSelectedId(copy.id);
      setName(copy.name);
      setSteps(copy.steps);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to duplicate funnel");
    } finally {
      setSaving(false);
    }
  }

  async function removeFunnel(funnelId: string) {
    if (!canManage || saving) return;
    setSaving(true);
    setError("");
    try {
      await deleteProjectFunnel(projectId, funnelId);
      const remaining = funnels.filter((funnel) => funnel.id !== funnelId);
      setFunnels(remaining);
      if (selectedId === funnelId) {
        setSelectedId(remaining[0]?.id ?? "");
        setName(remaining[0]?.name ?? "");
        setSteps(remaining[0]?.steps ?? ["", ""]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete funnel");
    } finally {
      setSaving(false);
    }
  }

  const maxUsers = Math.max(1, ...(result?.steps.map((step) => step.users) ?? []));
  return <>
    {error && <p className="projects-error" role="alert">{error}</p>}
    {!canManage && <p className="settings-hint">Only workspace owners, admins, and analysts can create or change funnels.</p>}
    <section className="content-grid funnel-grid">
      <article className="panel"><div className="panel-heading"><div><h2>Funnel builder</h2><p>Select ordered events to measure progression.</p></div></div>
        <form className="funnel-form" onSubmit={save}>
          <label className="settings-field"><span>Funnel name</span><input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={100} required disabled={!canManage} /></label>
          <div className="funnel-step-list">{steps.map((step, index) => <div className="funnel-step" key={index}><span className="funnel-step-number">{index + 1}</span><FunnelEventSelect step={step} index={index} eventNames={eventNames} disabled={!canManage} onChange={(eventName) => setSteps((current) => current.map((item, itemIndex) => itemIndex === index ? eventName : item))} />{index < steps.length - 1 && <span className="funnel-arrow">↓</span>}</div>)}</div>
          {!eventNames.length && <p className="settings-hint funnel-empty-events">No events observed yet. Choose a suggested event above, then send it from your application.</p>}
          {steps.length < 10 && <button className="text-button" type="button" disabled={!canManage} onClick={() => setSteps((current) => [...current, ""])}><Plus size={14} /> Add step</button>}
          {steps.length > 2 && <button className="text-button" type="button" disabled={!canManage} onClick={() => setSteps((current) => current.slice(0, -1))}><X size={14} /> Remove last step</button>}
          {canManage && <div className="utility-modal-actions"><button className="secondary-button" type="button" onClick={() => { setSelectedId(""); setName(""); setSteps(["", ""]); setResult(null); }}>New funnel</button><button className="primary-button" disabled={saving || !name.trim() || steps.some((step) => !step)}><Save size={14} />{saving ? "Saving…" : selectedId ? "Save changes" : "Save funnel"}</button></div>}
        </form>
      </article>
      <article className="panel"><div className="panel-heading"><div><h2>Saved funnels</h2><p>{funnels.length} saved in this project</p></div></div>
        {loading ? <p className="explorer-empty">Loading funnels…</p> : funnels.length ? <div className="settings-list">{funnels.map((funnel) => <div className={selectedId === funnel.id ? "settings-list-row selected-list-row" : "settings-list-row"} key={funnel.id}><button className="saved-funnel-select" type="button" onClick={() => { setSelectedId(funnel.id); setName(funnel.name); setSteps(funnel.steps); }}><strong>{funnel.name}</strong><small>{funnel.steps.join(" → ")}</small></button>{canManage && <><button className="icon-button" type="button" aria-label={`Duplicate ${funnel.name}`} onClick={() => void duplicate(funnel)}><Copy size={14} /></button><button className="icon-button danger-button" type="button" aria-label={`Delete ${funnel.name}`} onClick={() => void removeFunnel(funnel.id)}><Trash2 size={14} /></button></>}</div>)}</div> : <p className="explorer-empty">Save a funnel to keep its steps for your team.</p>}
      </article>
    </section>
    {selectedId && <section className="panel funnel-results">
      <div className="panel-heading"><div><h2>{result?.name ?? "Funnel results"}</h2><p>Users must perform each step in order within the selected period.</p></div><label className="select-button"><span className="sr-only">Funnel comparison date range</span><select value={range} onChange={(event) => { if (event.target.value === "7d" || event.target.value === "30d" || event.target.value === "90d") setRange(event.target.value); }}><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option></select></label></div>
      {result ? <><div className="funnel-summary"><div><span>Overall conversion</span><strong>{result.overallConversionRate}%</strong><small>Previous equal period: {result.previousOverallConversionRate}%</small></div><div><span>Largest drop-off</span><strong>{result.largestDropOff ? `${result.largestDropOff.users.toLocaleString()} users` : "—"}</strong><small>{result.largestDropOff ? `${result.largestDropOff.from} → ${result.largestDropOff.to}` : "No step transition data"}</small></div></div><div className="funnel-result-steps">{result.steps.map((step, index) => <div className="funnel-result-step" key={`${index}-${step.eventName}`}><div className="funnel-result-head"><strong>{index + 1}. {step.eventName}</strong><span>{step.users.toLocaleString()} users</span></div><div className="funnel-bar"><i style={{ width: `${(step.users / maxUsers) * 100}%` }} /></div><div className="funnel-result-meta"><span>{step.conversionRate}% from previous step</span><span>{step.dropOff.toLocaleString()} dropped</span><span>{step.averageSecondsFromPrevious === null ? "—" : `${step.averageSecondsFromPrevious}s avg. between steps`}</span></div></div>)}</div><p className="settings-hint">Funnel order is based on event timestamps and identity. Since session IDs are not collected, steps may span multiple sessions.</p></> : <p className="explorer-empty">Calculating funnel results…</p>}
    </section>}
    <section className="help-topic funnel-data-note"><strong>Breakdowns not available</strong><p>Device, browser, country, and user-segment comparisons require those dimensions to be captured. Pulse does not estimate them.</p></section>
  </>;
}

function RetentionExplorerView({ projectId }: { projectId: string }) {
  const [cohorts, setCohorts] = useState<RetentionCohort[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    getProjectRetention(projectId)
      .then((result) => {
        if (active) setCohorts(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load retention cohorts");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [projectId]);

  return <>
    {error && <p className="projects-error" role="alert">{error}</p>}
    <section className="panel explorer-panel">
      <div className="panel-heading"><div><h2>Weekly retention cohorts</h2><p>Users grouped by first-seen week; return means an event on the specified day after first seen.</p></div><span className="muted">Last 90 days</span></div>
      {loading ? <p className="explorer-empty">Calculating cohorts…</p> : cohorts.length ? <div className="explorer-table-wrap"><table className="explorer-table retention-table"><thead><tr><th>Cohort week</th><th>Users</th><th>Day 1</th><th>Day 7</th><th>Day 30</th></tr></thead><tbody>{cohorts.map((cohort) => <tr key={cohort.cohortWeek}><td>{cohort.cohortWeek}</td><td>{cohort.users.toLocaleString()}</td><td>{cohort.day1Eligible ? `${cohort.day1Rate}% (${cohort.day1Retained}/${cohort.day1Eligible})` : "Not matured"}</td><td>{cohort.day7Eligible ? `${cohort.day7Rate}% (${cohort.day7Retained}/${cohort.day7Eligible})` : "Not matured"}</td><td>{cohort.day30Eligible ? `${cohort.day30Rate}% (${cohort.day30Retained}/${cohort.day30Eligible})` : "Not matured"}</td></tr>)}</tbody></table></div> : <p className="explorer-empty">No identified users in retained event history.</p>}
    </section>
    <p className="settings-hint">Only fully matured observation windows are included in each denominator. Cohorts use first-seen identity, not a signup event, because signup events are optional. Retention data is limited to the configured 90-day event retention.</p>
  </>;
}

export default function Dashboard({
  userName = "Rohan Ranjan",
  onSignOut,
  liveMode = false,
}: {
  userName?: string;
  onSignOut?: () => Promise<void>;
  liveMode?: boolean;
}) {
  const [data, setData] = useState<AnalyticsOverview>(
    liveMode
      ? {
          ...fallback,
          dataMode: "live",
          metrics: fallback.metrics.map((metric) => ({
            ...metric,
            value: 0,
            formattedValue: metric.id === "revenue" ? "$0.00" : "0",
            change: 0,
            delta: "flat",
          })),
          series: [],
          userActivity: {
            newUsers: 0,
            returningUsers: 0,
            dailyActiveUsers: 0,
            weeklyActiveUsers: 0,
            monthlyActiveUsers: 0,
          },
          topEvents: [],
          insights: [],
        }
      : fallback,
  );
  const [organizations, setOrganizations] = useState<WorkspaceOrganization[]>([]);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [selectedTab, setSelectedTab] = useState("Overview");
  const [rangePreset, setRangePreset] = useState<AnalyticsRange>("7d");
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  const [customRangeDraft, setCustomRangeDraft] = useState({ from: "", to: "" });
  const [customRangeOpen, setCustomRangeOpen] = useState(false);
  const [chartMetric, setChartMetric] = useState<"visitors" | "events" | "revenue" | "conversions">("visitors");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [utilityDialog, setUtilityDialog] = useState<"settings" | "help" | null>(null);
  const [settingsSection, setSettingsSection] = useState<"general" | "team" | "keys" | "notifications" | "audit" | "operations">("general");
  const [settingsName, setSettingsName] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [projectsLoading, setProjectsLoading] = useState(liveMode);
  const [analyticsLoading, setAnalyticsLoading] = useState(liveMode);
  const [eventData, setEventData] = useState<EventExplorerOverview | null>(null);
  const [eventDetail, setEventDetail] = useState<EventDetail | null>(null);
  const [eventLoading, setEventLoading] = useState(false);
  const [eventError, setEventError] = useState("");
  const [selectedEventName, setSelectedEventName] = useState("");
  const [userData, setUserData] = useState<UserExplorerOverview | null>(null);
  const [userLoading, setUserLoading] = useState(false);
  const [userError, setUserError] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [userSegment, setUserSegment] = useState("all");
  const [userPage, setUserPage] = useState(1);
  const [userRefresh, setUserRefresh] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserSummary | null>(null);
  const [userProfile, setUserProfile] = useState<UserDetail | null>(null);
  const [userProfileLoading, setUserProfileLoading] = useState(false);
  const [userProfileError, setUserProfileError] = useState("");
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [workspaceError, setWorkspaceError] = useState("");
  const [projectName, setProjectName] = useState("");
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [greeting, setGreeting] = useState("Welcome");

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (creatingProject || savingSettings) return;
      setProjectFormOpen(false);
      setCalendarOpen(false);
      setCustomRangeOpen(false);
      setUtilityDialog(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [creatingProject, savingSettings]);

  useEffect(() => {
    setEventData(null);
    setEventDetail(null);
    setSelectedEventName("");
    setUserData(null);
    setSelectedUser(null);
  }, [selectedProjectId]);

  useEffect(() => {
    let active = true;
    if (liveMode) {
      getOrganizations()
        .then((result) => {
          if (!active) return;
          setOrganizations(result);
          setSelectedOrganizationId((current) => current || result[0]?.id || "");
          if (result.length === 0) setProjectsLoading(false);
        })
        .catch((error: unknown) => {
          if (active) {
            setWorkspaceError(error instanceof Error ? error.message : "Unable to load organizations");
            setProjectsLoading(false);
          }
        });
    } else {
      getDemoOverview()
        .then((result) => { if (active) setData(result); })
        .catch((error: unknown) => {
          if (active) setWorkspaceError(error instanceof Error ? error.message : "Unable to load demo analytics");
        });
    }
    return () => { active = false; };
  }, [liveMode]);

  useEffect(() => {
    if (!liveMode || !selectedOrganizationId) return;
    let active = true;
    setProjects([]);
    setSelectedProjectId("");
    setProjectsLoading(true);
    setWorkspaceError("");
    getProjects(selectedOrganizationId)
      .then((result) => {
        if (!active) return;
        setProjects(result);
        setSelectedProjectId(result[0]?.id ?? "");
      })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(error instanceof Error ? error.message : "Unable to load projects");
      })
      .finally(() => {
        if (active) setProjectsLoading(false);
      });
    return () => { active = false; };
  }, [liveMode, selectedOrganizationId]);

  useEffect(() => {
    if (!liveMode || !selectedProjectId) {
      setAnalyticsLoading(false);
      return;
    }
    let active = true;
    setAnalyticsLoading(true);
    setWorkspaceError("");
    if (rangePreset === "custom" && (!customRange.from || !customRange.to)) {
      setAnalyticsLoading(false);
      return;
    }
    getProjectOverview(selectedProjectId, rangePreset, customRange.from, customRange.to)
      .then((result) => { if (active) setData(result); })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(error instanceof Error ? error.message : "Unable to load project analytics");
      })
      .finally(() => {
        if (active) setAnalyticsLoading(false);
      });
    return () => { active = false; };
  }, [liveMode, selectedProjectId, rangePreset, customRange]);

  useEffect(() => {
    if (!liveMode || selectedTab !== "Events" || !selectedProjectId) {
      setEventLoading(false);
      return;
    }
    if (rangePreset === "custom" && (!customRange.from || !customRange.to)) return;
    let active = true;
    setEventLoading(true);
    setEventError("");
    getProjectEvents(selectedProjectId, rangePreset, customRange.from, customRange.to)
      .then((result) => {
        if (active) setEventData(result);
      })
      .catch((error: unknown) => {
        if (active) setEventError(error instanceof Error ? error.message : "Unable to load project events");
      })
      .finally(() => {
        if (active) setEventLoading(false);
      });
    return () => { active = false; };
  }, [liveMode, selectedTab, selectedProjectId, rangePreset, customRange]);

  useEffect(() => {
    if (!liveMode || selectedTab !== "Events" || !selectedProjectId || !selectedEventName) {
      setEventDetail(null);
      return;
    }
    if (rangePreset === "custom" && (!customRange.from || !customRange.to)) return;
    let active = true;
    getProjectEventDetail(
      selectedProjectId,
      selectedEventName,
      rangePreset,
      customRange.from,
      customRange.to,
    )
      .then((result) => {
        if (active) setEventDetail(result);
      })
      .catch((error: unknown) => {
        if (active) setEventError(error instanceof Error ? error.message : "Unable to load event details");
      });
    return () => { active = false; };
  }, [liveMode, selectedTab, selectedProjectId, selectedEventName, rangePreset, customRange]);

  useEffect(() => {
    if (!liveMode || selectedTab !== "Users" || !selectedProjectId) {
      setUserLoading(false);
      return;
    }
    if (rangePreset === "custom" && (!customRange.from || !customRange.to)) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setUserLoading(true);
      setUserError("");
      getProjectUsers(
        selectedProjectId,
        userSegment === "inactive-30d" ? "90d" : rangePreset,
        customRange.from,
        customRange.to,
        userSearch,
        userSegment,
        userPage,
        500,
      )
        .then((result) => {
          if (active) setUserData(result);
        })
        .catch((error: unknown) => {
          if (active) setUserError(error instanceof Error ? error.message : "Unable to load project users");
        })
        .finally(() => {
          if (active) setUserLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [liveMode, selectedTab, selectedProjectId, rangePreset, customRange, userSearch, userSegment, userPage, userRefresh]);

  useEffect(() => {
    if (!liveMode || !selectedProjectId || !selectedUser) {
      setUserProfile(null);
      setUserProfileLoading(false);
      return;
    }
    let active = true;
    setUserProfileLoading(true);
    setUserProfileError("");
    getProjectUserDetail(selectedProjectId, selectedUser.userId)
      .then((result) => {
        if (active) setUserProfile(result);
      })
      .catch((error: unknown) => {
        if (active) setUserProfileError(error instanceof Error ? error.message : "Unable to load user activity");
      })
      .finally(() => {
        if (active) setUserProfileLoading(false);
      });
    return () => { active = false; };
  }, [liveMode, selectedProjectId, selectedUser]);

  async function submitProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrganizationId || !projectName.trim()) return;
    const slug = projectName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) {
      setWorkspaceError("Project name must include letters or numbers.");
      return;
    }
    setCreatingProject(true);
    setWorkspaceError("");
    try {
      const project = await createProject(selectedOrganizationId, { name: projectName.trim(), slug });
      setProjects((current) => [...current, project]);
      setSelectedProjectId(project.id);
      setProjectName("");
      setProjectFormOpen(false);
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "Project creation failed");
    } finally {
      setCreatingProject(false);
    }
  }

  async function submitSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const organization = organizations.find(({ id }) => id === selectedOrganizationId);
    if (!organization || !settingsName.trim()) return;
    setSavingSettings(true);
    setSettingsError("");
    setSettingsSaved(false);
    try {
      const updated = await updateOrganization(organization.id, { name: settingsName.trim() });
      setOrganizations((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      setSettingsSaved(true);
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Workspace settings could not be saved.");
    } finally {
      setSavingSettings(false);
    }
  }

  function openSettings() {
    const organization = organizations.find(({ id }) => id === selectedOrganizationId);
    setSettingsName(organization?.name ?? "");
    setSettingsError("");
    setSettingsSaved(false);
    setSettingsSection("general");
    setUtilityDialog("settings");
  }

  const totalChartValue = useMemo(
    () => data.series.reduce((sum, point) => sum + point[chartMetric], 0),
    [data.series, chartMetric],
  );
  const firstName = userName.trim().split(/\s+/)[0] || "there";
  const userInitials = userName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";
  const selectedOrganization = organizations.find(({ id }) => id === selectedOrganizationId);
  const currentRole = selectedOrganization?.members[0]?.role;
  const canEditWorkspace = currentRole === "OWNER" || currentRole === "ADMIN";
  const rangeOptions: Array<{ range: AnalyticsRange; label: string }> = liveMode
    ? [{ range: "24h", label: "Last 24 hours" }, { range: "7d", label: "Last 7 days" }, { range: "30d", label: "Last 30 days" }, { range: "90d", label: "Last 90 days" }, { range: "custom", label: "Custom range" }]
    : [{ range: "7d", label: "Last 7 days" }];
  const rangeLabel = rangePreset === "custom" && customRange.from && customRange.to
    ? `${customRange.from} – ${customRange.to}`
    : rangeOptions.find(({ range }) => range === rangePreset)?.label ?? "Last 7 days";
  const chartSeriesKey = chartMetric;
  const chartMetricLabel = {
    visitors: "Active users",
    events: "Events",
    revenue: "Revenue",
    conversions: "Conversions",
  }[chartMetric];
  const chartSummaryValue = chartMetric === "visitors"
    ? data.metrics.find((metric) => metric.id === "visitors")?.value ?? 0
    : totalChartValue;

  function chooseRange(range: AnalyticsRange) {
    setCalendarOpen(false);
    if (range !== "custom") {
      setCustomRange({ from: "", to: "" });
      setRangePreset(range);
      return;
    }
    const to = new Date();
    const from = new Date(to);
    from.setDate(from.getDate() - 6);
    setCustomRangeDraft({
      from: formatLocalDateInput(from),
      to: formatLocalDateInput(to),
    });
    setCustomRangeOpen(true);
  }

  function applyCustomRange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidCustomRange(customRangeDraft.from, customRangeDraft.to)) return;
    setCustomRange(customRangeDraft);
    setRangePreset("custom");
    setCustomRangeOpen(false);
  }

  async function exportEvents() {
    if (!selectedProjectId || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      await downloadProjectEventsCsv(selectedProjectId);
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : "Unable to export project events");
    } finally {
      setExporting(false);
    }
  }

  const dateRangeControl = <div className="range-picker">
    <button className="secondary-button" type="button" aria-expanded={calendarOpen} aria-haspopup="menu" onClick={() => setCalendarOpen((open) => !open)}><CalendarDays size={16} /> {rangeLabel} <ChevronDown size={14} /></button>
    {calendarOpen && <div className="range-menu" role="menu" aria-label="Analytics date range">{rangeOptions.map(({ range, label }) => <button key={range} type="button" role="menuitemradio" aria-checked={rangePreset === range} className={rangePreset === range ? "range-option selected" : "range-option"} onClick={() => chooseRange(range)}>{label}{rangePreset === range && <Check size={14} />}</button>)}</div>}
  </div>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Activity size={19} /></div><span>pulse<span className="brand-dot">.</span></span></div>
      <div className="workspace"><div className="workspace-avatar">{(organizations.find((organization) => organization.id === selectedOrganizationId)?.name ?? "Studio").slice(0, 1).toUpperCase()}</div><div className="workspace-copy"><strong>{organizations.find((organization) => organization.id === selectedOrganizationId)?.name ?? "Studio Workspace"}</strong><small>{liveMode ? organizations.find((organization) => organization.id === selectedOrganizationId)?.members[0]?.role ?? "Workspace" : "Free plan · Demo"}</small></div><ChevronDown size={15} /></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Workspace">
        {nav.map(({ label, icon: Icon, badge }) => <button key={label} type="button" className={selectedTab === label ? "nav-item active" : "nav-item"} aria-current={selectedTab === label ? "page" : undefined} onClick={() => setSelectedTab(label)}><Icon size={17} /><span>{label}</span>{badge && <small className="live-badge">{badge}</small>}</button>)}
      </nav>
      <div className="nav-label tools-label">MANAGE</div>
      <button className="nav-item" type="button" onClick={openSettings}><Settings2 size={17} /><span>Settings</span></button>
      <button className="nav-item sidebar-help-item" type="button" onClick={() => setUtilityDialog("help")}><LifeBuoy size={17} /><span>Help &amp; support</span></button>
      <div className="sidebar-bottom"><div className="plan-card"><div className="plan-icon"><Sparkles size={16} /></div><strong>Unlock more insights</strong><p>Upgrade to explore advanced analytics and AI-powered reports.</p><button>Explore plans <ArrowUpRight size={14} /></button></div><div className="profile"><div className="profile-avatar">{userInitials}</div><div><strong>{userName}</strong></div>{onSignOut ? <form action={onSignOut}><button className="text-button" type="submit">Sign out</button></form> : <ChevronDown size={15} />}</div></div>
    </aside>

    <main className="main-content">
      <header className="topbar"><div className="breadcrumbs">Workspace <span>/</span> <strong>{selectedTab}</strong></div><div className="top-actions"><button className="icon-button" aria-label="Search"><Search size={17} /></button><button className="icon-button notification" aria-label="Notifications"><Bell size={17} /><i /></button><div className="top-divider" /><button className="help-button" type="button" aria-haspopup="dialog" onClick={() => setUtilityDialog("help")}><CircleHelp size={16} /> Help</button></div></header>
      <div className="page-content">
        {selectedTab === "Overview" ? (
          <>
        <section className="page-heading"><div><div className="eyebrow"><span className="status-dot" /> YOUR BUSINESS AT A GLANCE</div><h1>{greeting}, {firstName} <span>✦</span></h1><p>Here&apos;s what&apos;s happening with your product today.</p></div><div className="heading-actions">{dateRangeControl}<button className="primary-button" type="button" disabled={!selectedProjectId || exporting} onClick={() => void exportEvents()}><Download size={16} />{exporting ? "Exporting…" : "Export events"}</button></div></section>
        {exportError && <p className="projects-error" role="alert">{exportError}</p>}

        {liveMode ? (
          <>
            <section className="projects-panel" aria-labelledby="projects-heading">
              <div className="projects-panel-heading">
                <div>
                  <div className="projects-title-row"><h2 id="projects-heading">Projects</h2><span className="projects-count">{projects.length}</span></div>
                  <p>Select a project to view its analytics and manage its data.</p>
                </div>
                <div className="projects-actions">
                  {organizations.length > 1 && (
                    <label className="organization-picker">
                      <span>Workspace</span>
                      <select aria-label="Workspace" value={selectedOrganizationId} onChange={(event) => setSelectedOrganizationId(event.target.value)}>
                        {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
                      </select>
                      <ChevronDown size={14} />
                    </label>
                  )}
                  {organizations.length > 0 && (
                    <button className="primary-button" type="button" onClick={() => { setProjectFormOpen((open) => !open); setWorkspaceError(""); }}>
                      {projectFormOpen ? <X size={15} /> : <Plus size={15} />}
                      {projectFormOpen ? "Cancel" : "New project"}
                    </button>
                  )}
                </div>
              </div>

              {workspaceError && <p className="projects-error" role="alert">{workspaceError}</p>}

              <div className="projects-stage" aria-busy={projectsLoading}>
                {projectsLoading ? (
                  <div className="project-list project-list-loading" aria-hidden="true">
                    <div className="project-card-placeholder" />
                    <div className="project-card-placeholder" />
                  </div>
                ) : projects.length > 0 ? (
                  <div className="project-list">
                    {projects.map((project) => {
                      const selected = project.id === selectedProjectId;
                      return (
                        <button
                          key={project.id}
                          type="button"
                          className={selected ? "project-card selected" : "project-card"}
                          aria-pressed={selected}
                          onClick={() => setSelectedProjectId(project.id)}
                        >
                          <span className="project-card-icon"><FolderKanban size={18} /></span>
                          <span className="project-card-copy"><strong>{project.name}</strong><small>{project.slug}</small></span>
                          <span className="project-card-status">{selected ? <><Check size={13} /> Selected</> : "View project"}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="projects-empty">
                    <span className="projects-empty-icon"><FolderKanban size={20} /></span>
                    <strong>No projects yet</strong>
                    <p>Create your first project to start collecting product events and viewing analytics.</p>
                    {organizations.length > 0 && <button type="button" className="text-button" onClick={() => { setProjectFormOpen(true); setWorkspaceError(""); }}><Plus size={14} /> Create your first project</button>}
                  </div>
                )}
              </div>
            </section>
            <section className="demo-banner"><div className="demo-banner-icon"><Command size={17} /></div><div><strong>{selectedProjectId ? "Live project analytics" : "Connect a project"}</strong><span>{projects.length ? "Metrics are calculated from persisted project events for the selected date range." : organizations.length ? "Create a project to receive your first events." : "No organization is available for this account."}</span></div></section>
          </>
        ) : <section className="demo-banner"><div className="demo-banner-icon"><Command size={17} /></div><div><strong>You&apos;re exploring a demo workspace</strong><span>Sample metrics are displayed. Connect a project to start analysing your own product data.</span></div></section>}

        <section className="metrics-grid" aria-busy={analyticsLoading}>{data.metrics.map(metric => <MetricCard key={metric.id} metric={metric} series={data.series} />)}</section>

        <section className="content-grid">
          <article className="panel chart-panel">
            <div className="panel-heading"><div><h2>Performance over time</h2><p>Explore the metrics tracked by your project.</p></div><label className="select-button"><span className="sr-only">Chart metric</span><select value={chartMetric} onChange={(event) => { const value = event.target.value; if (value === "visitors" || value === "events" || value === "revenue" || value === "conversions") setChartMetric(value); }} aria-label="Chart metric"><option value="visitors">Active users</option><option value="events">Events</option><option value="revenue">Revenue</option><option value="conversions">Conversions</option></select><ChevronDown size={14} /></label></div>
            <div className="chart-summary"><strong>{chartMetric === "revenue" ? `$${chartSummaryValue.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : chartSummaryValue.toLocaleString("en-US")}</strong><small>{chartMetricLabel} · {rangeLabel}</small></div>
            <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.series} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}><defs><linearGradient id="visitorFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6d5dfc" stopOpacity={0.22} /><stop offset="95%" stopColor="#6d5dfc" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 12 }} dy={12} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 11 }} tickFormatter={(value: number) => chartMetric === "revenue" ? `$${value}` : value >= 1000 ? `${(value / 1000).toFixed(0)}k` : String(value)} /><Tooltip contentStyle={{ border: "1px solid #e9ebf1", borderRadius: 12, boxShadow: "0 8px 24px #17203312" }} formatter={(value) => [chartMetric === "revenue" ? `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : Number(value).toLocaleString("en-US"), chartMetricLabel]} /><Area type="monotone" dataKey={chartSeriesKey} isAnimationActive={false} stroke="#6d5dfc" strokeWidth={2.5} fill="url(#visitorFill)" activeDot={{ r: 5, strokeWidth: 0 }} /></AreaChart></ResponsiveContainer></div>
            <div className="chart-legend"><span><i className="legend-dot purple" /> {chartMetricLabel}</span><span className="muted">{data.dataMode === "live" ? "Calculated from project events" : "Demo data"}</span></div>
          </article>

          <AskAnalyticsPanel projectId={liveMode ? selectedProjectId || null : null} insights={data.dataMode === "live" ? data.insights : []} />
        </section>

        <section className="panel activity-panel"><div className="panel-heading"><div><h2>User activity</h2><p>Unique identities seen in the selected project.</p></div></div><div className="user-activity-grid"><div><span>New users</span><strong>{data.userActivity.newUsers.toLocaleString()}</strong></div><div><span>Returning users</span><strong>{data.userActivity.returningUsers.toLocaleString()}</strong></div><div><span>Daily active users</span><strong>{data.userActivity.dailyActiveUsers.toLocaleString()}</strong></div><div><span>Weekly active users</span><strong>{data.userActivity.weeklyActiveUsers.toLocaleString()}</strong></div><div><span>Monthly active users</span><strong>{data.userActivity.monthlyActiveUsers.toLocaleString()}</strong></div></div><p className="muted">New-user counts are limited to identities present in retained event history.</p></section>

        <section className="panel activity-panel"><div className="panel-heading"><div><h2>Top events</h2><p>The most frequently triggered events in the selected period.</p></div><button type="button" className="text-button" onClick={() => setSelectedTab("Events")}>View event explorer <ArrowUpRight size={14} /></button></div><div className="events-table"><div className="event-row event-head"><span>EVENT NAME</span><span>OCCURRENCES</span><span>UNIQUE USERS</span><span>CHANGE</span></div>{data.topEvents.map((event,index)=><div className="event-row" key={event.eventName}><span><i className={`event-icon event-${index % 4}`}><Zap size={13} /></i><strong>{event.eventName}</strong></span><span>{event.occurrences.toLocaleString()}</span><span>{event.uniqueUsers.toLocaleString()}</span><span className={event.change > 0 ? "change positive" : event.change < 0 ? "change negative" : "change"}>{event.change > 0 ? <ArrowUpRight size={13} /> : event.change < 0 ? <ArrowDownRight size={13} /> : null}{event.change > 0 ? "+" : ""}{event.change}%</span></div>)}</div>{data.topEvents.length === 0 && <p className="empty-events">No events were recorded in this period.</p>}</section>
        <footer className="footer"><span>© 2026 Pulse Analytics</span><span>Built for teams who love their data <span className="footer-heart">♥</span></span><span>Data refreshes automatically</span></footer>
          </>
        ) : selectedTab === "Events" ? (
          <>
            <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> PROJECT EVENT DATA</div><h1>Events</h1><p>Inspect event volume, users, properties, and recent occurrences.</p></div><div className="heading-actions">{dateRangeControl}</div></section>
            <EventExplorerView
              liveMode={liveMode}
              projectSelected={Boolean(selectedProjectId)}
              data={eventData}
              detail={eventDetail}
              loading={eventLoading}
              error={eventError}
              selectedEventName={selectedEventName}
              onSelectEvent={setSelectedEventName}
              onCloseDetail={() => { setSelectedEventName(""); setEventDetail(null); }}
            />
          </>
        ) : selectedTab === "Users" ? (
          <>
            <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> PROJECT USER DATA</div><h1>Users</h1><p>Explore identities and their activity in your selected project.</p></div><div className="heading-actions">{dateRangeControl}</div></section>
            <UserExplorerView
              liveMode={liveMode}
              projectSelected={Boolean(selectedProjectId)}
              projectId={selectedProjectId}
              canManage={currentRole === "OWNER" || currentRole === "ADMIN" || currentRole === "ANALYST"}
              data={userData}
              loading={userLoading}
              error={userError}
              search={userSearch}
              segment={userSegment}
              page={userPage}
              selectedUser={selectedUser}
              profile={userProfile}
              profileLoading={userProfileLoading}
              profileError={userProfileError}
              onSearchChange={setUserSearch}
              onSegmentChange={(value) => { setUserSegment(value); setUserPage(1); }}
              onPageChange={setUserPage}
              onDataDeleted={() => setUserRefresh((current) => current + 1)}
              onSelectUser={setSelectedUser}
              onCloseProfile={() => setSelectedUser(null)}
            />
          </>
        ) : selectedTab === "Real-time" ? (
          <>
            <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> LIVE PROJECT ACTIVITY</div><h1>Real-time</h1><p>Stream persisted events without rerendering the rest of the dashboard.</p></div></section>
            {liveMode && selectedProjectId
              ? <RealtimeExplorerView key={selectedProjectId} projectId={selectedProjectId} />
              : <section className="demo-banner"><div className="demo-banner-icon"><Activity size={17} /></div><div><strong>Select a live project</strong><span>Real-time activity streams are available for an authenticated project with received events.</span></div></section>}
          </>
        ) : selectedTab === "Reports" ? (
          liveMode && selectedProjectId
            ? <SavedReportsView key={selectedProjectId} projectId={selectedProjectId} canManage={currentRole === "OWNER" || currentRole === "ADMIN" || currentRole === "ANALYST"} />
            : <section className="demo-banner"><div className="demo-banner-icon"><FileText size={17} /></div><div><strong>Select a live project</strong><span>Saved reports and CSV exports use persisted project events.</span></div></section>
        ) : selectedTab === "Geography" ? (
          liveMode && selectedProjectId
            ? <GeographyExplorerView key={selectedProjectId} projectId={selectedProjectId} />
            : <section className="demo-banner"><div className="demo-banner-icon"><Globe2 size={17} /></div><div><strong>Select a live project</strong><span>Geographic activity is based on country codes provided with events.</span></div></section>
        ) : selectedTab === "Setup" ? (
          <DeveloperSetupView
            organizationId={selectedOrganizationId}
            projectId={selectedProjectId}
            canManage={canEditWorkspace}
          />
        ) : selectedTab === "Funnels" ? (
          <>
            <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> CONVERSION ANALYTICS</div><h1>Funnels</h1><p>Build ordered event journeys, compare periods, and find the biggest drop-off.</p></div></section>
            {liveMode && selectedProjectId
              ? <FunnelExplorerView key={selectedProjectId} projectId={selectedProjectId} canManage={currentRole === "OWNER" || currentRole === "ADMIN" || currentRole === "ANALYST"} />
              : <section className="demo-banner"><div className="demo-banner-icon"><MousePointerClick size={17} /></div><div><strong>Connect a project to build a funnel</strong><span>Funnel steps are calculated from persisted user event sequences.</span></div></section>}
          </>
        ) : selectedTab === "Retention" ? (
          <>
            <section className="page-heading explorer-page-heading"><div><div className="eyebrow"><span className="status-dot" /> USER RETURN BEHAVIOR</div><h1>Retention</h1><p>Understand how cohorts return after they are first observed.</p></div></section>
            {liveMode && selectedProjectId
              ? <RetentionExplorerView key={selectedProjectId} projectId={selectedProjectId} />
              : <section className="demo-banner"><div className="demo-banner-icon"><Activity size={17} /></div><div><strong>Connect a project to calculate retention</strong><span>Cohorts use actual event identities and available retained history.</span></div></section>}
          </>
        ) : (
          <section className="workspace-coming-soon">
            <div className="coming-soon-icon">{(() => {
              const Icon = nav.find((item) => item.label === selectedTab)?.icon ?? LayoutDashboard;
              return <Icon size={22} />;
            })()}</div>
            <span className="eyebrow">WORKSPACE</span>
            <h1>{selectedTab}</h1>
            <p>This workspace view isn’t available yet. Your project setup and current analytics are available in Overview.</p>
            <button type="button" className="primary-button" onClick={() => setSelectedTab("Overview")}><LayoutDashboard size={15} /> Back to overview</button>
          </section>
        )}
      </div>
    </main>
    {customRangeOpen && (
      <div className="utility-modal-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setCustomRangeOpen(false);
      }}>
        <section className="utility-modal" role="dialog" aria-modal="true" aria-labelledby="range-title">
          <button className="utility-modal-close" type="button" aria-label="Close date range" onClick={() => setCustomRangeOpen(false)}><X size={18} /></button>
          <span className="utility-modal-icon"><CalendarDays size={20} /></span>
          <span className="eyebrow">ANALYTICS DATE RANGE</span>
          <h2 id="range-title">Choose dates</h2>
          <p className="utility-modal-description">Select a date range of up to 90 days.</p>
          <form className="settings-form" onSubmit={applyCustomRange}>
            <label className="settings-field"><span>From</span><input type="date" required value={customRangeDraft.from} max={customRangeDraft.to || undefined} onChange={(event) => setCustomRangeDraft((current) => ({ ...current, from: event.target.value }))} /></label>
            <label className="settings-field"><span>To</span><input type="date" required value={customRangeDraft.to} min={customRangeDraft.from || undefined} max={formatLocalDateInput(new Date())} onChange={(event) => setCustomRangeDraft((current) => ({ ...current, to: event.target.value }))} /></label>
            <div className="utility-modal-actions">
              <button className="secondary-button" type="button" onClick={() => setCustomRangeOpen(false)}>Cancel</button>
              <button className="primary-button" type="submit" disabled={!isValidCustomRange(customRangeDraft.from, customRangeDraft.to)}><Check size={14} /> Apply range</button>
            </div>
          </form>
        </section>
      </div>
    )}
    {utilityDialog && (
      <div
        className="utility-modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !savingSettings) setUtilityDialog(null);
        }}
      >
        {utilityDialog === "settings" ? (
          <section className="utility-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <button className="utility-modal-close" type="button" aria-label="Close settings" disabled={savingSettings} onClick={() => setUtilityDialog(null)}><X size={18} /></button>
            <span className="utility-modal-icon"><Settings2 size={20} /></span>
            <span className="eyebrow">WORKSPACE PREFERENCES</span>
            <h2 id="settings-title">Settings</h2>
            <p className="utility-modal-description">Workspace details, roles, and project credentials.</p>
            <div className="settings-tabs" role="tablist" aria-label="Settings sections">
              {([{ id: "general", label: "General" }, { id: "team", label: "Team" }, { id: "keys", label: "Project keys" }, { id: "notifications", label: "Notifications" }, { id: "audit", label: "Audit log" }, { id: "operations", label: "Operations" }] as const).map((section) => <button key={section.id} type="button" role="tab" aria-selected={settingsSection === section.id} className={settingsSection === section.id ? "settings-tab active" : "settings-tab"} onClick={() => setSettingsSection(section.id)}>{section.label}</button>)}
            </div>
            {settingsSection === "general" ? <>
              {organizations.length > 1 && <label className="settings-field"><span>Workspace</span><select value={selectedOrganizationId} onChange={(event) => { setSelectedOrganizationId(event.target.value); setSettingsError(""); setSettingsSaved(false); const organization = organizations.find(({ id }) => id === event.target.value); setSettingsName(organization?.name ?? ""); }}>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>}
              <form className="settings-form" onSubmit={submitSettings}>
                <label className="settings-field"><span>Workspace name</span><input value={settingsName} onChange={(event) => { setSettingsName(event.target.value); setSettingsSaved(false); }} maxLength={100} minLength={2} required disabled={!canEditWorkspace || savingSettings} /></label>
                <div className="settings-field"><span>Workspace slug</span><div className="settings-readonly">{selectedOrganization?.slug ?? "Unavailable"}</div></div>
                <div className="settings-field"><span>Your role</span><div className="settings-readonly">{currentRole ?? "Loading"}</div></div>
                {!canEditWorkspace && <p className="settings-hint">Only workspace owners and admins can change the workspace name.</p>}
                {settingsError && <p className="projects-error" role="alert">{settingsError}</p>}
                {settingsSaved && <p className="settings-success" role="status">Workspace settings saved.</p>}
                <div className="utility-modal-actions">
                  <button className="secondary-button" type="button" disabled={savingSettings} onClick={() => setUtilityDialog(null)}>Close</button>
                  {canEditWorkspace && <button className="primary-button" type="submit" disabled={savingSettings || !settingsName.trim() || settingsName.trim() === selectedOrganization?.name}><Save size={14} />{savingSettings ? "Saving…" : "Save changes"}</button>}
                </div>
              </form>
            </> : settingsSection === "team" ? <OrganizationTeamPanel organizationId={selectedOrganizationId} canManage={canEditWorkspace} currentRole={currentRole ?? null} /> : settingsSection === "notifications" ? <NotificationPreferencesPanel organizationId={selectedOrganizationId} /> : settingsSection === "audit" ? <AuditLogPanel organizationId={selectedOrganizationId} /> : settingsSection === "operations" ? <OperationsPanel projectId={selectedProjectId} /> : selectedProjectId ? <ProjectKeysPanel organizationId={selectedOrganizationId} projectId={selectedProjectId} canManage={canEditWorkspace} /> : <p className="explorer-empty">Select a project to manage its API keys.</p>}
          </section>
        ) : (
          <section className="utility-modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
            <button className="utility-modal-close" type="button" aria-label="Close help" onClick={() => setUtilityDialog(null)}><X size={18} /></button>
            <span className="utility-modal-icon"><LifeBuoy size={20} /></span>
            <span className="eyebrow">PULSE SUPPORT</span>
            <h2 id="help-title">How can we help?</h2>
            <p className="utility-modal-description">A few quick pointers to get your workspace running.</p>
            <div className="help-topic"><strong>Create a project</strong><p>Choose <b>New project</b> in Overview. Each project has its own analytics and ingestion keys.</p></div>
            <div className="help-topic"><strong>Start collecting events</strong><p>Create a project key, then send events through the Pulse server SDK. Keep project keys on your server.</p></div>
            <div className="help-links"><a href="https://github.com/rohanranjan25061996/pulse-ai-analytics#readme" target="_blank" rel="noreferrer">Read setup guide <ExternalLink size={13} /></a><a href="https://github.com/rohanranjan25061996/pulse-ai-analytics/issues" target="_blank" rel="noreferrer">Contact support <ExternalLink size={13} /></a></div>
            <div className="utility-modal-actions"><button className="secondary-button" type="button" onClick={() => setUtilityDialog(null)}>Close</button></div>
          </section>
        )}
      </div>
    )}
    {projectFormOpen && (
      <div
        className="project-modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !creatingProject) setProjectFormOpen(false);
        }}
      >
        <section className="project-modal" role="dialog" aria-modal="true" aria-labelledby="project-modal-title">
          <div className="project-modal-heading">
            <span className="projects-empty-icon"><FolderKanban size={20} /></span>
            <button className="project-modal-close" type="button" aria-label="Close dialog" disabled={creatingProject} onClick={() => setProjectFormOpen(false)}><X size={18} /></button>
            <h2 id="project-modal-title">Create a project</h2>
            <p>Give your product a name. You can connect event tracking after setup.</p>
          </div>
          {workspaceError && <p className="projects-error" role="alert">{workspaceError}</p>}
          <form className="project-modal-form" onSubmit={submitProject}>
            <label htmlFor="new-project-name">Project name</label>
            <input id="new-project-name" autoFocus value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="e.g. Website or Mobile app" minLength={2} maxLength={100} required />
            <div className="project-modal-actions">
              <button className="secondary-button" type="button" disabled={creatingProject} onClick={() => { setProjectFormOpen(false); setProjectName(""); setWorkspaceError(""); }}>Cancel</button>
              <button className="primary-button" type="submit" disabled={creatingProject || !projectName.trim()}>{creatingProject ? "Creating…" : "Create project"}</button>
            </div>
          </form>
        </section>
      </div>
    )}
  </div>;
}
