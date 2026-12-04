import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import {
  AuthenticatedRequest,
  AuthSessionGuard,
} from "./session.guard";

@Controller("auth")
@UseGuards(AuthSessionGuard)
export class AuthController {
  @Get("session")
  getSession(@Req() request: AuthenticatedRequest) {
    return { user: request.authUser };
  }
}
