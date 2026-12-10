import { Module } from '@nestjs/common';
import { RecruitmentController } from './recruitment.controller';
import { RecruitmentScreeningService } from './recruitment-screening.service';

@Module({ controllers: [RecruitmentController], providers: [RecruitmentScreeningService] })
export class RecruitmentModule {}
