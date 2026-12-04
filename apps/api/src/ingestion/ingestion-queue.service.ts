import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Queue } from "bullmq";
import Redis from "ioredis";
import { randomBytes } from "node:crypto";
import { IngestEventDto } from "./ingest-event.dto";

export const ANALYTICS_QUEUE = "analytics-events";
export const PROJECT_EVENT_LIMIT_PER_MINUTE = 1000;
const RATE_LIMIT_SCRIPT = `
  local count = redis.call("INCR", KEYS[1])
  if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
  return count
`;

@Injectable()
export class IngestionQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(IngestionQueueService.name);
  private redis?: Redis;
  private queue?: Queue;

  private getQueue() {
    if (!this.redis || !this.queue) {
      this.redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
        lazyConnect: true,
        maxRetriesPerRequest: null,
      });
      this.redis.on("error", (error) =>
        this.logger.error(`Redis connection error: ${error.message}`),
      );
      this.queue = new Queue(ANALYTICS_QUEUE, { connection: this.redis });
      this.queue.on("error", (error) =>
        this.logger.error(`Analytics queue error: ${error.message}`),
      );
    }
    return { redis: this.redis, queue: this.queue };
  }

  async enqueue(projectId: string, event: IngestEventDto) {
    const { redis, queue } = this.getQueue();
    try {
      if (redis.status === "wait") await redis.connect();
      const minute = Math.floor(Date.now() / 60_000);
      const count = Number(
        await redis.eval(
          RATE_LIMIT_SCRIPT,
          1,
          `pulse:ingest:rate:${projectId}:${minute}`,
          120,
        ),
      );
      if (count > PROJECT_EVENT_LIMIT_PER_MINUTE) {
        return { accepted: false, limited: true };
      }

      await queue.add(
        "ingest",
        { projectId, event },
        {
          jobId: `${projectId}-${event.eventId}`,
          removeOnComplete: { age: 86_400, count: 10_000 },
          removeOnFail: { age: 604_800, count: 10_000 },
        },
      );
      return { accepted: true, limited: false };
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(`Unable to enqueue analytics event: ${error.message}`);
      }
      throw new ServiceUnavailableException("Event ingestion queue is unavailable");
    }
  }

  createProjectKey() {
    return `pulse_ingest_${randomBytes(32).toString("hex")}`;
  }

  async onModuleDestroy() {
    await this.queue?.close();
    await this.redis?.quit();
  }
}
