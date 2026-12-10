import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export interface ApprovalItem {
  id: string;
  organisationId: string;
  requestId: string;
  customerName: string;
  customerEmail: string;
  category: string;
  suggestedReply: string;
  confidence: number;
  status: ApprovalStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewerNote?: string;
}

@Injectable()
export class ApprovalQueueService {
  // Development-only in-memory queue. Persist to PostgreSQL before deployment.
  private readonly items = new Map<string, ApprovalItem>();

  create(item: Omit<ApprovalItem, 'id' | 'status' | 'createdAt'>): ApprovalItem {
    const approval: ApprovalItem = {
      ...item,
      id: crypto.randomUUID(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.items.set(approval.id, approval);
    return approval;
  }

  list(organisationId: string, status?: ApprovalStatus): ApprovalItem[] {
    return [...this.items.values()].filter((item) =>
      item.organisationId === organisationId && (!status || item.status === status),
    );
  }

  review(id: string, organisationId: string, decision: 'approved' | 'rejected', reviewerNote?: string): ApprovalItem {
    const item = this.items.get(id);
    if (!item || item.organisationId !== organisationId) {
      throw new NotFoundException('Approval request not found');
    }
    if (item.status !== 'pending') {
      throw new ConflictException('This approval request has already been reviewed');
    }
    const updated: ApprovalItem = {
      ...item,
      status: decision,
      reviewedAt: new Date().toISOString(),
      reviewerNote,
    };
    this.items.set(id, updated);
    return updated;
  }
}
