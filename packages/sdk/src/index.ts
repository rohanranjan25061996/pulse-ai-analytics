export interface PulseEvent {
  eventId?: string;
  eventName: string;
  schemaVersion?: number;
  anonymousId?: string;
  userId?: string;
  sessionId?: string;
  platform?: "web" | "ios" | "android" | "server";
  browser?: string;
  deviceType?: string;
  country?: string;
  occurredAt?: string;
  properties?: Record<string, unknown>;
}

export class PulseClient {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = "http://localhost:4000",
    private readonly request: typeof fetch = fetch,
  ) {
    if (!apiKey.startsWith("pulse_ingest_")) {
      throw new Error("A Pulse project ingestion key is required");
    }
  }

  async track(event: PulseEvent) {
    const eventId = event.eventId ?? crypto.randomUUID();
    const response = await this.request(
      `${this.baseUrl.replace(/\/$/, "")}/ingest/events`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          "content-type": "application/json",
          "idempotency-key": eventId,
        },
        body: JSON.stringify({
          ...event,
          eventId,
          occurredAt: event.occurredAt ?? new Date().toISOString(),
          properties: event.properties ?? {},
        }),
      },
    );

    if (!response.ok) {
      throw new Error(`Pulse event ingestion failed with HTTP ${response.status}`);
    }

    return (await response.json()) as { accepted: boolean; duplicate: boolean };
  }
}
