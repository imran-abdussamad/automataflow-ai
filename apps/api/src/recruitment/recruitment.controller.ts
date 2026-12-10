import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RecruitmentScreeningService } from './recruitment-screening.service';

const screeningSchema = z.object({ organisationId: z.string().min(1).max(100), roleTitle: z.string().min(2).max(160), jobDescription: z.string().min(20).max(12000), candidateName: z.string().min(1).max(120), candidateEmail: z.string().email(), cvText: z.string().min(50).max(30000) }).strict();
const organisationSchema = z.object({ organisationId: z.string().min(1).max(100) });
const reviewSchema = z.object({ organisationId: z.string().min(1).max(100), outcome: z.enum(['advance', 'hold', 'close']), reviewerNote: z.string().max(2000).optional() }).strict();

@Controller('recruitment/candidates')
export class RecruitmentController {
  constructor(private readonly screening: RecruitmentScreeningService) {}

  @Post('screen')
  screenCandidate(@Body() body: unknown) {
    const parsed = screeningSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ message: 'Invalid candidate screening payload', issues: parsed.error.flatten() });
    return this.screening.screen(parsed.data);
  }

  @Get()
  listCandidates(@Query() query: unknown) {
    const parsed = organisationSchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException({ message: 'organisationId is required' });
    return this.screening.list(parsed.data.organisationId);
  }

  @Get(':screeningId')
  getCandidate(@Param('screeningId') screeningId: string, @Query() query: unknown) {
    const parsed = organisationSchema.safeParse(query);
    if (!parsed.success) throw new BadRequestException({ message: 'organisationId is required' });
    return this.screening.get(screeningId, parsed.data.organisationId);
  }

  @Post(':screeningId/review')
  reviewCandidate(@Param('screeningId') screeningId: string, @Body() body: unknown) {
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException({ message: 'Invalid recruiter review', issues: parsed.error.flatten() });
    return this.screening.review(screeningId, parsed.data.organisationId, parsed.data.outcome, parsed.data.reviewerNote);
  }
}
