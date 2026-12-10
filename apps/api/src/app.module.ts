import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { AutomationsModule } from './automations/automations.module';

@Module({ imports: [HealthModule, AutomationsModule] })
export class AppModule {}
