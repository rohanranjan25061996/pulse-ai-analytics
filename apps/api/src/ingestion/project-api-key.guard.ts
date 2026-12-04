import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Request } from "express";
import { PrismaService } from "../prisma.service";

export interface IngestionRequest extends Request {
  ingestionProject?: { id: string };
}

export function hashProjectKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

@Injectable()
export class ProjectApiKeyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<IngestionRequest>();
    const authorization = request.headers.authorization;
    const [scheme, key, ...extra] = authorization?.split(" ") ?? [];

    if (scheme !== "Bearer" || !key || extra.length || !key.startsWith("pulse_ingest_")) {
      throw new UnauthorizedException("Valid project API key required");
    }

    const record = await this.prisma.projectApiKey.findUnique({
      where: { keyHash: hashProjectKey(key) },
      select: { id: true, projectId: true, revokedAt: true },
    });

    if (!record || record.revokedAt) {
      throw new UnauthorizedException("Valid project API key required");
    }

    await this.prisma.projectApiKey.update({
      where: { id: record.id },
      data: { lastUsedAt: new Date() },
    });
    request.ingestionProject = { id: record.projectId };
    return true;
  }
}
