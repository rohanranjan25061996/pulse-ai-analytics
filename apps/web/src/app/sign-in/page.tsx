import { signIn } from "@/auth";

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
      <section className="auth-card">
        <h1>Sign in to Pulse</h1>
        {githubConfigured ? (
          <form
            action={async () => {
              "use server";
              await signIn("github", { redirectTo });
            }}
          >
            <button type="submit">Continue with GitHub</button>
          </form>
        ) : (
          <p>
            GitHub sign-in is not configured. Set AUTH_SECRET, AUTH_GITHUB_ID,
            and AUTH_GITHUB_SECRET in the web app environment.
          </p>
        )}
      </section>
    </main>
  );
}
