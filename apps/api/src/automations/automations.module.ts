import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { ApprovalsModule } from '../approvals/approvals.module';
import { AutomationsController, ApprovalsController, KnowledgeBaseController } from './automations.controller';
import { AutomationsService } from './automations.service';
@Module({ imports: [AiModule, KnowledgeModule, ApprovalsModule], controllers: [AutomationsController, KnowledgeBaseController, ApprovalsController], providers: [AutomationsService] })
export class AutomationsModule {}
