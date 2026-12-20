import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { AutomationsModule } from './automations/automations.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { DatabaseModule } from './database/database.module';
import { PhoneModule } from './phone/phone.module';

@Module({
  imports: [DatabaseModule, HealthModule, ...(process.env.NODE_ENV==='production' ? [] : [AutomationsModule, RecruitmentModule]), PhoneModule],
})
export class AppModule {}
