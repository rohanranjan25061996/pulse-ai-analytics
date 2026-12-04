import { Module } from "@nestjs/common";
import { AnalyticsController } from "./analytics.controller";
import { AuthController } from "./auth/auth.controller";
import { HealthController } from "./health.controller";
import { RealtimeGateway } from "./realtime.gateway";
import { PrismaService } from "./prisma.service";
import { AuthSessionGuard } from "./auth/session.guard";

@Module({
  controllers: [HealthController, AnalyticsController, AuthController],
  providers: [RealtimeGateway, PrismaService, AuthSessionGuard],
})
export class AppModule {}
