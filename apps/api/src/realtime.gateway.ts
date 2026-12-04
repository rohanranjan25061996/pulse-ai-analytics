import { Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import Redis from "ioredis";
import { readSessionToken } from "./auth/session.guard";
import { PrismaService } from "./prisma.service";
import { REALTIME_CHANNEL, type RealtimeEventMessage } from "./realtime.constants";

type BufferedProjectEvents = {
  events: RealtimeEventMessage[];
  timer: ReturnType<typeof setTimeout>;
};

const MAX_BATCH_SIZE = 200;
const FLUSH_INTERVAL_MS = 100;

@WebSocketGateway({
  cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:3000", credentials: true },
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RealtimeGateway.name);
  private subscriber?: Redis;
  private readonly buffers = new Map<string, BufferedProjectEvents>();

  @WebSocketServer()
  server!: Server;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    this.subscriber = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });
    this.subscriber.on("error", (error) =>
      this.logger.error(`Realtime Redis subscriber error: ${error.message}`),
    );
    try {
      await this.subscriber.connect();
      await this.subscriber.subscribe(REALTIME_CHANNEL);
      this.subscriber.on("message", (channel, payload) => {
        if (channel === REALTIME_CHANNEL) this.queueMessage(payload);
      });
    } catch (error) {
      this.logger.error(
        `Unable to subscribe to realtime events: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async handleConnection(client: Socket) {
    const cookieHeader = client.handshake.headers.cookie;
    const token =
      readSessionToken(cookieHeader, "authjs.session-token") ??
      readSessionToken(cookieHeader, "__Secure-authjs.session-token");
    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      const session = await this.prisma.session.findUnique({
        where: { sessionToken: token },
        select: { userId: true, expires: true },
      });
      if (!session || session.expires <= new Date()) {
        client.disconnect(true);
        return;
      }
      client.data.userId = session.userId;
    } catch (error) {
      this.logger.error(
        `Realtime connection authentication failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket) {
    if (client.data.projectRoom) await client.leave(client.data.projectRoom);
  }

  async onModuleDestroy() {
    for (const buffer of this.buffers.values()) clearTimeout(buffer.timer);
    this.buffers.clear();
    if (this.subscriber) await this.subscriber.quit();
  }

  @SubscribeMessage("project:subscribe")
  async subscribeProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() projectId: unknown,
  ): Promise<{ ok: boolean; message?: string }> {
    const userId = client.data.userId as string | undefined;
    if (!userId || typeof projectId !== "string" || projectId.length > 128) {
      return { ok: false, message: "Invalid project subscription" };
    }

    try {
      const membership = await this.prisma.project.findFirst({
        where: {
          id: projectId,
          organization: { members: { some: { userId } } },
        },
        select: { id: true },
      });
      if (!membership) {
        return { ok: false, message: "Project access denied" };
      }

      const previousRoom = client.data.projectRoom as string | undefined;
      if (previousRoom) await client.leave(previousRoom);
      const room = this.roomName(projectId);
      await client.join(room);
      client.data.projectRoom = room;
      client.data.projectId = projectId;
      return { ok: true };
    } catch (error) {
      this.logger.error(
        `Realtime project authorization failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { ok: false, message: "Unable to authorize project subscription" };
    }
  }

  private queueMessage(payload: string) {
    let message: RealtimeEventMessage;
    try {
      message = JSON.parse(payload) as RealtimeEventMessage;
    } catch (error) {
      this.logger.warn(`Ignoring malformed realtime message: ${String(error)}`);
      return;
    }
    if (!message.projectId || !message.eventId || !message.eventName || !message.occurredAt) return;

    const existing = this.buffers.get(message.projectId);
    if (existing) {
      existing.events.push(message);
      if (existing.events.length >= MAX_BATCH_SIZE) this.flushProject(message.projectId);
      return;
    }
    const buffer: BufferedProjectEvents = {
      events: [message],
      timer: setTimeout(() => this.flushProject(message.projectId), FLUSH_INTERVAL_MS),
    };
    this.buffers.set(message.projectId, buffer);
  }

  private flushProject(projectId: string) {
    const buffer = this.buffers.get(projectId);
    if (!buffer) return;
    clearTimeout(buffer.timer);
    this.buffers.delete(projectId);
    if (!this.server || buffer.events.length === 0) return;
    this.server.to(this.roomName(projectId)).emit("events:batch", buffer.events);
  }

  private roomName(projectId: string) {
    return `project:${projectId}`;
  }
}
