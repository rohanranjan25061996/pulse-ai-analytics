import {
  Controller,
  Get,
  Inject,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { IngestionQueueService } from "./ingestion/ingestion-queue.service";

@Controller("health")
export class HealthController {
  constructor(
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
    @Optional() @Inject(IngestionQueueService) private readonly queue?: IngestionQueueService,
  ) {}

  @Get()
  check() {
    return { status: "ok", service: "pulse-api", timestamp: new Date().toISOString() };
  }

  @Get("ready")
  async readiness() {
    if (!this.prisma || !this.queue) {
      throw new ServiceUnavailableException("Readiness dependencies are unavailable");
    }
    const checks: Record<string, string> = {};
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = "ok";
    } catch (error) {
      checks.database = "unhealthy";
      throw new ServiceUnavailableException({
        status: "not_ready",
        checks,
        message: error instanceof Error ? error.message : "Database check failed",
      });
    }

    const queueStatus = await this.queue.getOperationalSnapshot();
    const heartbeat = queueStatus.workerHeartbeat
      ? Date.parse(queueStatus.workerHeartbeat)
      : Number.NaN;
    const workerHealthy = Number.isFinite(heartbeat) && Date.now() - heartbeat < 60_000;
    checks.redis = queueStatus.redis;
    checks.worker = workerHealthy ? "ok" : "stale";
    if (checks.redis !== "ok" || !workerHealthy) {
      throw new ServiceUnavailableException({
        status: "not_ready",
        checks,
        queue: queueStatus.counts,
      });
    }
    return {
      status: "ok",
      checks,
      workerHeartbeat: queueStatus.workerHeartbeat,
      queue: queueStatus.counts,
      timestamp: new Date().toISOString(),
    };
  }
}
