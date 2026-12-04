import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";

export interface AuthenticatedRequest {
  headers: { cookie?: string };
  authUser: { id: string; email: string };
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
    const cookieName =
      process.env.NODE_ENV === "production"
        ? "__Secure-authjs.session-token"
        : "authjs.session-token";
    const sessionToken = readSessionToken(request.headers.cookie, cookieName);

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
