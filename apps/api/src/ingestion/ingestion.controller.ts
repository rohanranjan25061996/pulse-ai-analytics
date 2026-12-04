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

function validateAgainstSchema(
  properties: Record<string, unknown>,
  definition: unknown,
) {
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
    throw new BadRequestException("Registered event schema is invalid");
  }
  const record = Object.fromEntries(Object.entries(definition));
  const propertyTypes = record.properties;
  const required = record.required;
  if (
    !propertyTypes ||
    typeof propertyTypes !== "object" ||
    Array.isArray(propertyTypes) ||
    !Array.isArray(required) ||
    required.some((name) => typeof name !== "string")
  ) {
    throw new BadRequestException("Registered event schema is invalid");
  }
  const declared = Object.fromEntries(Object.entries(propertyTypes));
  for (const name of required) {
    if (!Object.hasOwn(properties, name)) {
      throw new BadRequestException(`Missing required event property: ${name}`);
    }
  }
  if (record.allowUnknownProperties !== true) {
    const unknown = Object.keys(properties).find((name) => !Object.hasOwn(declared, name));
    if (unknown) throw new BadRequestException(`Unknown event property: ${unknown}`);
  }
  for (const [name, type] of Object.entries(declared)) {
    if (!Object.hasOwn(properties, name)) continue;
    const value = properties[name];
    const valid =
      (type === "string" && typeof value === "string") ||
      (type === "number" && typeof value === "number" && Number.isFinite(value)) ||
      (type === "integer" && typeof value === "number" && Number.isInteger(value)) ||
      (type === "boolean" && typeof value === "boolean") ||
      (type === "object" && typeof value === "object" && value !== null && !Array.isArray(value)) ||
      (type === "array" && Array.isArray(value)) ||
      (type === "null" && value === null);
    if (!valid) throw new BadRequestException(`Event property "${name}" must be of type ${String(type)}`);
  }
}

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

    const schemaVersion = body.schemaVersion ?? 1;
    const [registeredVersions, eventSchema] = await Promise.all([
      this.prisma.eventSchema.findMany({
        where: { projectId, eventName: body.eventName },
        select: { version: true },
      }),
      this.prisma.eventSchema.findUnique({
        where: {
          projectId_eventName_version: {
            projectId,
            eventName: body.eventName,
            version: schemaVersion,
          },
        },
        select: { propertiesSchema: true },
      }),
    ]);
    if (registeredVersions.length && !eventSchema) {
      throw new BadRequestException(`Event schema version ${schemaVersion} is not registered`);
    }
    if (eventSchema) validateAgainstSchema(body.properties, eventSchema.propertiesSchema);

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
