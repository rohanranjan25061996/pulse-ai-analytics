"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, ChevronDown,
  Command, Download, LayoutDashboard, LifeBuoy, Search, Settings2, Sparkles,
  Users, Zap, BarChart3, MousePointerClick, CircleHelp
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from "recharts";
import type { AnalyticsOverview } from "@pulse/shared";
import {
  createProject,
  getDemoOverview,
  getOrganizations,
  getProjectOverview,
  getProjects,
  type WorkspaceOrganization,
  type WorkspaceProject,
} from "@/lib/analytics";

const fallback: AnalyticsOverview = {
  dataMode: "demo",
  updatedAt: "2026-12-04T00:00:00.000Z",
  metrics: [
    { id: "visitors", label: "Unique visitors", value: 24892, formattedValue: "24,892", change: 12.8, delta: "up", description: "vs. previous 7 days" },
    { id: "conversion", label: "Conversion rate", value: 4.82, formattedValue: "4.82%", change: 0.6, delta: "up", description: "vs. previous 7 days" },
    { id: "revenue", label: "Total revenue", value: 48290, formattedValue: "$48,290", change: 8.2, delta: "up", description: "vs. previous 7 days" },
    { id: "events", label: "Total events", value: 38104, formattedValue: "38,104", change: -2.4, delta: "down", description: "vs. previous 7 days" }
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

const nav = [
  { label: "Overview", icon: LayoutDashboard, active: true },
  { label: "Analytics", icon: BarChart3 },
  { label: "Real-time", icon: Activity, badge: "LIVE" },
  { label: "Events", icon: Zap },
  { label: "Users", icon: Users },
  { label: "Funnels", icon: MousePointerClick }
];

function MetricCard({ metric }: { metric: AnalyticsOverview["metrics"][number] }) {
  const positive = metric.delta === "up";
  return <article className="metric-card">
    <div className="metric-top"><span>{metric.label}</span><span className="metric-icon"><Activity size={16} /></span></div>
    <div className="metric-value">{metric.formattedValue}</div>
    <div className="metric-foot">
      <span className={positive ? "change positive" : "change negative"}>
        {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
        {Math.abs(metric.change)}%
      </span>
      <span className="muted">{metric.description}</span>
    </div>
  </article>;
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
        }
      : fallback,
  );
  const [range] = useState("Last 7 days");
  const [organizations, setOrganizations] = useState<WorkspaceOrganization[]>([]);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [workspaceError, setWorkspaceError] = useState("");
  const [projectName, setProjectName] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (liveMode) {
      getOrganizations()
        .then((result) => {
          if (!active) return;
          setOrganizations(result);
          setSelectedOrganizationId((current) => current || result[0]?.id || "");
        })
        .catch((error: unknown) => {
          if (active) setWorkspaceError(error instanceof Error ? error.message : "Unable to load organizations");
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
    getProjects(selectedOrganizationId)
      .then((result) => {
        if (!active) return;
        setProjects(result);
        setSelectedProjectId(result[0]?.id ?? "");
      })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(error instanceof Error ? error.message : "Unable to load projects");
      });
    return () => { active = false; };
  }, [liveMode, selectedOrganizationId]);

  useEffect(() => {
    if (!liveMode || !selectedProjectId) return;
    let active = true;
    getProjectOverview(selectedProjectId)
      .then((result) => { if (active) setData(result); })
      .catch((error: unknown) => {
        if (active) setWorkspaceError(error instanceof Error ? error.message : "Unable to load project analytics");
      });
    return () => { active = false; };
  }, [liveMode, selectedProjectId]);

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
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : "Project creation failed");
    } finally {
      setCreatingProject(false);
    }
  }

  const totalVisitors = useMemo(
    () => data.series.reduce((sum, point) => sum + point.visitors, 0),
    [data.series]
  );

  async function askPulse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setAnswer("The AI assistant endpoint is not connected yet. This dashboard is currently using demo analytics data; the next milestone adds a tenant-scoped AI query service.");
    setLoading(false);
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Activity size={19} /></div><span>pulse<span className="brand-dot">.</span></span></div>
      <div className="workspace"><div className="workspace-avatar">{(organizations.find((organization) => organization.id === selectedOrganizationId)?.name ?? "Studio").slice(0, 1).toUpperCase()}</div><div className="workspace-copy"><strong>{organizations.find((organization) => organization.id === selectedOrganizationId)?.name ?? "Studio Workspace"}</strong><small>{liveMode ? organizations.find((organization) => organization.id === selectedOrganizationId)?.members[0]?.role ?? "Workspace" : "Free plan · Demo"}</small></div><ChevronDown size={15} /></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav">
        {nav.map(({ label, icon: Icon, active, badge }) => <a key={label} className={active ? "nav-item active" : "nav-item"} href="#" onClick={(e) => e.preventDefault()}><Icon size={17} /><span>{label}</span>{badge && <small className="live-badge">{badge}</small>}</a>)}
      </nav>
      <div className="nav-label tools-label">MANAGE</div>
      <a className="nav-item" href="#" onClick={e => e.preventDefault()}><Settings2 size={17} /><span>Settings</span></a>
      <a className="nav-item" href="#" onClick={e => e.preventDefault()}><LifeBuoy size={17} /><span>Help & support</span></a>
      <div className="sidebar-bottom"><div className="plan-card"><div className="plan-icon"><Sparkles size={16} /></div><strong>Unlock more insights</strong><p>Upgrade to explore advanced analytics and AI-powered reports.</p><button>Explore plans <ArrowUpRight size={14} /></button></div><div className="profile"><div className="profile-avatar">RR</div><div><strong>{userName}</strong></div>{onSignOut ? <form action={onSignOut}><button className="text-button" type="submit">Sign out</button></form> : <ChevronDown size={15} />}</div></div>
    </aside>

    <main className="main-content">
      <header className="topbar"><div className="breadcrumbs">Workspace <span>/</span> <strong>Overview</strong></div><div className="top-actions"><button className="icon-button" aria-label="Search"><Search size={17} /></button><button className="icon-button notification" aria-label="Notifications"><Bell size={17} /><i /></button><div className="top-divider" /><button className="help-button"><CircleHelp size={16} /> Help</button></div></header>
      <div className="page-content">
        <section className="page-heading"><div><div className="eyebrow"><span className="status-dot" /> YOUR BUSINESS AT A GLANCE</div><h1>Good afternoon, Rohan <span>✦</span></h1><p>Here&apos;s what&apos;s happening with your product today.</p></div><div className="heading-actions"><button className="secondary-button"><CalendarDays size={16} /> {range} <ChevronDown size={14} /></button><button className="primary-button"><Download size={16} /> Export report</button></div></section>

        {liveMode ? <section className="demo-banner"><div className="demo-banner-icon"><Command size={17} /></div><div><strong>{selectedProjectId ? "Live project analytics" : "Connect a project"}</strong><span>{workspaceError || (projects.length ? "Metrics are based on persisted project events from the last 7 days." : organizations.length ? "Create a project to receive your first events." : "No organization is available for this account.")}</span></div>{organizations.length > 1 && <select aria-label="Organization" value={selectedOrganizationId} onChange={(event) => setSelectedOrganizationId(event.target.value)}>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select>}{projects.length > 0 && <select aria-label="Project" value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>}{organizations.length > 0 && projects.length === 0 && <form onSubmit={submitProject} className="project-create-form"><input aria-label="Project name" value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="Project name" minLength={2} maxLength={100} required /><button disabled={creatingProject}>{creatingProject ? "Creating…" : "Create project"}</button></form>}</section> : <section className="demo-banner"><div className="demo-banner-icon"><Command size={17} /></div><div><strong>You&apos;re exploring a demo workspace</strong><span>Sample metrics are displayed. Connect a project to start analysing your own product data.</span></div></section>}

        <section className="metrics-grid">{data.metrics.map(metric => <MetricCard key={metric.id} metric={metric} />)}</section>

        <section className="content-grid">
          <article className="panel chart-panel">
            <div className="panel-heading"><div><h2>Traffic overview</h2><p>Understand how people discover your product.</p></div><button className="select-button">Visitors <ChevronDown size={14} /></button></div>
            <div className="chart-summary"><strong>{totalVisitors.toLocaleString("en-US")}</strong><span className="change positive"><ArrowUpRight size={14} /> 12.8%</span><small>total visitors this week</small></div>
            <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.series} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}><defs><linearGradient id="visitorFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6d5dfc" stopOpacity={0.22} /><stop offset="95%" stopColor="#6d5dfc" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 12 }} dy={12} /><YAxis axisLine={false} tickLine={false} tick={{ fill: "#9299a8", fontSize: 11 }} tickFormatter={(v: number) => `${v / 1000}k`} /><Tooltip contentStyle={{ border: "1px solid #e9ebf1", borderRadius: 12, boxShadow: "0 8px 24px #17203312" }} /><Area type="monotone" dataKey="visitors" stroke="#6d5dfc" strokeWidth={2.5} fill="url(#visitorFill)" activeDot={{ r: 5, strokeWidth: 0 }} /></AreaChart></ResponsiveContainer></div>
            <div className="chart-legend"><span><i className="legend-dot purple" /> Visitors</span><span className="muted">Daily unique visitors</span></div>
          </article>

          {!liveMode && <article className="panel ai-panel">
            <div className="ai-heading"><div className="ai-spark"><Sparkles size={17} /></div><div><h2>Ask Pulse AI</h2><p>Your analytics, in plain English.</p></div><span className="beta-tag">BETA</span></div>
            <div className="ai-prompt"><span className="prompt-label">TRY ASKING</span><button onClick={() => setQuestion("What changed in visitor traffic this week?")}>What changed in visitor traffic this week? <ArrowUpRight size={13} /></button><button onClick={() => setQuestion("Summarise my key performance metrics.")}>Summarise my key performance metrics. <ArrowUpRight size={13} /></button></div>
            <form className="ask-form" onSubmit={askPulse}><input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Ask anything about your data..." aria-label="Ask Pulse AI" /><button disabled={loading} aria-label="Send question"><ArrowUpRight size={17} /></button></form>
            {answer && <div className="ai-answer">{answer}</div>}
            <div className="ai-foot"><Sparkles size={13} /> AI insights grounded in your workspace data</div>
          </article>}
        </section>

        {!liveMode && <section className="panel activity-panel"><div className="panel-heading"><div><h2>Top events</h2><p>The most frequently triggered events in your product.</p></div><button className="text-button">View event explorer <ArrowUpRight size={14} /></button></div><div className="events-table"><div className="event-row event-head"><span>EVENT NAME</span><span>EVENTS</span><span>CHANGE</span></div>{[{name:"page_view",count:"18,492",change:"+14.2%"},{name:"sign_up_completed",count:"2,841",change:"+8.6%"},{name:"checkout_started",count:"1,204",change:"+3.1%"},{name:"purchase_completed",count:"842",change:"+11.4%"}].map((event,i)=><div className="event-row" key={event.name}><span><i className={`event-icon event-${i}`}><Zap size={13} /></i><strong>{event.name}</strong></span><span>{event.count}</span><span className="change positive"><ArrowUpRight size={13} />{event.change}</span></div>)}</div></section>}
        <footer className="footer"><span>© 2026 Pulse Analytics</span><span>Built for teams who love their data <span className="footer-heart">♥</span></span><span>Data refreshes automatically</span></footer>
      </div>
    </main>
  </div>;
}
