import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { MembershipRole } from "@prisma/client";
import { PrismaService } from "../prisma.service";

export interface AuthenticatedRequest {
  headers: { cookie?: string };
  authUser: { id: string; email: string };
  params: { organizationId?: string };
  organizationMembership?: { id: string; organizationId: string; role: MembershipRole };
}

export function readSessionToken(cookieHeader: string | undefined, cookieName: string) {
  if (!cookieHeader) return null;

  for (const cookie of cookieHeader.split(";")) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== cookieName) continue;
    return cookie.slice(separator + 1).trim() || null;
  }

  return null;
}

@Injectable()
export class AuthSessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const cookieHeader = request.headers.cookie;
    const sessionToken =
      readSessionToken(cookieHeader, "authjs.session-token") ??
      readSessionToken(cookieHeader, "__Secure-authjs.session-token");

    if (!sessionToken) {
      throw new UnauthorizedException("Authentication required");
    }

    const session = await this.prisma.session.findUnique({
      where: { sessionToken },
      select: {
        userId: true,
        expires: true,
        user: { select: { email: true } },
      },
    });

    if (!session || session.expires <= new Date()) {
      throw new UnauthorizedException("Authentication required");
    }

    request.authUser = { id: session.userId, email: session.user.email };
    return true;
  }
}

export function hasRequiredRole(
  role: MembershipRole,
  requiredRoles: MembershipRole[] | undefined,
) {
  return !requiredRoles?.length || requiredRoles.includes(role);
}

@Injectable()
export class OrganizationMembershipGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const organizationId = request.params.organizationId;
    if (!organizationId) {
      throw new ForbiddenException("Organization context is required");
    }

    const requiredRoles = this.reflector.getAllAndOverride<MembershipRole[]>(
      "membershipRoles",
      [context.getHandler(), context.getClass()],
    );
    const membership = await this.prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: request.authUser.id,
          organizationId,
        },
      },
      select: { id: true, organizationId: true, role: true },
    });

    if (!membership || !hasRequiredRole(membership.role, requiredRoles)) {
      throw new ForbiddenException("Organization access denied");
    }

    request.organizationMembership = membership;
    return true;
  }
}
