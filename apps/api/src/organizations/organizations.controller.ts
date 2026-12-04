import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  SetMetadata,
  UseGuards,
} from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { MembershipRole } from "@prisma/client";
import { IsString, Matches, MaxLength, MinLength } from "class-validator";
import {
  AuthenticatedRequest,
  AuthSessionGuard,
  OrganizationMembershipGuard,
} from "../auth/session.guard";
import { IngestionQueueService } from "../ingestion/ingestion-queue.service";
import { PrismaService } from "../prisma.service";
import { CreateProjectDto } from "./create-project.dto";
import { CreateInvitationDto } from "./invitations.dto";

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;
}

export class UpdateOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;
}

export class UpdateProjectDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;
}

export class CreateProjectKeyDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;
}

@Controller("organizations")
@UseGuards(AuthSessionGuard)
export class OrganizationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestionQueue: IngestionQueueService,
  ) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.prisma.organization.findMany({
      where: { members: { some: { userId: request.authUser.id } } },
      select: {
        id: true,
        name: true,
        slug: true,
        members: {
          where: { userId: request.authUser.id },
          select: { role: true },
        },
        _count: { select: { projects: true } },
      },
    });
  }

  @Post()
  async create(
    @Body() input: CreateOrganizationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      const organization = await transaction.organization.create({
        data: { name: input.name.trim(), slug: input.slug },
        select: { id: true, name: true, slug: true, createdAt: true },
      });
      await transaction.membership.create({
        data: {
          userId: request.authUser.id,
          organizationId: organization.id,
          role: MembershipRole.OWNER,
        },
      });
      return organization;
    });
  }

  @Patch(":organizationId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  update(
    @Param("organizationId") organizationId: string,
    @Body() input: UpdateOrganizationDto,
  ) {
    return this.prisma.organization.update({
      where: { id: organizationId },
      data: { name: input.name.trim() },
      select: { id: true, name: true, slug: true },
    });
  }

  @Get(":organizationId/members")
  @UseGuards(OrganizationMembershipGuard)
  listMembers(@Param("organizationId") organizationId: string) {
    return this.prisma.membership.findMany({
      where: { organizationId },
      select: {
        role: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });
  }

  @Delete(":organizationId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER])
  @UseGuards(OrganizationMembershipGuard)
  async delete(@Param("organizationId") organizationId: string) {
    await this.prisma.organization.delete({ where: { id: organizationId } });
    return { deleted: true };
  }

  @Get(":organizationId/projects")
  @UseGuards(OrganizationMembershipGuard)
  listProjects(@Param("organizationId") organizationId: string) {
    return this.prisma.project.findMany({
      where: { organizationId },
      select: { id: true, name: true, slug: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  }

  @Post(":organizationId/projects")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  createProject(
    @Param("organizationId") organizationId: string,
    @Body() input: CreateProjectDto,
  ) {
    return this.prisma.project.create({
      data: { organizationId, name: input.name, slug: input.slug },
      select: { id: true, name: true, slug: true, createdAt: true },
    });
  }

  @Patch(":organizationId/projects/:projectId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async updateProject(
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Body() input: UpdateProjectDto,
  ) {
    const result = await this.prisma.project.updateMany({
      where: { id: projectId, organizationId },
      data: { name: input.name.trim() },
    });
    if (result.count !== 1) throw new NotFoundException("Project not found");
    return this.prisma.project.findUniqueOrThrow({
      where: { id: projectId },
      select: { id: true, name: true, slug: true, createdAt: true },
    });
  }

  @Delete(":organizationId/projects/:projectId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async deleteProject(
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
  ) {
    const result = await this.prisma.project.deleteMany({
      where: { id: projectId, organizationId },
    });
    if (result.count !== 1) throw new NotFoundException("Project not found");
    return { deleted: true };
  }

  @Post(":organizationId/projects/:projectId/keys")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async createProjectKey(
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Body() input: CreateProjectKeyDto,
  ) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, organizationId },
      select: { id: true },
    });
    if (!project) throw new NotFoundException("Project not found");

    const key = this.ingestionQueue.createProjectKey();
    const record = await this.prisma.projectApiKey.create({
      data: {
        projectId,
        name: input.name.trim(),
        keyHash: createHash("sha256").update(key).digest("hex"),
        prefix: key.slice(0, 24),
        lastFour: key.slice(-4),
      },
      select: { id: true, name: true, prefix: true, lastFour: true, createdAt: true },
    });
    return { ...record, key };
  }

  @Get(":organizationId/projects/:projectId/keys")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  listProjectKeys(
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
  ) {
    return this.prisma.projectApiKey.findMany({
      where: { projectId, project: { organizationId } },
      select: {
        id: true,
        name: true,
        prefix: true,
        lastFour: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  @Delete(":organizationId/projects/:projectId/keys/:keyId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async revokeProjectKey(
    @Param("organizationId") organizationId: string,
    @Param("projectId") projectId: string,
    @Param("keyId") keyId: string,
  ) {
    const result = await this.prisma.projectApiKey.updateMany({
      where: {
        id: keyId,
        projectId,
        project: { organizationId },
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    if (result.count !== 1) throw new NotFoundException("Active project key not found");
    return { revoked: true };
  }

  @Post(":organizationId/invitations")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async createInvitation(
    @Param("organizationId") organizationId: string,
    @Body() input: CreateInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      const membership = await this.prisma.membership.findUnique({
        where: { userId_organizationId: { userId: existing.id, organizationId } },
        select: { id: true },
      });
      if (membership) return { alreadyMember: true };
    }

    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.organizationInvitation.create({
      data: {
        organizationId,
        email,
        role: input.role,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        invitedById: request.authUser.id,
        expiresAt,
      },
    });

    return {
      alreadyMember: false,
      invitationUrl: `${process.env.WEB_ORIGIN ?? "http://localhost:3000"}/accept-invitation?token=${token}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  @Get(":organizationId/invitations")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  listInvitations(@Param("organizationId") organizationId: string) {
    return this.prisma.organizationInvitation.findMany({
      where: { organizationId },
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        acceptedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  @Delete(":organizationId/invitations/:invitationId")
  @SetMetadata("membershipRoles", [MembershipRole.OWNER, MembershipRole.ADMIN])
  @UseGuards(OrganizationMembershipGuard)
  async revokeInvitation(
    @Param("organizationId") organizationId: string,
    @Param("invitationId") invitationId: string,
  ) {
    const result = await this.prisma.organizationInvitation.deleteMany({
      where: { id: invitationId, organizationId, acceptedAt: null },
    });
    if (result.count !== 1) throw new NotFoundException("Pending invitation not found");
    return { revoked: true };
  }
}
