export type CustomerEnquiryCategory = 'billing' | 'technical_support' | 'sales' | 'general';

export interface CustomerEnquiryInput {
  customerName: string;
  message: string;
}

export interface CustomerEnquiryAnalysis {
  category: CustomerEnquiryCategory;
  confidence: number;
  suggestedReply: string;
  requiresHumanReview: boolean;
  rationale: string;
}

export interface AiProvider {
  readonly name: string;
  analyzeCustomerEnquiry(input: CustomerEnquiryInput): Promise<CustomerEnquiryAnalysis>;
}
