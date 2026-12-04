import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Param,
  Post,
  Body,
  Req,
  UseGuards,
  ForbiddenException,
} from "@nestjs/common";
import { MembershipRole, Prisma } from "@prisma/client";
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { AuthSessionGuard } from "./auth/session.guard";
import { ProjectMembershipGuard, type ProjectRequest } from "./analytics/project-membership.guard";
import { PrismaService } from "./prisma.service";

const propertyTypes = ["string", "number", "integer", "boolean", "object", "array", "null"] as const;

export class RegisterEventSchemaDto {
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/)
  eventName!: string;

  @IsInt()
  @Min(1)
  @Max(1000)
  version!: number;

  @IsObject()
  properties!: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  required?: string[];

  @IsOptional()
  allowUnknownProperties?: boolean;
}

function validateDefinition(input: RegisterEventSchemaDto) {
  const entries = Object.entries(input.properties);
  if (entries.length > 100) throw new BadRequestException("Event schemas can define at most 100 properties");
  const properties: Prisma.InputJsonObject = Object.fromEntries(entries.map(([name, type]) => {
    if (
      !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name) ||
      typeof type !== "string" ||
      !propertyTypes.some((supportedType) => supportedType === type)
    ) {
      throw new BadRequestException("Property names and types must use the supported schema format");
    }
    return [name, type];
  }));
  const required = input.required ?? [];
  if (required.some((name) => !Object.hasOwn(input.properties, name))) {
    throw new BadRequestException("Required event properties must be declared in properties");
  }
  if (input.allowUnknownProperties !== undefined && typeof input.allowUnknownProperties !== "boolean") {
    throw new BadRequestException("allowUnknownProperties must be a boolean");
  }
  return {
    properties,
    required,
    allowUnknownProperties: input.allowUnknownProperties ?? false,
  };
}

@Controller("analytics/projects/:projectId/schemas")
@UseGuards(AuthSessionGuard, ProjectMembershipGuard)
export class EventSchemasController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Param("projectId") projectId: string) {
    return this.prisma.eventSchema.findMany({
      where: { projectId },
      select: { id: true, eventName: true, version: true, propertiesSchema: true, createdAt: true },
      orderBy: [{ eventName: "asc" }, { version: "desc" }],
    });
  }

  @Post()
  async register(
    @Param("projectId") projectId: string,
    @Body() input: RegisterEventSchemaDto,
    @Req() request: ProjectRequest,
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: request.authUser.id,
        organization: { projects: { some: { id: projectId } } },
      },
      select: { role: true },
    });
    if (membership?.role !== MembershipRole.OWNER && membership?.role !== MembershipRole.ADMIN) {
      throw new ForbiddenException("Workspace admin access is required to register event schemas");
    }
    const existing = await this.prisma.eventSchema.findUnique({
      where: {
        projectId_eventName_version: {
          projectId,
          eventName: input.eventName,
          version: input.version,
        },
      },
      select: { id: true },
    });
    if (existing) throw new ConflictException("Event schema versions are immutable");
    return this.prisma.eventSchema.create({
      data: {
        projectId,
        eventName: input.eventName,
        version: input.version,
        propertiesSchema: validateDefinition(input),
      },
      select: { id: true, eventName: true, version: true, propertiesSchema: true, createdAt: true },
    });
  }
}
