import { IsEmail, IsIn, Matches } from "class-validator";
import { MembershipRole } from "@prisma/client";

export class CreateInvitationDto {
  @IsEmail()
  email!: string;

  @IsIn([MembershipRole.ADMIN, MembershipRole.ANALYST, MembershipRole.VIEWER])
  role!: MembershipRole;
}

export class AcceptInvitationDto {
  @Matches(/^[a-f0-9]{64}$/)
  token!: string;
}
