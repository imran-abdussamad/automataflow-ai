import { Injectable } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import { KnowledgeBaseService } from '../knowledge/knowledge-base.service';
import { ApprovalQueueService } from '../approvals/approval-queue.service';

type EnquiryInput = { organisationId: string; customerName: string; email: string; message: string; requestId?: string };
@Injectable()
export class AutomationsService {
  constructor(private readonly ai: AiService, private readonly knowledge: KnowledgeBaseService, private readonly approvals: ApprovalQueueService) {}
  classifyEnquiry(input: EnquiryInput) {
    const text = input.message.toLowerCase();
    const category = /refund|payment|paid|invoice|billing/.test(text) ? 'billing' : /login|password|access|account|error|bug/.test(text) ? 'technical_support' : /price|pricing|plan|subscription|buy|purchase/.test(text) ? 'sales' : 'general';
    return { requestId: input.requestId ?? crypto.randomUUID(), organisationId: input.organisationId, category, priority: /urgent|immediately|cannot work|locked out/.test(text) ? 'high' : 'normal', requiresHumanReview: category === 'billing' || category === 'general', provider: 'mock', status: 'classified', message: 'Deterministic mock classification only; no message has been sent and no external action has been taken.' };
  }
  async analyzeEnquiry(input: EnquiryInput) {
    const requestId = input.requestId ?? crypto.randomUUID();
    const matches = this.knowledge.search(input.organisationId, input.message);
    const analysis = await this.ai.analyzeCustomerEnquiry({ customerName: input.customerName, message: input.message, knowledgeContext: matches.map(({ id, title, content }) => ({ id, title, content })) });
    const approval = this.approvals.create({ organisationId: input.organisationId, requestId, customerName: input.customerName, customerEmail: input.email, category: analysis.category, suggestedReply: analysis.suggestedReply, confidence: analysis.confidence });
    return { requestId, organisationId: input.organisationId, ...analysis, knowledgeSources: matches.map(({ id, title }) => ({ id, title })), provider: this.ai.getProviderName(), status: 'pending_human_review', approvalId: approval.id, actionTaken: false, notice: 'A draft was placed in the in-memory human review queue. No customer message has been sent.' };
  }
  addKnowledgeDocument(input: { organisationId: string; title: string; content: string; tags: string[] }) { return this.knowledge.addDocument(input); }
  listKnowledgeDocuments(organisationId: string) { return this.knowledge.listDocuments(organisationId); }
  listApprovals(organisationId: string, status?: 'pending' | 'approved' | 'rejected') { return this.approvals.list(organisationId, status); }
  reviewApproval(id: string, organisationId: string, decision: 'approved' | 'rejected', reviewerNote?: string) { return this.approvals.review(id, organisationId, decision, reviewerNote); }
}
