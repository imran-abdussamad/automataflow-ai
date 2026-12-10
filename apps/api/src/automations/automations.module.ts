import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AutomationsController } from './automations.controller';
import { AutomationsService } from './automations.service';

@Module({ imports: [AiModule], controllers: [AutomationsController], providers: [AutomationsService] })
export class AutomationsModule {}
