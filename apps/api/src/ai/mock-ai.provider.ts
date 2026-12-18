import { AiProvider, CustomerEnquiryAnalysis, CustomerEnquiryInput } from './ai-provider.interface';

/** Deterministic, offline provider for development and automated tests. */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  async analyzeCustomerEnquiry(input: CustomerEnquiryInput): Promise<CustomerEnquiryAnalysis> {
    const text = input.message.toLowerCase();
    const category = /refund|payment|paid|invoice|billing/.test(text) ? 'billing'
      : /login|password|access|account|error|bug/.test(text) ? 'technical_support'
      : /price|pricing|plan|subscription|buy|purchase/.test(text) ? 'sales' : 'general';
    const terms = text.split(/\W+/).filter((term) => term.length > 2);
    const matched = (input.knowledgeContext ?? []).filter((doc) => {
      const source = (doc.title + ' ' + doc.content).toLowerCase();
      return terms.some((term) => source.includes(term));
    });
    const firstMatch = matched[0];
    const suggestedReply = firstMatch
      ? 'Thanks for contacting us. Based on our available support information: ' + firstMatch.content.slice(0, 500) + ' A team member can verify any account-specific details before we proceed.'
      : category === 'billing' ? 'Thanks for contacting us. We understand this concerns a payment or subscription. A support specialist should review your account and payment status before we confirm the next step.'
      : category === 'technical_support' ? 'Thanks for reporting this issue. Please share any error message you see and the steps that led to it. Our support team can use those details to investigate.'
      : category === 'sales' ? 'Thanks for your interest. Please tell us which product or plan you are considering so our team can provide the most relevant information.'
      : 'Thanks for reaching out. We have received your enquiry and a team member will review it and get back to you.';
    return {
      category, confidence: category === 'general' ? 0.55 : 0.86, suggestedReply,
      requiresHumanReview: category === 'billing' || category === 'general' || matched.length === 0,
      rationale: matched.length ? 'Mock analysis used matching organisation knowledge documents. This is not a live language-model assessment.' : 'No matching knowledge document was found. The deterministic mock draft needs human review.',
      sourceDocumentIds: matched.map((doc) => doc.id),
    };
  }
}
