import {
  NotFoundException,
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
          attempts: 5,
          backoff: { type: "exponential", delay: 1_000 },
          removeOnComplete: { age: 86_400, count: 10_000 },
          removeOnFail: { age: 2_592_000, count: 50_000 },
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

  async consumeRateLimit(bucketKey: string, limit: number, windowSeconds: number) {
    const { redis } = this.getQueue();
    try {
      if (redis.status === "wait") await redis.connect();
      const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
      const count = Number(await redis.eval(
        RATE_LIMIT_SCRIPT,
        1,
        `pulse:rate:${bucketKey}:${bucket}`,
        windowSeconds * 2,
      ));
      return count <= limit;
    } catch (error) {
      this.logger.error(
        `Unable to enforce analytics rate limit: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException("Rate limit service is unavailable");
    }
  }

  createProjectKey() {
    return `pulse_ingest_${randomBytes(32).toString("hex")}`;
  }

  async getOperationalSnapshot() {
    const { redis, queue } = this.getQueue();
    try {
      if (redis.status === "wait") await redis.connect();
      const [redisStatus, counts, paused, workerHeartbeat] = await Promise.all([
        redis.ping(),
        queue.getJobCounts("waiting", "active", "completed", "failed", "delayed"),
        queue.isPaused(),
        redis.get("pulse:worker:heartbeat"),
      ]);
      return {
        redis: redisStatus === "PONG" ? "ok" : "unhealthy",
        workerHeartbeat,
        counts: { ...counts, paused: Number(paused) },
      };
    } catch (error) {
      this.logger.error(
        `Unable to inspect analytics queue: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException("Analytics queue status is unavailable");
    }
  }

  async listFailedJobs(projectId: string, limit: number) {
    const { redis, queue } = this.getQueue();
    try {
      if (redis.status === "wait") await redis.connect();
      const jobs = await queue.getFailed(0, Math.min(4_999, limit * 5 - 1));
      return jobs
        .filter((job) => job.data?.projectId === projectId)
        .filter((job): job is typeof job & { id: string } => typeof job.id === "string")
        .slice(0, limit)
        .map((job) => ({
          id: job.id,
          name: job.name,
          failedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
          attemptsMade: job.attemptsMade,
          maxAttempts: job.opts.attempts ?? 1,
        }));
    } catch (error) {
      this.logger.error(
        `Unable to list failed analytics jobs: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException("Failed analytics jobs are unavailable");
    }
  }

  async retryFailedJob(projectId: string, jobId: string) {
    const { redis, queue } = this.getQueue();
    try {
      if (redis.status === "wait") await redis.connect();
      const job = await queue.getJob(jobId);
      if (!job || job.data?.projectId !== projectId || await job.getState() !== "failed") {
        throw new NotFoundException("Failed job not found");
      }
      await job.retry();
      return { retried: true, jobId };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error(
        `Unable to retry failed analytics job: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException("Failed analytics job could not be retried");
    }
  }

  async onModuleDestroy() {
    await this.queue?.close();
    await this.redis?.quit();
  }
}
