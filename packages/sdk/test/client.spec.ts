import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PulseClient } from "../src/index";

describe("PulseClient", () => {
  it("sends a stable event id as the idempotency key and rejects failed requests", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const client = new PulseClient(
      "pulse_ingest_example",
      "http://localhost:4000/",
      async (input, init) => {
        requestUrl = String(input);
        requestInit = init;
        return new Response(JSON.stringify({ accepted: true, duplicate: false }), {
          status: 202,
          headers: { "content-type": "application/json" },
        });
      },
    );

    const result = await client.track({
      eventId: "9f1d187c-4c93-4e31-b469-dd46b6256a8d",
      eventName: "page_view",
      anonymousId: "visitor-1",
      sessionId: "session-1",
      platform: "web",
      browser: "Firefox",
      deviceType: "desktop",
      country: "IN",
    });
    const payload = JSON.parse(String(requestInit?.body)) as {
      eventId: string;
      sessionId: string;
      platform: string;
      browser: string;
      deviceType: string;
      country: string;
    };
    const headers = new Headers(requestInit?.headers);

    assert.equal(requestUrl, "http://localhost:4000/ingest/events");
    assert.equal(headers.get("authorization"), "Bearer pulse_ingest_example");
    assert.equal(payload.eventId, "9f1d187c-4c93-4e31-b469-dd46b6256a8d");
    assert.equal(payload.sessionId, "session-1");
    assert.equal(payload.platform, "web");
    assert.equal(payload.browser, "Firefox");
    assert.equal(payload.deviceType, "desktop");
    assert.equal(payload.country, "IN");
    assert.equal(headers.get("idempotency-key"), payload.eventId);
    assert.equal(result.accepted, true);

    const failingClient = new PulseClient(
      "pulse_ingest_example",
      "http://localhost:4000",
      async () => new Response(null, { status: 503 }),
    );
    await assert.rejects(() => failingClient.track({ eventName: "page_view" }), /HTTP 503/);
  });

  it("requires a project ingestion key", () => {
    assert.throws(() => new PulseClient("invalid-key"), /ingestion key is required/);
  });
});
