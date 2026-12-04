import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NextFunction, Request, Response } from "express";
import { securityMiddleware } from "../src/security.middleware";

function invoke(
  input: Partial<Request>,
) {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let body: unknown;
  let nextCalled = false;
  const response = {
    setHeader: (name: string, value: string) => headers.set(name, value),
    status: (status: number) => {
      statusCode = status;
      return response;
    },
    json: (payload: unknown) => {
      body = payload;
      return response;
    },
  } as unknown as Response;
  securityMiddleware(
    { method: "GET", headers: {}, secure: false, ...input } as Request,
    response,
    (() => { nextCalled = true; }) as NextFunction,
  );
  return { headers, statusCode, body, nextCalled };
}

describe("API security middleware", () => {
  it("adds baseline response security headers", () => {
    const result = invoke({ method: "GET" });
    assert.equal(result.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(result.headers.get("X-Frame-Options"), "DENY");
    assert.equal(result.headers.get("Content-Security-Policy"), "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    assert.equal(result.nextCalled, true);
  });

  it("rejects state-changing requests with an auth cookie and a mismatched origin", () => {
    const result = invoke({
      method: "POST",
      headers: {
        cookie: "authjs.session-token=session",
        origin: "https://attacker.example",
      },
    });
    assert.equal(result.statusCode, 403);
    assert.deepEqual(result.body, { statusCode: 403, message: "Invalid request origin" });
    assert.equal(result.nextCalled, false);
  });

  it("allows same-origin authenticated requests and API-key requests without cookies", () => {
    const browserRequest = invoke({
      method: "PATCH",
      headers: {
        cookie: "authjs.session-token=session",
        origin: "http://localhost:3000",
      },
    });
    const apiKeyRequest = invoke({
      method: "POST",
      headers: { authorization: "Bearer pulse_ingest_key" },
    });
    assert.equal(browserRequest.nextCalled, true);
    assert.equal(apiKeyRequest.nextCalled, true);
  });
});
