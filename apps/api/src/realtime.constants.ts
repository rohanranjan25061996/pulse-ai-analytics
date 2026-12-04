export const REALTIME_CHANNEL = "pulse:realtime:events";

export interface RealtimeEventMessage {
  projectId: string;
  eventId: string;
  eventName: string;
  occurredAt: string;
  userId: string | null;
  sessionId?: string | null;
  platform?: string | null;
  browser?: string | null;
  deviceType?: string | null;
  country?: string | null;
  properties: Record<string, unknown>;
}
