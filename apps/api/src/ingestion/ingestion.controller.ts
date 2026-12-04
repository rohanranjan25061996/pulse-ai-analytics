import {
  Body,
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import { IngestEventDto } from "./ingest-event.dto";
import {
  IngestionRequest,
  ProjectApiKeyGuard,
} from "./project-api-key.guard";
import { IngestionQueueService } from "./ingestion-queue.service";

const MAX_PROPERTIES_BYTES = 8 * 1024;
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

@Controller("ingest")
@UseGuards(ProjectApiKeyGuard)
export class IngestionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: IngestionQueueService,
  ) {}

  @Post("events")
  @HttpCode(202)
  async ingest(
    @Req() request: IngestionRequest,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body() body: IngestEventDto,
  ) {
    const projectId = request.ingestionProject?.id;
    if (!projectId) throw new BadRequestException("Project context is missing");
    if (!idempotencyKey || idempotencyKey !== body.eventId) {
      throw new BadRequestException("Idempotency-Key must match eventId");
    }

    const propertiesJson = JSON.stringify(body.properties);
    if (Buffer.byteLength(propertiesJson, "utf8") > MAX_PROPERTIES_BYTES) {
      throw new BadRequestException("Event properties must not exceed 8 KB");
    }
    if (
      typeof body.properties.revenue === "number" &&
      (!Number.isFinite(body.properties.revenue) || body.properties.revenue < 0)
    ) {
      throw new BadRequestException("Revenue must be a non-negative finite number");
    }
    if (
      body.properties.revenue !== undefined &&
      typeof body.properties.revenue !== "number"
    ) {
      throw new BadRequestException("Revenue must be a number");
    }

    const occurredAt = new Date(body.occurredAt);
    if (occurredAt.getTime() > Date.now() + MAX_FUTURE_CLOCK_SKEW_MS) {
      throw new BadRequestException("Event timestamp is too far in the future");
    }

    const existing = await this.prisma.analyticsEvent.findUnique({
      where: {
        projectId_idempotencyKey: { projectId, idempotencyKey },
      },
      select: { id: true },
    });
    if (existing) return { accepted: true, duplicate: true };

    const result = await this.queue.enqueue(projectId, {
      ...body,
      occurredAt: occurredAt.toISOString(),
    });
    if (result.limited) {
      throw new HttpException(
        "Project ingestion limit exceeded",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return { accepted: true, duplicate: false };
  }
}
