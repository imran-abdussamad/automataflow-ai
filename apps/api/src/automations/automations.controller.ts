import { Body, Controller, Post } from '@nestjs/common';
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
    const input = enquirySchema.parse(body);
    return this.automations.classifyEnquiry(input);
  }
}
