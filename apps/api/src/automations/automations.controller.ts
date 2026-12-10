import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AutomationsService } from './automations.service';
const enquirySchema = z.object({ organisationId: z.string().min(1).max(100), customerName: z.string().min(1).max(120), email: z.string().email(), message: z.string().min(3).max(5000), requestId: z.string().uuid().optional() }).strict();
const orgQuery = z.object({ organisationId: z.string().min(1).max(100) });
const knowledgeSchema = z.object({ organisationId: z.string().min(1).max(100), title: z.string().min(3).max(160), content: z.string().min(10).max(10000), tags: z.array(z.string().min(1).max(40)).max(20).default([]) }).strict();
const reviewSchema = z.object({ organisationId: z.string().min(1).max(100), decision: z.enum(['approved', 'rejected']), reviewerNote: z.string().max(1000).optional() }).strict();
@Controller('automations/customer-enquiries')
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}
  @Post('classify') classifyEnquiry(@Body() body: unknown) { const p = enquirySchema.safeParse(body); if (!p.success) throw new BadRequestException({ message: 'Invalid enquiry payload', issues: p.error.flatten() }); return this.automations.classifyEnquiry(p.data); }
  @Post('analyze') analyzeEnquiry(@Body() body: unknown) { const p = enquirySchema.safeParse(body); if (!p.success) throw new BadRequestException({ message: 'Invalid enquiry payload', issues: p.error.flatten() }); return this.automations.analyzeEnquiry(p.data); }
}
@Controller('knowledge-base/documents')
export class KnowledgeBaseController {
  constructor(private readonly automations: AutomationsService) {}
  @Post() addDocument(@Body() body: unknown) { const p = knowledgeSchema.safeParse(body); if (!p.success) throw new BadRequestException({ message: 'Invalid knowledge document', issues: p.error.flatten() }); return this.automations.addKnowledgeDocument(p.data); }
  @Get() listDocuments(@Query() query: unknown) { const p = orgQuery.safeParse(query); if (!p.success) throw new BadRequestException({ message: 'organisationId is required' }); return this.automations.listKnowledgeDocuments(p.data.organisationId); }
}
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly automations: AutomationsService) {}
  @Get() listApprovals(@Query() query: unknown) { const p = z.object({ organisationId: z.string().min(1).max(100), status: z.enum(['pending', 'approved', 'rejected']).optional() }).safeParse(query); if (!p.success) throw new BadRequestException({ message: 'Invalid approval query', issues: p.error.flatten() }); return this.automations.listApprovals(p.data.organisationId, p.data.status); }
  @Post(':id/review') reviewApproval(@Param('id') id: string, @Body() body: unknown) { const p = reviewSchema.safeParse(body); if (!p.success) throw new BadRequestException({ message: 'Invalid approval decision', issues: p.error.flatten() }); return this.automations.reviewApproval(id, p.data.organisationId, p.data.decision, p.data.reviewerNote); }
}
