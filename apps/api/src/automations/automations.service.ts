import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';

type EnquiryInput = {
  organisationId: string;
  customerName: string;
  email: string;
  message: string;
  requestId?: string;
};

@Injectable()
export class AutomationsService {
  constructor(private readonly ai: AiService) {}

  classifyEnquiry(input: EnquiryInput) {
    const text = input.message.toLowerCase();
    const category = /refund|payment|paid|invoice|billing/.test(text)
      ? 'billing'
      : /login|password|access|account|error|bug/.test(text)
        ? 'technical_support'
        : /price|pricing|plan|subscription|buy|purchase/.test(text)
          ? 'sales'
          : 'general';

    return {
      requestId: input.requestId ?? crypto.randomUUID(),
      organisationId: input.organisationId,
      category,
      priority: /urgent|immediately|cannot work|locked out/.test(text) ? 'high' : 'normal',
      requiresHumanReview: category === 'billing' || category === 'general',
      provider: 'mock',
      status: 'classified',
      message: 'Deterministic mock classification only; no message has been sent and no external action has been taken.',
    };
  }

  async analyzeEnquiry(input: EnquiryInput) {
    const analysis = await this.ai.analyzeCustomerEnquiry({
      customerName: input.customerName,
      message: input.message,
    });

    return {
      requestId: input.requestId ?? crypto.randomUUID(),
      organisationId: input.organisationId,
      ...analysis,
      provider: this.ai.getProviderName(),
      status: 'draft_ready',
      actionTaken: false,
      notice: 'This is a mock-provider draft for review. No customer message has been sent and no external action has been taken.',
    };
  }
}
