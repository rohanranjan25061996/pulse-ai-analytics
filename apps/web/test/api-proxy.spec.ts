import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "../src/app/api/pulse/[...path]/route";

test("API proxy forwards the session cookie and preserves the request path", async () => {
  const previousApiUrl = process.env.PULSE_API_URL;
  const previousFetch = globalThis.fetch;
  let upstreamUrl: URL | undefined;
  let forwardedCookie: string | null = null;
  process.env.PULSE_API_URL = "https://api.example.test";
  globalThis.fetch = async (input, init) => {
    upstreamUrl = new URL(input instanceof URL ? input : String(input));
    forwardedCookie = new Headers(init?.headers).get("cookie");
    return new Response("proxied");
  };

  try {
    const response = await GET(
      new NextRequest("https://web.example.test/api/pulse/analytics/overview?range=7d", {
        headers: { cookie: "authjs.session-token=session-123" },
      }),
      { params: Promise.resolve({ path: ["analytics", "overview"] }) },
    );

    assert.equal(response.status, 200);
    assert.equal(await response.text(), "proxied");
    assert.equal(upstreamUrl?.toString(), "https://api.example.test/analytics/overview?range=7d");
    assert.equal(forwardedCookie, "authjs.session-token=session-123");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApiUrl === undefined) delete process.env.PULSE_API_URL;
    else process.env.PULSE_API_URL = previousApiUrl;
  }
});
