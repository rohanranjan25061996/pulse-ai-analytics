import { AcceptInvitationForm } from "./form";

export default async function AcceptInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1>Join a Pulse organization</h1>
        {token ? <AcceptInvitationForm token={token} /> : <p>This invitation link is missing its token.</p>}
      </section>
    </main>
  );
}
