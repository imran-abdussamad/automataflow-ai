import { Injectable } from '@nestjs/common';
import { AiProvider, CustomerEnquiryAnalysis, CustomerEnquiryInput } from './ai-provider.interface';
import { MockAiProvider } from './mock-ai.provider';

@Injectable()
export class AiService {
  private readonly provider: AiProvider;

  constructor() {
    // Keep development deterministic and free of external API charges by default.
    // Live providers can be added behind this interface without changing agent logic.
    this.provider = new MockAiProvider();
  }

  getProviderName(): string {
    return this.provider.name;
  }

  analyzeCustomerEnquiry(input: CustomerEnquiryInput): Promise<CustomerEnquiryAnalysis> {
    return this.provider.analyzeCustomerEnquiry(input);
  }
}
