import { signIn } from "@/auth";
import { Activity, ArrowUpRight, Github, LockKeyhole, Sparkles } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

const githubConfigured = Boolean(
  process.env.AUTH_SECRET &&
  process.env.AUTH_GITHUB_ID &&
  process.env.AUTH_GITHUB_SECRET,
);

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { returnTo } = await searchParams;
  const redirectTo =
    returnTo?.startsWith("/") && !returnTo.startsWith("//")
      ? returnTo
      : "/";
  return (
    <main className="auth-page">
      <div className="auth-shell">
        <section className="auth-showcase" aria-label="Pulse product analytics">
          <Link className="auth-brand" href="/" aria-label="Pulse home">
            <span className="auth-brand-mark"><Activity size={20} strokeWidth={2.5} /></span>
            <span>pulse<span>.</span></span>
          </Link>

          <div className="auth-showcase-copy">
            <span className="auth-kicker"><Sparkles size={14} /> PRODUCT ANALYTICS, IN FOCUS</span>
            <h2>Understand what moves your product forward.</h2>
            <p>Bring your product signals together and turn them into your next smart decision.</p>
          </div>

          <div className="auth-preview" aria-hidden="true">
            <div className="auth-preview-top">
              <div><span className="auth-preview-label">Unique visitors</span><strong>24,892</strong></div>
              <span className="auth-preview-change"><ArrowUpRight size={14} /> 12.8%</span>
            </div>
            <div className="auth-chart">
              <div className="auth-chart-grid" />
              <svg viewBox="0 0 440 120" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="authChartFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#a99cff" stopOpacity=".4" />
                    <stop offset="100%" stopColor="#a99cff" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0 94 C28 89 35 71 67 77 S108 89 137 60 S181 73 211 47 S254 62 282 37 S324 56 352 26 S398 37 440 8 V120 H0 Z" fill="url(#authChartFill)" />
                <path d="M0 94 C28 89 35 71 67 77 S108 89 137 60 S181 73 211 47 S254 62 282 37 S324 56 352 26 S398 37 440 8" fill="none" stroke="#b8adff" strokeWidth="3" />
              </svg>
            </div>
            <div className="auth-preview-days"><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span></div>
          </div>

          <p className="auth-showcase-foot"><span /> Your data, clearly in view.</p>
        </section>

        <section className="auth-form-panel">
          <div className="auth-form-content">
            <span className="auth-form-eyebrow">WELCOME TO PULSE</span>
            <h1>Sign in to your workspace</h1>
            <p className="auth-form-description">Continue with your GitHub account to access your product analytics.</p>

            {githubConfigured ? (
              <form
                action={async () => {
                  "use server";
                  await signIn("github", { redirectTo });
                }}
              >
                <button className="github-signin-button" type="submit">
                  <Github size={19} />
                  <span>Continue with GitHub</span>
                  <ArrowUpRight className="github-signin-arrow" size={16} />
                </button>
              </form>
            ) : (
              <p className="auth-config-error" role="alert">
                GitHub sign-in isn’t configured. Set AUTH_SECRET, AUTH_GITHUB_ID,
                and AUTH_GITHUB_SECRET in the web app environment.
              </p>
            )}

            <div className="auth-secure-note"><LockKeyhole size={14} /><span>Secure authentication powered by GitHub</span></div>
          </div>
          <footer className="auth-footer"><span>© 2026 Pulse Analytics</span><span>Built for product teams</span></footer>
        </section>
      </div>
    </main>
  );
}
