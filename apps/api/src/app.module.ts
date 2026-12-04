import { Module } from "@nestjs/common";
import { AnalyticsController } from "./analytics.controller";
import { AuthController } from "./auth/auth.controller";
import { HealthController } from "./health.controller";
import { RealtimeGateway } from "./realtime.gateway";
import { PrismaService } from "./prisma.service";
import {
  AuthSessionGuard,
  OrganizationMembershipGuard,
} from "./auth/session.guard";
import { OrganizationsController } from "./organizations/organizations.controller";
import { InvitationsController } from "./organizations/invitations.controller";
import { IngestionController } from "./ingestion/ingestion.controller";
import { ProjectApiKeyGuard } from "./ingestion/project-api-key.guard";
import { IngestionQueueService } from "./ingestion/ingestion-queue.service";
import { ProjectMembershipGuard } from "./analytics/project-membership.guard";
import {
  ANALYTICS_INTENT_RESOLVER,
  resolveOpenAiAnalyticsIntent,
} from "./analytics/openai-intent";
import {
  ProjectDataControlsController,
  ProjectQueueOperationsController,
  WorkspaceControlsController,
} from "./workspace-controls.controller";
import { EventSchemasController } from "./event-schemas.controller";

@Module({
  controllers: [
    HealthController,
    AnalyticsController,
    AuthController,
    OrganizationsController,
    InvitationsController,
    IngestionController,
    WorkspaceControlsController,
    ProjectDataControlsController,
    ProjectQueueOperationsController,
    EventSchemasController,
  ],
  providers: [
    RealtimeGateway,
    PrismaService,
    AuthSessionGuard,
    OrganizationMembershipGuard,
    ProjectApiKeyGuard,
    IngestionQueueService,
    ProjectMembershipGuard,
    {
      provide: ANALYTICS_INTENT_RESOLVER,
      useValue: resolveOpenAiAnalyticsIntent,
    },
  ],
})
export class AppModule {}
