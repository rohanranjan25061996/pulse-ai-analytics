import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";

describe("API HTTP routes", () => {
  let app: Awaited<ReturnType<typeof NestFactory.create>>;
  let baseUrl: string;

  before(async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0, "127.0.0.1");

    const address = app.getHttpServer().address();
    if (!address || typeof address === "string") {
      throw new Error("The API test server did not bind to a TCP port");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await app.close();
  });

  it("serves the health and demo analytics routes", async () => {
    const health = await fetch(`${baseUrl}/health`);
    const analytics = await fetch(`${baseUrl}/analytics/overview`);

    assert.equal(health.status, 200);
    assert.equal(analytics.status, 200);
  });

  it("rejects session requests without an Auth.js cookie", async () => {
    const response = await fetch(`${baseUrl}/auth/session`);
    assert.equal(response.status, 401);
  });
});
