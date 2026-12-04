import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";
import { resolveOpenAiAnalyticsIntent } from "../src/analytics/openai-intent";

describe("OpenAI analytics intent", () => {
  it("does not make a provider request when no API key is configured", async () => {
    let requested = false;
    const request: typeof fetch = async () => {
      requested = true;
      return new Response();
    };

    assert.equal(await resolveOpenAiAnalyticsIntent("active users", request, ""), null);
    assert.equal(requested, false);
  });

  it("sends only the redacted question and validates the constrained intent", async () => {
    let requestBody: Record<string, unknown> | undefined;
    const request: typeof fetch = async (_url, init) => {
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-key");
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              metric: "active_users",
              period: "7d",
              compare: true,
            }),
          },
        }],
      });
    };

    const intent = await resolveOpenAiAnalyticsIntent(
      "Compare active users for person@example.com, id 123e4567-e89b-12d3-a456-426614174000",
      request,
      "test-key",
    );

    assert.deepEqual(intent, {
      metric: "active_users",
      period: "7d",
      compare: true,
    });
    const messages = requestBody?.messages as Array<{ content: string }>;
    assert.match(messages[1]!.content, /\[redacted email\]/);
    assert.match(messages[1]!.content, /\[redacted id\]/);
    assert.doesNotMatch(messages[1]!.content, /person@example\.com|123e4567/);
    assert.equal(requestBody?.max_tokens, 100);
  });

  it("rejects malformed or out-of-schema provider responses", async () => {
    const request: typeof fetch = async () => Response.json({
      choices: [{ message: { content: JSON.stringify({
        metric: "all_customer_data",
        period: "7d",
        compare: true,
      }) } }],
    });

    await assert.rejects(
      () => resolveOpenAiAnalyticsIntent("show customer data", request, "test-key"),
      (error: unknown) =>
        error instanceof ServiceUnavailableException &&
        error.message.includes("unsupported analytics intent"),
    );
  });
});
