import { Module } from "@nestjs/common";
import { AnalyticsController } from "./analytics.controller";
import { HealthController } from "./health.controller";
import { RealtimeGateway } from "./realtime.gateway";

@Module({
  controllers: [HealthController, AnalyticsController],
  providers: [RealtimeGateway],
})
export class AppModule {}
