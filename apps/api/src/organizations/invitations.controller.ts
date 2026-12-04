import { Body, Controller, Post, Req, UseGuards, BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { AuthenticatedRequest, AuthSessionGuard } from "../auth/session.guard";
import { PrismaService } from "../prisma.service";
import { AcceptInvitationDto } from "./invitations.dto";

@Controller("invitations")
@UseGuards(AuthSessionGuard)
export class InvitationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Post("accept")
  async accept(
    @Body() input: AcceptInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const tokenHash = createHash("sha256").update(input.token).digest("hex");
    const now = new Date();

    return this.prisma.$transaction(async (transaction) => {
      const invitation = await transaction.organizationInvitation.findUnique({
        where: { tokenHash },
      });
      if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.expiresAt <= now ||
        invitation.email !== request.authUser.email.trim().toLowerCase()
      ) {
        throw new BadRequestException("Invitation is invalid, expired, or for another account");
      }

      const claimed = await transaction.organizationInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, expiresAt: { gt: now } },
        data: { acceptedAt: now },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException("Invitation has already been accepted");
      }

      await transaction.membership.upsert({
        where: {
          userId_organizationId: {
            userId: request.authUser.id,
            organizationId: invitation.organizationId,
          },
        },
        create: {
          userId: request.authUser.id,
          organizationId: invitation.organizationId,
          role: invitation.role,
        },
        update: {},
      });

      return {
        organizationId: invitation.organizationId,
        role: invitation.role,
      };
    });
  }
}
