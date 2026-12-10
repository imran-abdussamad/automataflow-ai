import { BadRequestException, Body, Controller, Post } from '@nestjs/common';
import { z } from 'zod';
import { AutomationsService } from './automations.service';

const enquirySchema = z.object({
  organisationId: z.string().min(1).max(100),
  customerName: z.string().min(1).max(120),
  email: z.string().email(),
  message: z.string().min(3).max(5000),
  requestId: z.string().uuid().optional(),
}).strict();

@Controller('automations/customer-enquiries')
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}

  @Post('classify')
  classifyEnquiry(@Body() body: unknown) {
    const parsed = enquirySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Invalid enquiry payload', issues: parsed.error.flatten() });
    }
    return this.automations.classifyEnquiry(parsed.data);
  }

  @Post('analyze')
  analyzeEnquiry(@Body() body: unknown) {
    const parsed = enquirySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Invalid enquiry payload', issues: parsed.error.flatten() });
    }
    return this.automations.analyzeEnquiry(parsed.data);
  }
}
