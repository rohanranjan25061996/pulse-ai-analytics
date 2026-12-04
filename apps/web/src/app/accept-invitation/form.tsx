"use client";

import { useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export function AcceptInvitationForm({ token }: { token: string }) {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function acceptInvitation() {
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch(`${API_URL}/invitations/accept`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (response.status === 401) {
        const returnTo = `/accept-invitation?token=${encodeURIComponent(token)}`;
        window.location.assign(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
        return;
      }
      if (!response.ok) {
        const result = await response.json() as { message?: string };
        throw new Error(result.message ?? `Invitation request failed with HTTP ${response.status}`);
      }
      window.location.assign("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invitation could not be accepted.");
      setLoading(false);
    }
  }

  return (
    <div>
      <p>Sign in with the account this invitation was sent to, then accept the invite.</p>
      <button type="button" onClick={acceptInvitation} disabled={loading}>
        {loading ? "Accepting…" : "Accept invitation"}
      </button>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
