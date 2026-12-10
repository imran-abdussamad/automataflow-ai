import {
  AiProvider,
  CustomerEnquiryAnalysis,
  CustomerEnquiryInput,
} from './ai-provider.interface';

/** Deterministic, offline provider for development and automated tests. */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock';

  async analyzeCustomerEnquiry(input: CustomerEnquiryInput): Promise<CustomerEnquiryAnalysis> {
    const text = input.message.toLowerCase();
    const category = /refund|payment|paid|invoice|billing/.test(text)
      ? 'billing'
      : /login|password|access|account|error|bug/.test(text)
        ? 'technical_support'
        : /price|pricing|plan|subscription|buy|purchase/.test(text)
          ? 'sales'
          : 'general';

    const requiresHumanReview = category === 'billing' || category === 'general';
    const suggestedReply = category === 'billing'
      ? 'Thanks for contacting us. We understand this concerns a payment or subscription. A support specialist should review your account and payment status before we confirm the next step.'
      : category === 'technical_support'
        ? 'Thanks for reporting this issue. Please share any error message you see and the steps that led to it. Our support team can use those details to investigate.'
        : category === 'sales'
          ? 'Thanks for your interest. Please tell us which product or plan you are considering so our team can provide the most relevant information.'
          : 'Thanks for reaching out. We have received your enquiry and a team member will review it and get back to you.';

    return {
      category,
      confidence: category === 'general' ? 0.55 : 0.86,
      suggestedReply,
      requiresHumanReview,
      rationale: 'Rule-based mock analysis for development. This is not a live language-model assessment.',
    };
  }
}
