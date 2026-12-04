import Dashboard from "@/components/dashboard";
import { auth, signOut } from "@/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const authConfigured = Boolean(
  process.env.AUTH_SECRET &&
  process.env.AUTH_GITHUB_ID &&
  process.env.AUTH_GITHUB_SECRET,
);

export default async function HomePage() {
  const session = authConfigured ? await auth() : null;
  if (authConfigured && !session) {
    redirect("/sign-in");
  }

  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/sign-in" });
  }

  return (
    <Dashboard
      userName={session?.user?.name ?? session?.user?.email ?? "Rohan Ranjan"}
      onSignOut={authConfigured ? signOutAction : undefined}
      liveMode={authConfigured}
    />
  );
}
