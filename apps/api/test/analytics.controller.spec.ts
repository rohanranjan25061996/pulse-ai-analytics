import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AnalyticsController } from "../src/analytics.controller";
import { readSessionToken } from "../src/auth/session.guard";
import { HealthController } from "../src/health.controller";

describe("AnalyticsController", () => {
  it("returns a demo overview with metrics and a seven-day series", () => {
    const overview = new AnalyticsController().getOverview();

    assert.equal(overview.dataMode, "demo");
    assert.equal(overview.metrics.length, 4);
    assert.equal(overview.series.length, 7);
    assert.ok(overview.metrics.every((metric) => metric.id && metric.label));
    assert.ok(overview.series.every((point) => point.date && point.visitors >= 0));
  });
});

describe("AuthSessionGuard cookie parsing", () => {
  it("extracts only the configured session cookie", () => {
    assert.equal(
      readSessionToken("theme=dark; authjs.session-token=opaque-token; locale=en", "authjs.session-token"),
      "opaque-token",
    );
    assert.equal(
      readSessionToken("authjs.session-token-old=wrong-token", "authjs.session-token"),
      null,
    );
    assert.equal(readSessionToken(undefined, "authjs.session-token"), null);
  });
});

describe("HealthController", () => {
  it("returns the API health status and an ISO timestamp", () => {
    const result = new HealthController().check();

    assert.equal(result.status, "ok");
    assert.equal(result.service, "pulse-api");
    assert.ok(Number.isFinite(Date.parse(result.timestamp)));
  });
});
