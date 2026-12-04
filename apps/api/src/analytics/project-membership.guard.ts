import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import type { AuthenticatedRequest } from "../auth/session.guard";

export interface ProjectRequest extends AuthenticatedRequest {
  params: AuthenticatedRequest["params"] & { projectId?: string };
  analyticsProject?: { id: string; organizationId: string };
}

@Injectable()
export class ProjectMembershipGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<ProjectRequest>();
    const projectId = request.params.projectId;
    if (!projectId) throw new ForbiddenException("Project context is required");

    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        organization: { members: { some: { userId: request.authUser.id } } },
      },
      select: { id: true, organizationId: true },
    });
    if (!project) throw new ForbiddenException("Project access denied");

    request.analyticsProject = project;
    return true;
  }
}
