import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { AiModule } from './ai/ai.module';
import { AutomationsModule } from './automations/automations.module';

@Module({ imports: [HealthModule, AiModule, AutomationsModule] })
export class AppModule {}
