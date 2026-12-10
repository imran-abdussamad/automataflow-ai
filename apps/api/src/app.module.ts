import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { AutomationsModule } from './automations/automations.module';
import { RecruitmentModule } from './recruitment/recruitment.module';

@Module({ imports: [HealthModule, AutomationsModule, RecruitmentModule] })
export class AppModule {}
